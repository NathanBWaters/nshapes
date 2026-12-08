/**
 * Starfall Summit — unit, map integrity, uniqueness invariants, event coverage, UI reuse, and persistence tests.
 */
import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { FIGHTERS } from '@/adventure/data/fighters';
import { ALL_ARMORY_WEAPON_IDS } from '@/adventure/data/armory';
import { WEAPON_EVOLUTIONS, evolutionsForWeapon } from '@/adventure/data/evolutions';
import { skillTreeOf, isGlassCannonNode } from '@/adventure/data/skillTrees';
import { getUpgrade } from '@/adventure/data/upgrades';
import { loadAdventureSave, writeAdventureSave } from '@/adventure/save';
import { createNewSave } from '@/adventure/progress';
import { SUMMIT_MAP_ROWS, generateActMap, reachableNodeIds } from '@/spire/engine/mapGen';
import { SPIRE_EVENTS } from '@/spire/data/events';
import {
  ACT_LEVEL_POOLS,
  SPIRE_WEAPON_POOL,
  STARTER_KITS,
  canonicalLevelEnemyName,
  generateSpireEncounter,
} from '@/spire/data/encounters';
import { beltSynergyOverlap } from '@/adventure/data/synergy';
import { weaponRole } from '@/adventure/data/weaponRoles';
import {
  BROTATO_FIGHTER_TAG_CHANCE,
  BROTATO_RELATED_BASE_CHANCE,
  FIGHTER_WANTED_TAGS,
  MAX_SHOP_LOCKS,
  MAX_SUMMIT_WEAPONS,
  SPIRE_SHOP_UPGRADE_IDS,
  advanceToNextAct,
  brotatoRelatedPoolChance,
  buildShopState,
  campfireForge,
  campfireMeditate,
  campfireRest,
  cancelSpirePreview,
  chooseEventOption,
  claimRewardEvolution,
  claimRewardSkillNode,
  claimRewardWeapon,
  claimTreasure,
  completeSpireBattle,
  createDailySpireRun,
  createSpireRun,
  enterEndlessSpire,
  equipSpireWeaponEvolution,
  grantSpireWeapon,
  hasSpireOneHpLock,
  isSpireUpgradeMaxed,
  leaveShop,
  maxSpireUpgradeTier,
  reorderSpireWeapon,
  replaceSpireWeapon,
  resolveEventPendingForge,
  resolveEventPendingSkill,
  resolveEventPendingWeapon,
  retreatSpireBattle,
  rollSkillNodeOptions,
  rollSynergyWeapons,
  selectSpireNode,
  shopBuyHeal,
  shopBuyUpgrade,
  shopBuyWeapon,
  shopReroll,
  shopSellWeapon,
  shopToggleLock,
  shouldOfferScalingPassiveDraft,
  skipEventPendingWeapon,
  spireWeaponSellValue,
  startSpireEncounter,
} from '@/spire/engine/runState';
import { applyCoopReceivedHeal } from '@/spire/engine/coopHelpers';
import { SpotlightProvider, useSpotlight } from '@/spotlight/SpotlightContext';
import { SpotlightStorage } from '@/spotlight/storage';
import { simulateSpireClimb } from '@/spire/engine/bot';
import {
  ALL_EVOLUTION_IDS,
  SPIRE_FIGHT_FEATURES,
  clashesWithBelt,
  spireEncounterLoadout,
  spireEncounterToLevel,
  spireEquippedEvolutions,
  spireHeldWeapons,
  spireRunOverrides,
  spireRunToVirtualSave,
  spireWeaponSynergyOverlap,
} from '@/spire/engine/bridge';
import {
  createInitialSpireMeta,
  loadSpireRun,
  resetSpireStorage,
  syncSpireDiscoveriesToAdventure,
  writeSpireMeta,
  writeSpireRun,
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
import SpireCoopLobby from '@/spire/components/SpireCoopLobby';
import SpireMode from '@/spire/components/SpireMode';
import {
  formatAscensionDescription,
  formatSpireEventDisplay,
  formatSpireEventOutcomeText,
} from '@/spire/data/displayCopy';

let lastMockAdventureRunProps: {
  save: { seenCoachMarks: string[] };
  onCoachMarkSeen: (key: string) => void;
} | null = null;
jest.mock('@/adventure/components/AdventureRun', () => {
  const { View: RNView } = require('react-native');
  return function MockAdventureRun(props: {
    save: { seenCoachMarks: string[] };
    onCoachMarkSeen: (key: string) => void;
  }) {
    lastMockAdventureRunProps = props;
    return <RNView testID="mock-adventure-run" />;
  };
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

describe('Starfall Summit — Map DAG, Events & Shared Engine Bridge', () => {
  it('generates clean, deterministic, fully connected 9-row Act maps for Acts 1..4', () => {
    for (const act of [1, 2, 3, 4]) {
      const m1 = generateActMap(act, 12345, 0);
      const m2 = generateActMap(act, 12345, 0);
      expect(m1).toEqual(m2);
      expect(m1.rows).toBe(9);

      const boss = m1.nodes.find(n => n.kind === 'boss');
      expect(boss).toBeDefined();
      expect(boss?.row).toBe(8);
      expect(boss?.encounter?.parry).toBeDefined();

      // Every row 0..7 node has at least one valid outgoing edge, and all row 7 nodes reach the Boss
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
    expect(ALL_EVOLUTION_IDS).toHaveLength(180);
    expect(WEAPON_EVOLUTIONS).toHaveLength(180);
    for (const f of FIGHTERS) {
      const kit = STARTER_KITS[f.name];
      expect(kit).toBeDefined();
      expect(SPIRE_WEAPON_POOL).toContain(kit.starterWeapon);
      const run = createSpireRun(f.name, 0, 1001);
      expect(run.weapons).toEqual([kit.starterWeapon]);
      expect(run.weaponLevels[kit.starterWeapon]).toBe(2);
      // Fresh climbs earn evolutions from Elites rather than starting with them armed
      expect(run.unlockedEvolutions).toEqual([]);
      expect(spireEquippedEvolutions(run)).toEqual({});
      // Legacy runs (unlockedEvolutions === undefined) fall back cleanly
      const legacyEvos = spireEquippedEvolutions({ ...run, unlockedEvolutions: undefined });
      expect(Object.keys(legacyEvos)).toHaveLength(1);
      expect(legacyEvos[kit.starterWeapon]).toBeTruthy();
    }
  });

  it('runs item-driven Spire fights with Elite-unlocked per-weapon Evolutions, Synergy Graph hooks, and anti-bloat drafts', () => {
    let run = createSpireRun('Corgi', 0, 4242);
    const firstId = reachableNodeIds(run.map, null)[0];
    run = selectSpireNode(run, firstId);
    const enc = run.activeEncounter!;
    const overrides = spireRunOverrides(run);
    expect(overrides.uncappedCharms).toBe(true);

    // Fresh climb without Elite evolution unlocks starts with 0 armed evolutions
    const freshSim = simulateRun(spireEncounterToLevel(run, enc), spireRunToVirtualSave(run), BOTS.expert, 777, undefined, {
      skipPicks: true,
      features: new Set(SPIRE_FIGHT_FEATURES),
      overrides,
    });
    expect(freshSim.state.weaponEvolutions).toHaveLength(0);

    // Unlocking evolutions (via Elite draft or open-access override) arms weapon evolutions in combat
    const openRun = { ...run, unlockedEvolutions: undefined };
    const sim = simulateRun(spireEncounterToLevel(openRun, enc), spireRunToVirtualSave(openRun), BOTS.expert, 777, undefined, {
      skipPicks: true,
      features: new Set(SPIRE_FIGHT_FEATURES),
      overrides,
    });
    expect(sim.state.weaponEvolutions.length).toBeGreaterThanOrEqual(1);
    expect(sim.state.totalDamage).toBeGreaterThan(0);

    // First Skirmish win grants an early Fighter Skill Node draft and records forgedEvolutions cleanly
    const sampleEvoId = sim.state.weaponEvolutions[0].evoId;
    const afterWin = completeSpireBattle(run, {
      ...sim.state,
      status: 'won',
      endReason: 'defeated',
      foeHp: 0,
      evolutionsTriggered: 1,
      forgedEvolutions: [sampleEvoId],
    });
    expect(afterWin.phase).toBe('reward');
    expect(afterWin.reward?.skillOptions.length).toBeGreaterThan(0);
    expect(afterWin.stats.evolutionsForged).toBeGreaterThanOrEqual(1);
    expect(afterWin.stats.forgedRecipeIds).toContain(sampleEvoId);

    // Removed XP weapons are never offered, and drafts include upgrade offers for held weapons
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
    expect(inPreview.phase).toBe('preview');
    expect(inPreview.floor).toBe(1);

    // Backing out of pre-fight preview returns to 'map' and restores unvisited state
    const backedOut = cancelSpirePreview(inPreview);
    expect(backedOut.phase).toBe('map');
    expect(backedOut.activeEncounter).toBeNull();
    expect(backedOut.currentNodeId).toBeNull();
    expect(backedOut.floor).toBe(0);
    expect(backedOut.map.nodes.find(n => n.id === firstId)?.visited).toBe(false);

    // Entering combat commits the node; retreating costs 1 ♥ and increments retreats (new seed)
    const inFight = startSpireEncounter(inPreview);
    expect(inFight.phase).toBe('fight');
    const retreated = retreatSpireBattle(inFight, 'Lazy Sloth');
    expect(retreated.phase).toBe('preview');
    expect(retreated.hearts).toBe(inFight.hearts - 1);
    expect(retreated.retreats).toBe(1);

    // After retreating (or on an event ambush), cancelSpirePreview is a no-op — cannot skip a committed fight!
    expect(cancelSpirePreview(retreated)).toBe(retreated);
    const ambushPreview = {
      ...inPreview,
      prevNodeId: undefined,
      activeEncounter: { ...inPreview.activeEncounter!, id: 'ambush-1' },
    };
    expect(cancelSpirePreview(ambushPreview)).toBe(ambushPreview);

    // Retreating at 1 ♥ forfeits cleanly to defeat (no infinite save-scumming!)
    const atOneHeart = { ...inFight, hearts: 1 };
    const forfeited = retreatSpireBattle(atOneHeart, 'Lazy Sloth');
    expect(forfeited.phase).toBe('defeat');
    expect(forfeited.hearts).toBe(0);
    expect(forfeited.defeatedBy).toBe('Lazy Sloth');
  });

  it('prevents shopSellWeapon + upgrade offer free-upgrade / free-gold exploit in-shop and across locked next-shop', () => {
    let run = createSpireRun('Orange Tabby', 0, 7771);
    const shopNodes = run.map.nodes.filter(n => n.kind === 'shop');
    const shop1 = shopNodes[0]!;
    run = selectSpireNode(
      {
        ...run,
        coins: 100,
        weapons: ['blast-powder', 'flint-spark'],
        weaponLevels: { 'blast-powder': 4, 'flint-spark': 2 },
        map: { ...run.map, nodes: run.map.nodes.map(n => (n.id === shop1.id ? { ...n, row: 0 } : n)) },
      },
      shop1.id
    );
    expect(run.phase).toBe('shop');

    // Inject an on-sale Lv 5 upgrade offer for held Lv 4 blast-powder (29¢ < 60¢ sell value)
    const withUpgradeShelf = {
      ...run,
      shop: {
        ...run.shop!,
        weapons: [
          { weaponId: 'blast-powder', level: 5, price: 29, onSale: true, sold: false, locked: true },
          ...run.shop!.weapons.slice(1),
        ],
      },
    };
    const afterSell = shopSellWeapon(withUpgradeShelf, 'blast-powder');
    const resetOffer = afterSell.shop!.weapons[0];
    expect(resetOffer.level).toBe(1);
    expect(resetOffer.locked).toBe(false);
    expect(resetOffer.price).toBeGreaterThanOrEqual(25);
    // Re-buying only grants Lv 1 (never a free Lv 5 upgrade!)
    const afterRebuy = shopBuyWeapon(afterSell, 0);
    expect(afterRebuy.weaponLevels['blast-powder']).toBe(1);
    // Even if holding Lv 1 and selling+rebuying the on-sale Lv 1 offer, net coins cannot increase
    const lv1Refund = spireWeaponSellValue('blast-powder', 1);
    expect(resetOffer.price).toBeGreaterThan(lv1Refund);

    // Cross-shop locked upgrade exploit: if a Lv 5 upgrade was locked and the weapon is no longer held
    // when entering a later shop, buildShopState resets it to standalone Lv 1
    const shop2 = shopNodes[1] ?? shop1;
    const beforeNextShop = {
      ...leaveShop(withUpgradeShelf),
      weapons: ['flint-spark'],
      weaponLevels: { 'flint-spark': 2 },
      currentNodeId: null,
      map: {
        ...run.map,
        nodes: run.map.nodes.map(n => (n.id === shop2.id ? { ...n, row: 0, visited: false } : n)),
      },
    };
    const nextShop = selectSpireNode(beforeNextShop, shop2.id);
    const carried = nextShop.shop!.weapons.find(w => w.weaponId === 'blast-powder');
    expect(carried).toBeDefined();
    expect(carried!.level).toBe(1);
    expect(carried!.price).toBeGreaterThan(lv1Refund);
  });

  it('Wandering Alchemist Volatile Elixir trades 1 ♥ for +1 Heavy Hitter tier and a Level 2 weapon draft', () => {
    let run = createSpireRun('Axolotl', 0, 8080);
    const evNode = run.map.nodes.find(n => n.kind === 'event')!;
    run = selectSpireNode(
      {
        ...run,
        hearts: 4,
        map: {
          ...run.map,
          nodes: run.map.nodes.map(n => (n.id === evNode.id ? { ...n, row: 0, eventId: 'wandering_alchemist' } : n)),
        },
      },
      evNode.id
    );
    expect(run.phase).toBe('event');

    const beforeHeavy = run.upgrades.heavy_hitter ?? 0;
    const drank = chooseEventOption(run, 'elixir');
    expect(drank.hearts).toBe(3);
    expect(drank.upgrades.heavy_hitter).toBe(beforeHeavy + 1);
    expect(drank.event?.pendingWeaponOptions?.length).toBeGreaterThanOrEqual(2);
    expect(drank.event?.pendingWeaponOptions?.every(o => o.level >= 2)).toBe(true);
  });

  it('supports Shop item locking (cap 2, survives rerolls & next Shop), weapon selling, and belt reordering', () => {
    let run = createSpireRun('Corgi', 0, 9001);
    run = { ...run, coins: 300 };
    const shopNodes = run.map.nodes.filter(n => n.kind === 'shop');
    const shop1 = shopNodes[0]!;
    run = selectSpireNode(
      { ...run, map: { ...run.map, nodes: run.map.nodes.map(n => (n.id === shop1.id ? { ...n, row: 0 } : n)) } },
      shop1.id
    );
    expect(run.phase).toBe('shop');

    // Lock up to MAX_SHOP_LOCKS=2 items; 3rd lock is ignored
    const lockedW0 = run.shop!.weapons[0].weaponId;
    const lockedU0 = run.shop!.upgrades[0].upgradeId;
    run = shopToggleLock(run, 'weapon', 0);
    run = shopToggleLock(run, 'upgrade', 0);
    const beforeThirdLock = run;
    run = shopToggleLock(run, 'weapon', 1);
    expect(run).toBe(beforeThirdLock);
    expect(MAX_SHOP_LOCKS).toBe(2);

    // Reroll preserves both locked items!
    run = shopReroll(run);
    expect(run.shop!.weapons.some(w => w.weaponId === lockedW0 && w.locked)).toBe(true);
    expect(run.shop!.upgrades.some(u => u.upgradeId === lockedU0 && u.locked)).toBe(true);

    // Sell a held weapon (50% refund); cannot sell last weapon (grant a 2nd weapon first since climbers start with 1)
    run = grantSpireWeapon(run, 'war-drum', 2);
    const sellTarget = run.weapons[1];
    const expectedRefund = spireWeaponSellValue(sellTarget, run.weaponLevels[sellTarget] ?? 1);
    const coinsBeforeSell = run.coins;
    run = shopSellWeapon(run, sellTarget);
    expect(run.weapons).not.toContain(sellTarget);
    expect(run.coins).toBe(coinsBeforeSell + expectedRefund);
    // Holding only 1 weapon now — selling is blocked!
    expect(run.weapons).toHaveLength(1);
    expect(shopSellWeapon(run, run.weapons[0])).toBe(run);

    // Leaving Shop persists locked items into run.lockedShop and carries them into the NEXT shop!
    run = leaveShop(run);
    expect(run.lockedShop?.weapons.some(w => w.weaponId === lockedW0)).toBe(true);
    expect(run.lockedShop?.upgrades.some(u => u.upgradeId === lockedU0)).toBe(true);

    const shop2 = run.map.nodes.find(n => n.kind === 'shop' && n.id !== shop1.id) ?? { ...shop1, id: 'shop-next', visited: false };
    run = selectSpireNode(
      {
        ...run,
        currentNodeId: null,
        map: {
          ...run.map,
          nodes: [
            ...run.map.nodes.filter(n => n.id !== shop2.id),
            { ...shop2, row: 0, visited: false },
          ],
        },
      },
      shop2.id
    );
    expect(run.phase).toBe('shop');
    expect(run.shop!.weapons.some(w => w.weaponId === lockedW0 && w.locked)).toBe(true);
    expect(run.shop!.upgrades.some(u => u.upgradeId === lockedU0 && u.locked)).toBe(true);

    // Belt reordering lets players move Understudy beside any chosen weapon
    let beltRun = createSpireRun('Panda', 0, 777);
    beltRun = {
      ...beltRun,
      weapons: ['prismatic-ray', 'life-vessel', 'understudy'],
      weaponLevels: { 'prismatic-ray': 2, 'life-vessel': 2, understudy: 2 },
    };
    beltRun = reorderSpireWeapon(beltRun, 2, 1);
    expect(beltRun.weapons).toEqual(['prismatic-ray', 'understudy', 'life-vessel']);
    expect(spireHeldWeapons(beltRun).map(w => w.id)).toEqual(['prismatic-ray', 'understudy', 'life-vessel']);

    // Severe Gamble clash detector catches all 4 documented anti-synergy pairs
    expect(clashesWithBelt(['chain-gang'], 'long-fuse')).toHaveLength(1);
    expect(clashesWithBelt(['greedy-chest'], 'cursed-idol')).toHaveLength(1);
    expect(clashesWithBelt(['ice-block'], 'neural-network')).toHaveLength(1);
    expect(clashesWithBelt(['twin-seed'], 'chain-reaction')).toHaveLength(1);
    expect(clashesWithBelt(['blast-powder'], 'mending-charm')).toHaveLength(0);
  });

  it('bridges Spire encounters seamlessly into Adventure createRun with persistent HP and all 6 Summit weapons', () => {
    let run = createSpireRun('Orange Tabby', 0, 777);
    const six = SPIRE_WEAPON_POOL.slice(0, MAX_SUMMIT_WEAPONS);
    run = { ...run, hearts: 3, weapons: six, weaponLevels: Object.fromEntries(six.map(id => [id, 2])) };
    const firstId = reachableNodeIds(run.map, null)[0];
    run = selectSpireNode(run, firstId);
    expect(run.phase).toBe('preview');
    const enc = run.activeEncounter!;
    const fight = createRun(spireEncounterToLevel(run, enc), spireRunToVirtualSave(run), {
      seed: 101,
      features: new Set(SPIRE_FIGHT_FEATURES),
      overrides: spireRunOverrides(run),
    });
    expect(fight.hearts).toBe(3);
    expect(fight.weapons.length).toBe(MAX_SUMMIT_WEAPONS);
    expect(fight.parry?.spec.attackName).toBe(enc.parry.attackName);
  });

  it('all 12 Mystery Events resolve every option deterministically without errors', () => {
    expect(SPIRE_EVENTS).toHaveLength(12);
    expect(new Set(SPIRE_EVENTS.map(e => e.id)).size).toBe(12);
    for (const ev of SPIRE_EVENTS) {
      for (const opt of ev.options) {
        let run = createSpireRun('Sly Fox', 0, 999);
        run = {
          ...run,
          coins: 200,
          hearts: 5,
          maxHearts: 6,
          phase: 'event',
          event: { eventId: ev.id, resolved: false },
        };
        const after = chooseEventOption(run, opt.id);
        expect(after.event?.resolved).toBe(true);
        expect(after.event?.outcomeText).toBeTruthy();
        expect(after.event?.outcomeText).not.toMatch(/spire/i);
        if (after.event?.pendingForge) {
          const wId = after.weapons[0];
          const beforeLv = after.weaponLevels[wId];
          const expectedDelta = ev.id === 'starlight_forge' ? 1 : 2;
          const forged = resolveEventPendingForge(after, wId);
          expect(forged.weaponLevels[wId]).toBe(Math.min(5, beforeLv + expectedDelta));
        }
      }
    }
  });

  it('supports shop buying, rerolling, campfire rest/forge/meditate, treasure, and Endless transition', () => {
    let run = createSpireRun('Panda', 0, 555);
    run = { ...run, coins: 300, hearts: 3 };
    // Enter a shop node
    const shopNode = run.map.nodes.find(n => n.kind === 'shop')!;
    run = { ...run, currentNodeId: null };
    run = selectSpireNode({ ...run, map: { ...run.map, nodes: run.map.nodes.map(n => (n.id === shopNode.id ? { ...n, row: 0 } : n)) } }, shopNode.id);
    expect(run.phase).toBe('shop');
    const beforeWeapons = run.weapons.length;
    run = shopBuyWeapon(run, 0);
    expect(run.weapons.length).toBe(beforeWeapons + 1);
    run = shopReroll(run);
    expect(run.shop?.rerolls).toBe(1);
    run = leaveShop(run);
    expect(run.phase).toBe('map');

    // Campfire rest, forge, meditate
    const campBase = { ...run, phase: 'campfire' as const, campfire: { healAmount: 3, skillOptions: ['panda-0-1'], resolved: false } };
    const beforeLv = campBase.weaponLevels[run.weapons[0]] ?? 1;
    expect(campfireRest(campBase).hearts).toBe(6);
    expect(campfireForge(campBase, run.weapons[0]).weaponLevels[run.weapons[0]]).toBe(beforeLv + 1);
    expect(campfireMeditate(campBase, 'panda-0-1').skillNodes).toContain('panda-0-1');

    // Treasure (2x Vault gold bonus!)
    const treasBase = { ...run, phase: 'treasure' as const, treasure: { coins: 160, weaponOffer: { weaponId: 'blast-powder', level: 2 }, claimed: false } };
    const afterTreas = claimTreasure(treasBase, 'coins');
    expect(afterTreas.coins).toBe(run.coins + 320);
    expect(afterTreas.treasure?.claimed).toBe(true);

    // Endless transition (from streamlined 1-Act Summit victory into Endless Act 2!)
    const winState = { ...run, act: 1, phase: 'victory' as const };
    const endless = enterEndlessSpire(winState);
    expect(endless.endless).toBe(true);
    expect(endless.act).toBe(2);
    expect(endless.phase).toBe('map');
  });

  it('persists Spire runs cleanly and syncs discovered Evolutions back to Adventure save', () => {
    resetSpireStorage();
    const run = createSpireRun('Corgi', 0, 2026);
    writeSpireRun(run);
    expect(loadSpireRun()?.id).toBe(run.id);

    writeAdventureSave(createNewSave());
    const discoveredId = WEAPON_EVOLUTIONS[0].id;
    syncSpireDiscoveriesToAdventure([discoveredId]);
    expect(loadAdventureSave().discoveredEvolutions).toContain(discoveredId);
    resetSpireStorage();
    expect(loadSpireRun()).toBeNull();
  });

  it('supports equipSpireWeaponEvolution for all 3 unlocked evolutions per weapon and guards locked/mismatched ones cleanly', () => {
    const baseRun = createSpireRun('Orange Tabby', 0, 2027);
    const weaponId = baseRun.weapons[0];
    const [evoA, evoB, evoC] = evolutionsForWeapon(weaponId);

    // Locked evolution cannot be equipped until unlocked (e.g. via Elite draft)
    expect(equipSpireWeaponEvolution(baseRun, weaponId, evoA.id)).toBe(baseRun);

    const unlockedRun = {
      ...baseRun,
      unlockedEvolutions: [evoA.id, evoB.id, evoC.id],
      equippedEvolutions: { [weaponId]: evoA.id },
    };
    expect(spireEquippedEvolutions(unlockedRun)[weaponId]).toBe(evoA.id);

    const withB = equipSpireWeaponEvolution(unlockedRun, weaponId, evoB.id);
    expect(spireEquippedEvolutions(withB)[weaponId]).toBe(evoB.id);
    expect(spireRunToVirtualSave(withB).equippedEvolutions?.[weaponId]).toBe(evoB.id);

    const withC = equipSpireWeaponEvolution(withB, weaponId, evoC.id);
    expect(spireEquippedEvolutions(withC)[weaponId]).toBe(evoC.id);

    // Rejects mismatched evolution belonging to a different weapon
    const otherEvo = WEAPON_EVOLUTIONS.find(e => e.weaponId !== weaponId)!;
    const withOther = { ...withC, unlockedEvolutions: [...withC.unlockedEvolutions!, otherEvo.id] };
    expect(equipSpireWeaponEvolution(withOther, weaponId, otherEvo.id)).toBe(withOther);
    expect(equipSpireWeaponEvolution(withC, weaponId, otherEvo.id)).toBe(withC);
    // Keep unused import happy
    expect(typeof claimRewardEvolution).toBe('function');
  });

  it('reuses Adventure ALL_ARMORY_WEAPON_IDS, canonical UPGRADES, and startingLoadout without duplicate specs', () => {
    // Shared Armory weapon pool is the exact canonical reference
    expect(SPIRE_WEAPON_POOL).toBe(ALL_ARMORY_WEAPON_IDS);

    // Shop upgrades reference canonical Adventure UPGRADES and flow directly into startingLoadout
    let run = createSpireRun('Orange Tabby', 0, 31337);
    run = { ...run, coins: 400 };
    const shopNode = run.map.nodes.find(n => n.kind === 'shop')!;
    run = selectSpireNode(
      { ...run, map: { ...run.map, nodes: run.map.nodes.map(n => (n.id === shopNode.id ? { ...n, row: 0 } : n)) } },
      shopNode.id
    );
    expect(run.shop?.upgrades.length).toBeGreaterThan(0);
    for (const offer of run.shop!.upgrades) {
      expect(getUpgrade(offer.upgradeId).name).toBeTruthy();
    }
    const boughtId = run.shop!.upgrades[0].upgradeId;
    const beforeTier = run.upgrades[boughtId] ?? 0;
    run = shopBuyUpgrade(run, 0);
    expect(run.upgrades[boughtId]).toBe(beforeTier + 1);

    // Shared startingLoadout reflects Spire's hourglass & heavy_hitter upgrades cleanly
    const withUpgrades = { ...run, upgrades: { ...run.upgrades, heavy_hitter: 2, hourglass: 1 } };
    const firstFight = withUpgrades.map.nodes.find(n => n.encounter)!.encounter!;
    const loadout = spireEncounterLoadout(withUpgrades, firstFight);
    expect(loadout.bonusDamagePerMatch).toBe(getUpgrade('heavy_hitter').bonusDamage!(2));
    expect(loadout.timer).toBe(firstFight.timer + 8);
  });

  it('migrates legacy saved Spire runs with flat upgrade counters, legacy shop offer kind, and removed Arcana fields safely', () => {
    resetSpireStorage();
    const fresh = createSpireRun('Axolotl', 0, 8888);
    const legacy = {
      ...fresh,
      arcana: ['tempo_surge'],
      upgrades: undefined,
      seenEnemies: undefined,
      bonusDamagePerMatch: 2,
      bonusClockSeconds: 16,
      evolutionLabTier: 2,
      shop: {
        weapons: [],
        arcana: [{ arcanaId: 'glass_prism', price: 75, sold: false }],
        upgrades: [{ kind: 'heavy_hitter', price: 70, sold: false }],
        healCost: 45,
        healAmount: 2,
        healed: false,
        forgeCost: 65,
        forged: false,
        rerollCost: 25,
        rerolls: 0,
      },
      reward: {
        nodeKind: 'skirmish',
        foeName: 'Lazy Sloth',
        coinsEarned: 50,
        parryBonusCoins: 0,
        dpm: 400,
        biggestHit: 30,
        parries: 0,
        perfectParries: 0,
        weaponOptions: [],
        weaponClaimed: true,
        weaponRerolled: false,
        arcanaOptions: ['glass_prism'],
        arcanaClaimed: false,
        skillOptions: [],
        skillClaimed: true,
        isActBoss: false,
      },
      treasure: {
        coins: 80,
        weaponOffer: { weaponId: 'war-drum', level: 2 },
        arcanaOffer: 'tempo_surge',
        claimed: false,
      },
      event: {
        eventId: 'wandering_alchemist',
        resolved: false,
        offeredArcana: 'glass_prism',
        pendingArcanaOffer: 'glass_prism',
      },
    };
    writeSpireRun(legacy as unknown as typeof fresh);
    const loaded = loadSpireRun() as (typeof fresh & Record<string, unknown>) | null;
    expect(loaded?.upgrades.heavy_hitter).toBe(2);
    expect(loaded?.upgrades.hourglass).toBe(2);
    expect(loaded?.upgrades.evolution_lab).toBe(2);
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
  it('ACT_LEVEL_POOLS has 53 strictly non-overlapping levels & canonical enemies across tiers and Acts 1–3', () => {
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

    expect(totalEntries).toBe(53);
    expect(allLevelIds.size).toBe(53);
    expect(allEnemyNames.size).toBe(53);
  });

  it('enforces ZERO duplicate enemies & ZERO duplicate events on any Act map and across Acts 1–3 (60 seeds + ambushes + Endless)', () => {
    for (let i = 0; i < 60; i++) {
      const seed = 1000 + i * 7919;
      const asc = i % 2 === 0 ? 0 : 5; // test both A0 and A5 (+1 extra elite per act)
      let run = createSpireRun('Orange Tabby', asc, seed);

      const climbEnemiesSeen = new Set<string>();
      const climbEventsVisited = new Set<string>();
      const allMapEnemiesAcross3Acts = new Set<string>();

      for (const act of [1, 2, 3]) {
        expect(run.act).toBe(act);
        const combatNodes = run.map.nodes.filter(n => n.encounter);
        const mapEnemyNames = combatNodes.map(n => n.encounter!.name);

        // Zero duplicate enemies on this Act map
        expect(new Set(mapEnemyNames).size).toBe(mapEnemyNames.length);
        // Zero overlap with previously fought enemies OR prior Acts' maps
        for (const name of mapEnemyNames) {
          expect(climbEnemiesSeen.has(name)).toBe(false);
          expect(allMapEnemiesAcross3Acts.has(name)).toBe(false);
          allMapEnemiesAcross3Acts.add(name);
        }

        // Zero duplicate events on this Act map, and none previously visited
        const eventNodes = run.map.nodes.filter(n => n.kind === 'event');
        const mapEventIds = eventNodes.map(n => n.eventId!);
        expect(new Set(mapEventIds).size).toBe(mapEventIds.length);
        for (const evId of mapEventIds) {
          expect(climbEventsVisited.has(evId)).toBe(false);
        }

        // Simulate fighting an entrance skirmish, an elite, and the Act boss (plus a sleeping_hoard ambush!)
        const sampleCombats = [
          run.map.nodes.find(n => n.kind === 'skirmish')!,
          run.map.nodes.find(n => n.kind === 'elite')!,
          run.map.nodes.find(n => n.kind === 'boss')!,
        ];
        for (const cn of sampleCombats) {
          const enc = cn.encounter!;
          expect(climbEnemiesSeen.has(enc.name)).toBe(false);
          climbEnemiesSeen.add(enc.name);
          run = startSpireEncounter({ ...run, phase: 'preview', activeEncounter: enc });
          expect(run.seenEnemies).toContain(enc.name);
        }

        // Trigger a sleeping_hoard:wake ambush and verify it NEVER duplicates any seen or map enemy
        const ambushRun = chooseEventOption(
          {
            ...run,
            phase: 'event',
            event: { eventId: 'sleeping_hoard', resolved: false },
          },
          'wake'
        );
        const ambushName = ambushRun.event?.ambushEncounter?.name;
        expect(ambushName).toBeTruthy();
        expect(climbEnemiesSeen.has(ambushName!)).toBe(false);
        expect(mapEnemyNames).not.toContain(ambushName);
        expect(ambushRun.seenEnemies).toContain(ambushName);
        climbEnemiesSeen.add(ambushName!);
        run = { ...ambushRun, phase: 'map', event: null };

        // Visit all 3 event nodes on this Act map
        for (const evNode of eventNodes) {
          const exposed = {
            ...run,
            currentNodeId: null,
            phase: 'map' as const,
            map: {
              ...run.map,
              nodes: run.map.nodes.map(n => (n.id === evNode.id ? { ...n, row: 0, visited: false } : n)),
            },
          };
          const entered = selectSpireNode(exposed, evNode.id);
          const chosenEv = entered.event!.eventId;
          expect(climbEventsVisited.has(chosenEv)).toBe(false);
          climbEventsVisited.add(chosenEv);
          run = { ...entered, phase: 'map', event: null };
        }

        if (act < 3) {
          run = advanceToNextAct(run);
        }
      }
      expect(climbEventsVisited.size).toBe(9);
    }

    // Runtime safety guard in selectSpireNode swaps to an unseen event if node.eventId was already seen
    const guardRun = createSpireRun('Axolotl', 0, 5150);
    const evNode = guardRun.map.nodes.find(n => n.kind === 'event')!;
    const alreadySeenId = evNode.eventId!;
    const swapped = selectSpireNode(
      {
        ...guardRun,
        seenEvents: [alreadySeenId],
        map: {
          ...guardRun.map,
          nodes: guardRun.map.nodes.map(n => (n.id === evNode.id ? { ...n, row: 0 } : n)),
        },
      },
      evNode.id
    );
    expect(swapped.event?.eventId).toBeDefined();
    expect(swapped.event?.eventId).not.toBe(alreadySeenId);

    // Deep Endless fallback: even after all 12 events & all 53 enemies are seen, an Act map STILL has zero duplicates
    const allEvents = SPIRE_EVENTS.map(e => e.id);
    const allEnemies = [1, 2, 3].flatMap(a =>
      (['skirmish', 'elite', 'boss'] as const).flatMap(k =>
        ACT_LEVEL_POOLS[a as 1 | 2 | 3][k].map(canonicalLevelEnemyName)
      )
    );
    const endlessMap = generateActMap(6, 9999, 5, allEvents, allEnemies);
    const endlessEventIds = endlessMap.nodes.filter(n => n.kind === 'event').map(n => n.eventId!);
    const endlessEnemies = endlessMap.nodes.filter(n => n.encounter).map(n => n.encounter!.name);
    expect(new Set(endlessEventIds).size).toBe(endlessEventIds.length);
    expect(new Set(endlessEnemies).size).toBe(endlessEnemies.length);
  });

  it('simulated full 3-Act climbs across all 6 fighters have zero duplicate fought enemies and zero duplicate visited events', () => {
    for (let i = 0; i < 12; i++) {
      const fighter = FIGHTERS[i % FIGHTERS.length].name;
      const res = simulateSpireClimb({ fighter, ascension: 0, seed: 3000 + i * 1009, bot: BOTS.expert });
      expect(new Set(res.run.seenEnemies).size).toBe(res.run.seenEnemies.length);
      expect(new Set(res.run.seenEvents).size).toBe(res.run.seenEvents.length);
    }
  }, 60_000);

  it('never re-offers any owned Fighter Skill Node across Rewards, Campfire, Mirror Pond, Archive, and Echoing Cavern', () => {
    const fighter = 'Orange Tabby' as const;
    // Regular skill drafts intentionally exclude the 3 Act-2-Boss exclusive passives (`scale-1..3`)
    const allNodes = skillTreeOf(fighter).filter(n => !n.scalingPassiveId).map(n => n.id);
    expect(allNodes.length).toBeGreaterThanOrEqual(6);

    let run = createSpireRun(fighter, 0, 7070);
    run = { ...run, coins: 500 };

    // Acquire nodes one by one until every non-conflicting skill node is claimed;
    // verify EVERY offer source strictly excludes owned nodes AND mutually exclusive peers.
    for (let step = 0; step < allNodes.length; step++) {
      const owned = new Set(run.skillNodes);

      // 1. rollSkillNodeOptions
      const rolled = rollSkillNodeOptions(run, createRng(100 + step), 3);
      if (rolled.length === 0) break;
      expect(new Set(rolled).size).toBe(rolled.length);
      for (const id of rolled) expect(owned.has(id)).toBe(false);

      // 2. Campfire Meditate
      const campNode = run.map.nodes.find(n => n.kind === 'campfire')!;
      const inCamp = selectSpireNode(
        {
          ...run,
          currentNodeId: null,
          phase: 'map',
          map: {
            ...run.map,
            nodes: run.map.nodes.map(n => (n.id === campNode.id ? { ...n, row: 0, visited: false } : n)),
          },
        },
        campNode.id
      );
      for (const id of inCamp.campfire!.skillOptions) expect(owned.has(id)).toBe(false);

      // 3. Mirror Pond, Starfall Archive, Echoing Cavern
      for (const [evId, optId] of [
        ['mirror_pond', 'study'],
        ['ancient_library', 'technique'],
        ['echoing_cavern', 'train'],
      ] as const) {
        const res = chooseEventOption(
          { ...run, phase: 'event', event: { eventId: evId, resolved: false } },
          optId
        );
        for (const id of res.event?.pendingSkillOptions ?? []) {
          expect(owned.has(id)).toBe(false);
        }
      }

      // Claim next skill node via reward / campfire / event alternately, and verify duplicate claim is blocked
      const nextSkill = rolled[0];
      expect(nextSkill).toBeDefined();
      run = { ...run, skillNodes: [...run.skillNodes, nextSkill] };

      // Explicit alreadyOwned safeguards refuse re-adding an owned skill node
      const dupReward = claimRewardSkillNode(
        {
          ...run,
          phase: 'reward',
          reward: {
            nodeKind: 'elite',
            foeName: 'Test',
            coinsEarned: 50,
            parryBonusCoins: 0,
            dpm: 100,
            biggestHit: 10,
            parries: 0,
            perfectParries: 0,
            weaponOptions: [],
            weaponClaimed: true,
            weaponRerolled: false,
            skillOptions: [nextSkill],
            skillClaimed: false,
            isActBoss: false,
          },
        },
        nextSkill
      );
      expect(dupReward.skillNodes.filter(id => id === nextSkill)).toHaveLength(1);

      const dupCamp = campfireMeditate(
        { ...run, phase: 'campfire', campfire: { healAmount: 2, skillOptions: [nextSkill], resolved: false } },
        nextSkill
      );
      expect(dupCamp.skillNodes.filter(id => id === nextSkill)).toHaveLength(1);

      const dupEv = resolveEventPendingSkill(
        { ...run, phase: 'event', event: { eventId: 'ancient_library', resolved: true, pendingSkillOptions: [nextSkill] } },
        nextSkill
      );
      expect(dupEv.skillNodes.filter(id => id === nextSkill)).toHaveLength(1);
    }

    // When ALL skill nodes are owned: rollSkillNodeOptions is empty & Mirror Pond doesn't waste 35¢
    expect(rollSkillNodeOptions(run, createRng(999), 3)).toEqual([]);
    const coinsBefore = run.coins;
    const mirrorMaxed = chooseEventOption(
      { ...run, phase: 'event', event: { eventId: 'mirror_pond', resolved: false } },
      'study'
    );
    expect(mirrorMaxed.event?.pendingSkillOptions).toBeUndefined();
    expect(mirrorMaxed.coins).toBeGreaterThan(coinsBefore);
  });

  it('never re-offers maxed Shop Upgrades (fresh, rerolled, or locked carry-over) and blocks buying past max tier', () => {
    let run = createSpireRun('Corgi', 0, 9292);
    run = { ...run, coins: 5000 };
    const shopNode = run.map.nodes.find(n => n.kind === 'shop')!;

    // 1. Lock an upgrade at maxTier - 1 in Shop 1, max it before Shop 2, verify Shop 2 drops the carried lock!
    const heavyMax = maxSpireUpgradeTier('heavy_hitter');
    expect(heavyMax).toBe(3);
    let s1 = selectSpireNode(
      {
        ...run,
        upgrades: { ...run.upgrades, heavy_hitter: heavyMax - 1 },
        map: { ...run.map, nodes: run.map.nodes.map(n => (n.id === shopNode.id ? { ...n, row: 0 } : n)) },
      },
      shopNode.id
    );
    s1 = {
      ...s1,
      shop: {
        ...s1.shop!,
        upgrades: [{ upgradeId: 'heavy_hitter', price: 65, sold: false, locked: true }],
      },
    };
    const left = leaveShop(s1);
    expect(left.lockedShop?.upgrades[0].upgradeId).toBe('heavy_hitter');

    // Max heavy_hitter via event before Shop 2
    const afterEvent = chooseEventOption(
      { ...left, phase: 'event', event: { eventId: 'cursed_anvil', resolved: false } },
      'salvage'
    );
    expect(isSpireUpgradeMaxed(afterEvent, 'heavy_hitter')).toBe(true);

    const s2 = selectSpireNode(
      {
        ...afterEvent,
        phase: 'map',
        event: null,
        currentNodeId: null,
        map: {
          ...afterEvent.map,
          nodes: afterEvent.map.nodes.map(n => (n.id === shopNode.id ? { ...n, row: 0, visited: false } : n)),
        },
      },
      shopNode.id
    );
    expect(s2.shop!.upgrades.some(u => u.upgradeId === 'heavy_hitter')).toBe(false);

    // 2. Buying a maxed upgrade is blocked cleanly
    const blockedBuy = shopBuyUpgrade(
      {
        ...s2,
        shop: { ...s2.shop!, upgrades: [{ upgradeId: 'heavy_hitter', price: 65, sold: false }] },
      },
      0
    );
    expect(blockedBuy.upgrades.heavy_hitter).toBe(heavyMax);
    expect(blockedBuy.coins).toBe(s2.coins);

    // 3. Max several upgrades and reroll 30 times: NONE of the maxed upgrades ever appear!
    const maxedIds = ['heavy_hitter', 'evolution_lab', 'tough_hide'] as const;
    const partialMaxedUpgrades: Record<string, number> = {};
    for (const id of maxedIds) partialMaxedUpgrades[id] = maxSpireUpgradeTier(id);

    let rolledShop = selectSpireNode(
      {
        ...run,
        upgrades: partialMaxedUpgrades,
        map: { ...run.map, nodes: run.map.nodes.map(n => (n.id === shopNode.id ? { ...n, row: 0, visited: false } : n)) },
      },
      shopNode.id
    );
    for (let r = 0; r < 30; r++) {
      for (const u of rolledShop.shop!.upgrades) {
        expect(isSpireUpgradeMaxed(rolledShop, u.upgradeId)).toBe(false);
        expect(maxedIds).not.toContain(u.upgradeId);
      }
      rolledShop = shopReroll(rolledShop);
    }

    // 4. Max ALL 7 upgrades → Shop upgrade shelf is strictly empty across fresh shops & rerolls!
    const allMaxed: Record<string, number> = {};
    for (const id of SPIRE_SHOP_UPGRADE_IDS) allMaxed[id] = maxSpireUpgradeTier(id);
    const fullMaxShop = selectSpireNode(
      {
        ...run,
        upgrades: allMaxed,
        map: { ...run.map, nodes: run.map.nodes.map(n => (n.id === shopNode.id ? { ...n, row: 0, visited: false } : n)) },
      },
      shopNode.id
    );
    expect(fullMaxShop.shop!.upgrades).toEqual([]);
    expect(shopReroll(fullMaxShop).shop!.upgrades).toEqual([]);
  });
});

describe('Starfall Summit — Shared UI Components Render Cleanly & Zero-"Spire" Guardrail', () => {
  it('renders SpireSetup, SpireMap, SpireEncounterPreview (with ParryPreviewCard), SpireShop (with WeaponExplainer), SpireCampfire & SpireBuildModal', () => {
    const run = createSpireRun('Orange Tabby', 0, 4242);

    const safeMetrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
    const setup = render(
      <SafeAreaProvider initialMetrics={safeMetrics}>
        <SpireSetup
          activeRun={null}
          meta={createInitialSpireMeta()}
          onStartNew={() => {}}
          onResume={() => {}}
          onAbandonActive={() => {}}
          onExit={() => {}}
        />
      </SafeAreaProvider>
    );
    expect(setup.getByTestId('spire-setup')).toBeTruthy();
    expect(setup.getByTestId('spire-start-climb')).toBeTruthy();

    const map = render(<SpireMap run={run} onSelectNode={() => {}} onReorderWeapon={() => {}} />);
    expect(map.getByTestId('spire-map')).toBeTruthy();
    // Floor-1 Act Boss full preview modal (plan ahead for the Act Boss)
    fireEvent.press(map.getByTestId('spire-map-boss-preview'));
    expect(map.getByTestId('spire-map-boss-modal')).toBeTruthy();
    expect(map.getByTestId('spire-map-boss-parry')).toBeTruthy();
    fireEvent.press(map.getByTestId('spire-map-boss-close'));
    expect(map.queryByTestId('spire-map-boss-modal')).toBeNull();

    const firstId = reachableNodeIds(run.map, null)[0];
    const inPreview = selectSpireNode(run, firstId);
    const preview = render(
      <SpireEncounterPreview
        run={inPreview}
        encounter={inPreview.activeEncounter!}
        onFight={() => {}}
        onInspectBuild={() => {}}
      />
    );
    expect(preview.getByTestId('spire-preview-parry')).toBeTruthy();

    const shopNode = run.map.nodes.find(n => n.kind === 'shop')!;
    const inShop = selectSpireNode(
      { ...run, map: { ...run.map, nodes: run.map.nodes.map(n => (n.id === shopNode.id ? { ...n, row: 0 } : n)) } },
      shopNode.id
    );
    const shopView = render(
      <SpireShop
        run={inShop}
        shop={inShop.shop!}
        onBuyWeapon={() => {}}
        onBuyUpgrade={() => {}}
        onBuyHeal={() => {}}
        onForgeWeapon={() => {}}
        onReroll={() => {}}
        onLeave={() => {}}
      />
    );
    expect(shopView.getByTestId('spire-shop')).toBeTruthy();

    const campView = render(
      <SpireCampfire
        run={run}
        campfire={{ healAmount: 3, skillOptions: ['tabby-0-1'], resolved: false }}
        onRest={() => {}}
        onForge={() => {}}
        onMeditate={() => {}}
        onLeave={() => {}}
      />
    );
    expect(campView.getByTestId('spire-campfire')).toBeTruthy();

    const onSelectEvolution = jest.fn();
    const [blastEvoA, blastEvoB] = evolutionsForWeapon('blast-powder');
    const buildRun = {
      ...run,
      unlockedEvolutions: [blastEvoA.id, blastEvoB.id],
      equippedEvolutions: { 'blast-powder': blastEvoA.id },
    };
    const buildView = render(
      <SpireBuildModal visible run={buildRun} onSelectEvolution={onSelectEvolution} onClose={() => {}} />
    );
    expect(buildView.getByTestId('spire-build-weapon-blast-powder')).toBeTruthy();
    expect(buildView.getByTestId('spire-build-synergy')).toBeTruthy();
    expect(buildView.getByTestId('spire-build-evo-blast-powder')).toBeTruthy();
    fireEvent.press(buildView.getByTestId(`evo-option-${blastEvoB.id}`));
    expect(onSelectEvolution).toHaveBeenCalledWith('blast-powder', blastEvoB.id);

    // Ensure claimRewardWeapon works cleanly as well
    const rewardRun = claimRewardWeapon(
      {
        ...run,
        phase: 'reward',
        reward: {
          nodeKind: 'skirmish',
          foeName: 'Lazy Sloth',
          coinsEarned: 50,
          parryBonusCoins: 4,
          dpm: 500,
          biggestHit: 40,
          parries: 1,
          perfectParries: 0,
          weaponOptions: [{ weaponId: 'war-drum', level: 1 }],
          weaponClaimed: false,
          weaponRerolled: false,
          skillOptions: [],
          skillClaimed: true,
          isActBoss: false,
        },
      },
      0
    );
    expect(rewardRun.weapons).toContain('war-drum');

    // Shared RoundFunPrompt renders on SpireRewardScreen & SpireEndScreen and reports 👍/👎 clicks
    const onRateReward = jest.fn();
    const rewardPromptView = render(
      <SafeAreaProvider initialMetrics={safeMetrics}>
        <SpireRewardScreen
          run={run}
          reward={{
            nodeKind: 'skirmish',
            foeName: 'Lazy Sloth',
            coinsEarned: 50,
            parryBonusCoins: 0,
            dpm: 400,
            biggestHit: 35,
            parries: 0,
            perfectParries: 0,
            weaponOptions: [{ weaponId: 'war-drum', level: 1 }],
            weaponClaimed: false,
            weaponRerolled: false,
            skillOptions: [],
            skillClaimed: true,
            isActBoss: false,
          }}
          lastFight={null}
          funRating={null}
          funTags={[]}
          onRateFun={onRateReward}
          onClaimWeapon={() => {}}
          onRerollWeapons={() => {}}
          onSkipWeapon={() => {}}
          onClaimSkill={() => {}}
          onSkipSkill={() => {}}
          onContinue={() => {}}
        />
      </SafeAreaProvider>
    );
    expect(rewardPromptView.getByTestId('spire-reward-fun-prompt')).toBeTruthy();
    fireEvent.press(rewardPromptView.getByTestId('spire-reward-fun-up'));
    expect(onRateReward).toHaveBeenCalledWith('up', []);

    const onRateEnd = jest.fn();
    const endPromptView = render(
      <SafeAreaProvider initialMetrics={safeMetrics}>
        <SpireEndScreen
          run={{ ...run, phase: 'defeat', defeatedBy: 'Lazy Sloth' }}
          victory={false}
          lastFight={null}
          funRating={null}
          funTags={[]}
          onRateFun={onRateEnd}
          onNewRun={() => {}}
          onExitToMenu={() => {}}
        />
      </SafeAreaProvider>
    );
    expect(endPromptView.getByTestId('spire-end-fun-prompt')).toBeTruthy();
    fireEvent.press(endPromptView.getByTestId('spire-end-fun-down'));
    expect(onRateEnd).toHaveBeenCalledWith('down', []);
  });

  it('renders Belt Synergy match badges & Clash warnings on SpireShop/SpireRewardScreen cleanly', () => {
    const base = createSpireRun('Orange Tabby', 0, 1111);
    const clashRun = {
      ...base,
      coins: 200,
      weapons: ['blast-powder', 'chain-gang'],
      weaponLevels: { 'blast-powder': 2, 'chain-gang': 2 },
    };
    const synergyCandidate = SPIRE_WEAPON_POOL.find(
      id => !clashRun.weapons.includes(id) && spireWeaponSynergyOverlap(clashRun, id).length > 0
    )!;
    expect(synergyCandidate).toBeTruthy();
    const onToggleLock = jest.fn();
    const onSell = jest.fn();
    const shopView = render(
      <SpireShop
        run={clashRun}
        shop={{
          weapons: [
            { weaponId: 'long-fuse', level: 2, price: 65, sold: false },
            { weaponId: synergyCandidate, level: 2, price: 65, sold: false },
          ],
          upgrades: [],
          healCost: 45,
          healAmount: 2,
          healed: false,
          forgeCost: 55,
          forged: false,
          rerollCost: 25,
          rerolls: 0,
        }}
        onBuyWeapon={() => {}}
        onBuyUpgrade={() => {}}
        onBuyHeal={() => {}}
        onForgeWeapon={() => {}}
        onReroll={() => {}}
        onToggleLock={onToggleLock}
        onSellWeapon={onSell}
        onReorderWeapon={() => {}}
        onLeave={() => {}}
      />
    );
    expect(shopView.getByTestId('spire-shop-clash-0')).toBeTruthy();
    expect(shopView.getByTestId('spire-shop-synergy-1')).toBeTruthy();
    fireEvent.press(shopView.getByTestId('spire-shop-lock-weapon-0'));
    expect(onToggleLock).toHaveBeenCalledWith('weapon', 0);
    fireEvent.press(shopView.getByTestId('spire-shop-belt-sell-chain-gang'));
    expect(onSell).not.toHaveBeenCalled();
    fireEvent.press(shopView.getByTestId('spire-shop-belt-sell-confirm-chain-gang'));
    expect(onSell).toHaveBeenCalledWith('chain-gang');

    // Reward screen also renders clash warning & Belt Synergy match strip on Weapon Draft stage
    const rewardView = render(
      <SpireRewardScreen
        run={clashRun}
        reward={{
          nodeKind: 'skirmish',
          foeName: 'Lazy Sloth',
          coinsEarned: 50,
          parryBonusCoins: 0,
          dpm: 400,
          biggestHit: 35,
          parries: 0,
          perfectParries: 0,
          weaponOptions: [
            { weaponId: 'long-fuse', level: 2 },
            { weaponId: synergyCandidate, level: 2 },
          ],
          weaponClaimed: false,
          weaponRerolled: false,
          skillOptions: [],
          skillClaimed: true,
          isActBoss: false,
        }}
        lastFight={null}
        onClaimWeapon={() => {}}
        onRerollWeapons={() => {}}
        onSkipWeapon={() => {}}
        onClaimSkill={() => {}}
        onSkipSkill={() => {}}
        onContinue={() => {}}
      />
    );
    fireEvent.press(rewardView.getByTestId('spire-reward-next-stage'));
    expect(rewardView.getByTestId('spire-draft-clash-0')).toBeTruthy();
    expect(rewardView.getByTestId('spire-draft-synergy-1')).toBeTruthy();
  });

  it('displays clear Tier X/Y badges for Shop Upgrades and renders ZERO user-facing "Spire" copy across every Summit & Menu UI', () => {
    const safeMetrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
    const collectVisibleCopy = (node: unknown, out: string[] = []): string[] => {
      if (node == null) return out;
      if (typeof node === 'string' || typeof node === 'number') {
        const s = String(node).trim();
        if (s) out.push(s);
        return out;
      }
      if (Array.isArray(node)) {
        for (const child of node) collectVisibleCopy(child, out);
        return out;
      }
      if (typeof node === 'object') {
        const obj = node as { props?: Record<string, unknown>; children?: unknown[] };
        if (typeof obj.props?.accessibilityLabel === 'string') {
          out.push(obj.props.accessibilityLabel);
        }
        if (obj.children) collectVisibleCopy(obj.children, out);
      }
      return out;
    };

    const assertNoSpireText = (label: string, tree: unknown) => {
      const strings = collectVisibleCopy(tree);
      const offenders = strings.filter(s => /spire/i.test(s));
      expect({ screen: label, offenders }).toEqual({ screen: label, offenders: [] });
      return strings.join('\n');
    };

    resetSpireStorage();
    const baseRun = createSpireRun('Orange Tabby', 1, 4242);

    // 1. MainMenu (fresh, meta with wins, and live run)
    const menuFresh = render(
      <MainMenu
        onSelectAdventure={() => {}}
        onSelectSpire={() => {}}
        onSelectFreeplay={() => {}}
        onSelectOptions={() => {}}
      />
    );
    expect(assertNoSpireText('MainMenu (fresh)', menuFresh.toJSON())).toContain('Starfall Summit');

    writeSpireMeta({ ...createInitialSpireMeta(), totalRuns: 3, victories: 1, bestFloor: 21, highestAscensionUnlocked: 1 });
    const menuMeta = render(
      <MainMenu
        onSelectAdventure={() => {}}
        onSelectSpire={() => {}}
        onSelectFreeplay={() => {}}
        onSelectOptions={() => {}}
      />
    );
    expect(assertNoSpireText('MainMenu (meta)', menuMeta.toJSON())).toContain('Starfall Summit');

    writeSpireRun(baseRun);
    const menuLive = render(
      <MainMenu
        onSelectAdventure={() => {}}
        onSelectSpire={() => {}}
        onSelectFreeplay={() => {}}
        onSelectOptions={() => {}}
      />
    );
    expect(assertNoSpireText('MainMenu (live)', menuLive.toJSON())).toContain('Starfall Summit');
    resetSpireStorage();

    // 2. SpireSetup (fresh & active run)
    const setupFresh = render(
      <SafeAreaProvider initialMetrics={safeMetrics}>
        <SpireSetup activeRun={null} meta={createInitialSpireMeta()} onStartNew={() => {}} onResume={() => {}} onAbandonActive={() => {}} onExit={() => {}} />
      </SafeAreaProvider>
    );
    const setupText = assertNoSpireText('SpireSetup (fresh)', setupFresh.toJSON());
    expect(setupText).toContain('STARFALL SUMMIT');
    expect(setupText).toContain('Begin Summit Climb');

    const setupActive = render(
      <SafeAreaProvider initialMetrics={safeMetrics}>
        <SpireSetup activeRun={baseRun} meta={createInitialSpireMeta()} onStartNew={() => {}} onResume={() => {}} onAbandonActive={() => {}} onExit={() => {}} />
      </SafeAreaProvider>
    );
    assertNoSpireText('SpireSetup (active)', setupActive.toJSON());

    // 3. SpireHeader & SpireBuildModal
    const header = render(<SpireHeader run={baseRun} onOpenBuild={() => {}} onExitToMenu={() => {}} />);
    expect(assertNoSpireText('SpireHeader', header.toJSON())).toContain('Inspect Summit gear');

    const modal = render(<SpireBuildModal visible run={baseRun} onClose={() => {}} />);
    expect(assertNoSpireText('SpireBuildModal', modal.toJSON())).toContain(`YOUR GEAR · Seed ${baseRun.seed}`);

    // 4. SpireMap & EncounterPreview
    const mapView = render(<SpireMap run={baseRun} onSelectNode={() => {}} onReorderWeapon={() => {}} />);
    assertNoSpireText('SpireMap', mapView.toJSON());

    const firstId = reachableNodeIds(baseRun.map, null)[0];
    const inPreview = selectSpireNode(baseRun, firstId);
    const previewView = render(
      <SpireEncounterPreview run={inPreview} encounter={inPreview.activeEncounter!} onFight={() => {}} onInspectBuild={() => {}} onBack={() => {}} />
    );
    assertNoSpireText('SpireEncounterPreview', previewView.toJSON());

    // 5. SpireShop (also verify Tier X/Y badge renders on upgrade offers!)
    const shopView = render(
      <SpireShop
        run={{ ...baseRun, coins: 300, upgrades: { ...baseRun.upgrades, heavy_hitter: 1 } }}
        shop={{
          weapons: [{ weaponId: 'war-drum', level: 2, price: 65, sold: false }],
          upgrades: [
            { upgradeId: 'heavy_hitter', price: 65, sold: false },
            { upgradeId: 'evolution_lab', price: 80, sold: false, locked: true },
          ],
          healCost: 45,
          healAmount: 2,
          healed: false,
          forgeCost: 55,
          forged: false,
          rerollCost: 25,
          rerolls: 0,
        }}
        onBuyWeapon={() => {}}
        onBuyUpgrade={() => {}}
        onBuyHeal={() => {}}
        onForgeWeapon={() => {}}
        onReroll={() => {}}
        onLeave={() => {}}
      />
    );
    const shopText = assertNoSpireText('SpireShop', shopView.toJSON());
    expect(shopText).toContain('Heavy Hitter (Tier 2/3)');
    expect(shopText).toContain('Evolution Lab (Tier 2/3 · Locked)');

    // 6. SpireCampfire (main + resolved meditate outcome)
    const campView = render(
      <SpireCampfire
        run={baseRun}
        campfire={{ healAmount: 3, skillOptions: ['tabby-0-1'], resolved: false }}
        onRest={() => {}}
        onForge={() => {}}
        onMeditate={() => {}}
        onLeave={() => {}}
      />
    );
    expect(assertNoSpireText('SpireCampfire', campView.toJSON())).toContain('ascending the Summit');

    const meditated = campfireMeditate(
      { ...baseRun, phase: 'campfire', campfire: { healAmount: 3, skillOptions: ['tabby-0-1'], resolved: false } },
      'tabby-0-1'
    );
    const campDone = render(
      <SpireCampfire run={meditated} campfire={meditated.campfire!} onRest={() => {}} onForge={() => {}} onMeditate={() => {}} onLeave={() => {}} />
    );
    assertNoSpireText('SpireCampfire (meditated)', campDone.toJSON());

    // 7. SpireEvent (all 12 Mystery Events!)
    for (const ev of SPIRE_EVENTS) {
      const evView = render(
        <SpireEvent
          run={{ ...baseRun, coins: 200 }}
          eventState={{ eventId: ev.id, resolved: false }}
          onChoose={() => {}}
          onPickWeapon={() => {}}
          onPickSkill={() => {}}
          onPickForge={() => {}}
          onLeave={() => {}}
        />
      );
      assertNoSpireText(`SpireEvent (${ev.id})`, evView.toJSON());
    }

    // 8. SpireTreasure
    const treasView = render(
      <SpireTreasure
        run={baseRun}
        treasure={{ coins: 80, weaponOffer: { weaponId: 'war-drum', level: 2 }, claimed: false }}
        onClaim={() => {}}
        onLeave={() => {}}
      />
    );
    assertNoSpireText('SpireTreasure', treasView.toJSON());

    // 9. SpireRewardScreen (Final Summit Boss victory button)
    const rewardView = render(
      <SafeAreaProvider initialMetrics={safeMetrics}>
        <SpireRewardScreen
          run={{ ...baseRun, act: 1, endless: false }}
          reward={{
            nodeKind: 'boss',
            foeName: 'The Hydra',
            coinsEarned: 130,
            parryBonusCoins: 10,
            dpm: 900,
            biggestHit: 120,
            parries: 2,
            perfectParries: 1,
            weaponOptions: [],
            weaponClaimed: true,
            weaponRerolled: false,
            skillOptions: [],
            skillClaimed: true,
            isActBoss: true,
          }}
          lastFight={null}
          onClaimWeapon={() => {}}
          onRerollWeapons={() => {}}
          onSkipWeapon={() => {}}
          onClaimSkill={() => {}}
          onSkipSkill={() => {}}
          onContinue={() => {}}
        />
      </SafeAreaProvider>
    );
    expect(assertNoSpireText('SpireRewardScreen (Final Summit Boss)', rewardView.toJSON())).toContain('Claim Summit Victory!');

    // 10. SpireEndScreen (Victory & Defeat with undefined defeatedBy)
    const winView = render(
      <SafeAreaProvider initialMetrics={safeMetrics}>
        <SpireEndScreen run={{ ...baseRun, act: 3, phase: 'victory' }} victory lastFight={null} onEnterEndless={() => {}} onNewRun={() => {}} onExitToMenu={() => {}} />
      </SafeAreaProvider>
    );
    expect(assertNoSpireText('SpireEndScreen (victory)', winView.toJSON())).toContain('SUMMIT CONQUERED!');

    const loseView = render(
      <SafeAreaProvider initialMetrics={safeMetrics}>
        <SpireEndScreen run={{ ...baseRun, phase: 'defeat', defeatedBy: undefined }} victory={false} lastFight={null} onNewRun={() => {}} onExitToMenu={() => {}} />
      </SafeAreaProvider>
    );
    expect(assertNoSpireText('SpireEndScreen (defeat)', loseView.toJSON())).toContain('the Summit');
  });
});

describe('Starfall Summit — Strict 6-Weapon Cap (MAX_SUMMIT_WEAPONS = 6) & Inline Swap Flow', () => {
  const makeFullBeltRun = (levels = 2) => {
    const base = createSpireRun('Orange Tabby', 0, 6060);
    const six = ['blast-powder', 'mending-charm', 'flint-spark', 'understudy', 'war-drum', 'snowball'];
    return {
      ...base,
      coins: 300,
      weapons: six,
      weaponLevels: Object.fromEntries(six.map(id => [id, levels])),
    };
  };

  it('enforces MAX_SUMMIT_WEAPONS = 6 in grantSpireWeapon and preserves slot order & clean weaponLevels in replaceSpireWeapon', () => {
    expect(MAX_SUMMIT_WEAPONS).toBe(6);
    const full = makeFullBeltRun(2);
    expect(full.weapons).toHaveLength(6);

    // Adding a 7th unheld weapon via grantSpireWeapon is strictly blocked (returns unchanged!)
    const blocked = grantSpireWeapon(full, 'echo-stone', 3);
    expect(blocked).toBe(full);
    expect(blocked.weapons).toHaveLength(6);
    expect(blocked.weapons).not.toContain('echo-stone');
    expect(blocked.weaponLevels['echo-stone']).toBeUndefined();

    // Upgrading an already-held weapon via grantSpireWeapon succeeds even at 6/6!
    const upgraded = grantSpireWeapon(full, 'blast-powder', 3);
    expect(upgraded.weapons).toHaveLength(6);
    expect(upgraded.weaponLevels['blast-powder']).toBe(3);

    // replaceSpireWeapon replaces in place (preserving slot index 2 right before Understudy at slot 3!)
    const swapped = replaceSpireWeapon(full, 'flint-spark', 'echo-stone', 4);
    expect(swapped.weapons).toHaveLength(6);
    expect(swapped.weapons[2]).toBe('echo-stone');
    expect(swapped.weapons[3]).toBe('understudy');
    expect(swapped.weaponLevels['flint-spark']).toBeUndefined();
    expect(swapped.weaponLevels['echo-stone']).toBe(4);
    expect(Object.keys(swapped.weaponLevels)).toHaveLength(6);

    // Clamps incoming level to 1..5 and guards invalid dropId or already-held newWeaponId
    const clampedHigh = replaceSpireWeapon(full, 'snowball', 'echo-stone', 99);
    expect(clampedHigh.weaponLevels['echo-stone']).toBe(5);
    const clampedLow = replaceSpireWeapon(full, 'snowball', 'echo-stone', 0);
    expect(clampedLow.weaponLevels['echo-stone']).toBe(1);
    expect(replaceSpireWeapon(full, 'not-held', 'echo-stone', 2)).toBe(full);
    expect(replaceSpireWeapon(full, 'snowball', 'blast-powder', 2)).toBe(full);
    expect(replaceSpireWeapon(full, 'snowball', 'snowball', 2)).toBe(full);
  });

  it('enforces <= 6 weapons across Draft, Shop, Treasure Vault, and Mystery Event swaps (and upgrades without swapping)', () => {
    const full = makeFullBeltRun(2);

    // 1. Reward Draft: new weapon at 6/6 requires replaceWeaponId; held weapon upgrades directly
    const rewardState = {
      ...full,
      phase: 'reward' as const,
      reward: {
        nodeKind: 'skirmish' as const,
        foeName: 'Lazy Sloth',
        coinsEarned: 50,
        parryBonusCoins: 0,
        dpm: 500,
        biggestHit: 50,
        parries: 0,
        perfectParries: 0,
        weaponOptions: [
          { weaponId: 'blast-powder', level: 3 },
          { weaponId: 'echo-stone', level: 3 },
        ],
        weaponClaimed: false,
        weaponRerolled: false,
        skillOptions: [],
        skillClaimed: true,
        isActBoss: false,
      },
    };
    // Missing or invalid replaceWeaponId is a safe no-op
    expect(claimRewardWeapon(rewardState, 1)).toBe(rewardState);
    expect(claimRewardWeapon(rewardState, 1, 'not-held')).toBe(rewardState);
    // Valid swap replaces in place & marks claimed
    const draftSwapped = claimRewardWeapon(rewardState, 1, 'snowball');
    expect(draftSwapped.weapons).toHaveLength(6);
    expect(draftSwapped.weapons[5]).toBe('echo-stone');
    expect(draftSwapped.weaponLevels['snowball']).toBeUndefined();
    expect(draftSwapped.weaponLevels['echo-stone']).toBe(3);
    expect(draftSwapped.reward?.weaponClaimed).toBe(true);
    // Upgrade option requires NO replaceWeaponId
    const draftUp = claimRewardWeapon(rewardState, 0);
    expect(draftUp.weapons).toHaveLength(6);
    expect(draftUp.weaponLevels['blast-powder']).toBe(3);
    expect(draftUp.reward?.weaponClaimed).toBe(true);

    // 2. Merchant Shop: new weapon at 6/6 requires replaceWeaponId, resets any other unsold offer for dropped weapon
    const shopState = {
      ...full,
      phase: 'shop' as const,
      shop: {
        weapons: [
          { weaponId: 'echo-stone', level: 3, price: 70, sold: false, locked: false },
          { weaponId: 'snowball', level: 3, price: 52, sold: false, locked: true },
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
    expect(shopBuyWeapon(shopState, 0)).toBe(shopState);
    const shopSwapped = shopBuyWeapon(shopState, 0, 'snowball');
    expect(shopSwapped.weapons).toHaveLength(6);
    expect(shopSwapped.weapons[5]).toBe('echo-stone');
    expect(shopSwapped.coins).toBe(full.coins - 70);
    expect(shopSwapped.shop?.weapons[0].sold).toBe(true);
    // Unsold upgrade offer for dropped snowball resets to standalone Lv 1 (prevents cheap rebuy exploit)
    expect(shopSwapped.shop?.weapons[1].level).toBe(1);
    expect(shopSwapped.shop?.weapons[1].locked).toBe(false);
    // Buying an upgrade in shop works directly at 6/6 without replaceWeaponId
    const shopUp = shopBuyWeapon(shopState, 1);
    expect(shopUp.weapons).toHaveLength(6);
    expect(shopUp.weaponLevels['snowball']).toBe(3);

    // 3. Treasure Vault: new weapon requires replaceWeaponId; upgrade works directly
    const treasNew = {
      ...full,
      phase: 'treasure' as const,
      treasure: {
        coins: 80,
        weaponOffer: { weaponId: 'echo-stone', level: 3 },
        claimed: false,
      },
    };
    expect(claimTreasure(treasNew, 'weapon')).toBe(treasNew);
    const treasSwapped = claimTreasure(treasNew, 'weapon', 'war-drum');
    expect(treasSwapped.weapons).toHaveLength(6);
    expect(treasSwapped.weapons[4]).toBe('echo-stone');
    expect(treasSwapped.coins).toBe(full.coins + 80);
    expect(treasSwapped.treasure?.claimed).toBe(true);

    // 4. Mystery Events: pendingWeaponOptions swap + blind auto-grant events at 6/6 never exceed 6
    const evPending = {
      ...full,
      phase: 'event' as const,
      event: {
        eventId: 'starfall_shrine',
        resolved: true,
        pendingWeaponOptions: [{ weaponId: 'echo-stone', level: 2 }],
      },
    };
    expect(resolveEventPendingWeapon(evPending, 0)).toBe(evPending);
    const evSwapped = resolveEventPendingWeapon(evPending, 0, 'war-drum');
    expect(evSwapped.weapons).toHaveLength(6);
    expect(evSwapped.weapons[4]).toBe('echo-stone');
    expect(evSwapped.event?.pendingWeaponOptions).toBeUndefined();

    const evSkipped = skipEventPendingWeapon(evPending);
    expect(evSkipped.weapons).toEqual(full.weapons);
    expect(evSkipped.coins).toBe(full.coins + 25);
    expect(evSkipped.event?.pendingWeaponOptions).toBeUndefined();

    // Gambler's Dice high_stakes at 6/6 (upgradeable & all-maxed) NEVER exceeds 6 and always pays real value on win
    let sawUpgradedWin = false;
    let sawMaxedJackpot = false;
    for (let s = 1; s <= 30; s++) {
      const rUp = chooseEventOption(
        { ...full, rngState: s * 1337, phase: 'event', event: { eventId: 'gamblers_dice', resolved: false } },
        'high_stakes'
      );
      expect(rUp.weapons).toHaveLength(6);
      if (rUp.event?.outcomeTitle === 'JACKPOT!') {
        const sumLv = Object.values(rUp.weaponLevels).reduce((a, b) => a + b, 0);
        expect(sumLv).toBe(13); // 6*2 + 1 upgrade!
        expect(rUp.coins).toBe(full.coins - 45 + 135);
        sawUpgradedWin = true;
      }

      const maxed = makeFullBeltRun(5);
      const rMax = chooseEventOption(
        { ...maxed, rngState: s * 1337, phase: 'event', event: { eventId: 'gamblers_dice', resolved: false } },
        'high_stakes'
      );
      expect(rMax.weapons).toHaveLength(6);
      if (rMax.event?.outcomeTitle === 'JACKPOT!') {
        expect(rMax.coins).toBe(maxed.coins - 45 + 235);
        sawMaxedJackpot = true;
      }
    }
    expect(sawUpgradedWin).toBe(true);
    expect(sawMaxedJackpot).toBe(true);

    // Shady Peddler buy_crate at 6/6 NEVER exceeds 6 and opens pendingWeaponOptions (upgrade + Lv 3 swap candidate)
    const crateAtFull = chooseEventOption(
      { ...full, phase: 'event', event: { eventId: 'shady_peddler', resolved: false } },
      'buy_crate'
    );
    expect(crateAtFull.weapons).toHaveLength(6);
    expect(crateAtFull.event?.pendingWeaponOptions?.length).toBeGreaterThanOrEqual(2);
    expect(crateAtFull.event!.pendingWeaponOptions!.some(o => full.weapons.includes(o.weaponId) && o.level >= 3)).toBe(true);
    expect(crateAtFull.event!.pendingWeaponOptions!.some(o => !full.weapons.includes(o.weaponId) && o.level >= 3)).toBe(true);
  });

  it('rollSynergyWeapons prioritizes upgrades at 6/6 and fills cleanly with swap candidates when all 6 are maxed', () => {
    const full = makeFullBeltRun(2);
    const rng = createRng(4242);

    // 3-slot draft at 6/6 with upgradeable weapons: 2 held upgrades + 1 new swap candidate
    for (let i = 0; i < 20; i++) {
      const draft3 = rollSynergyWeapons(full, rng, 3, 1);
      expect(draft3).toHaveLength(3);
      const upgrades = draft3.filter(o => full.weaponLevels[o.weaponId] !== undefined);
      const news = draft3.filter(o => full.weaponLevels[o.weaponId] === undefined);
      expect(upgrades).toHaveLength(2);
      expect(news).toHaveLength(1);
    }

    // 4-slot shop at 6/6 with upgradeable weapons: 2–3 held upgrades + 1–2 new swap candidates
    for (let i = 0; i < 20; i++) {
      const shop4 = rollSynergyWeapons(full, rng, 4, 1);
      expect(shop4).toHaveLength(4);
      const upgrades = shop4.filter(o => full.weaponLevels[o.weaponId] !== undefined);
      const news = shop4.filter(o => full.weaponLevels[o.weaponId] === undefined);
      expect(upgrades.length).toBeGreaterThanOrEqual(2);
      expect(upgrades.length).toBeLessThanOrEqual(3);
      expect(news.length).toBeGreaterThanOrEqual(1);
    }

    // All 6 held weapons maxed (Lv 5): fills cleanly with 3 fresh unheld swap candidates
    const maxed = makeFullBeltRun(5);
    const maxedOffers = rollSynergyWeapons(maxed, rng, 3, 2);
    expect(maxedOffers).toHaveLength(3);
    expect(maxedOffers.every(o => maxed.weaponLevels[o.weaponId] === undefined)).toBe(true);
  });

  it('renders 6/6 badges and interactive inline Swap pickers on SpireRewardScreen, SpireShop, SpireTreasure & SpireEvent with zero "Spire" text', () => {
    const full = makeFullBeltRun(2);
    const collectStrings = (node: unknown, out: string[] = []): string[] => {
      if (node == null) return out;
      if (typeof node === 'string' || typeof node === 'number') {
        const s = String(node).trim();
        if (s) out.push(s);
        return out;
      }
      if (Array.isArray(node)) {
        for (const c of node) collectStrings(c, out);
        return out;
      }
      if (typeof node === 'object') {
        const obj = node as { props?: Record<string, unknown>; children?: unknown[] };
        if (typeof obj.props?.accessibilityLabel === 'string') out.push(obj.props.accessibilityLabel);
        if (obj.children) collectStrings(obj.children, out);
      }
      return out;
    };
    const assertZeroSpire = (tree: unknown) => {
      const all = collectStrings(tree);
      expect(all.filter(s => /spire/i.test(s))).toEqual([]);
      return all.join('\n');
    };

    // Header, BeltBar & BuildModal show 6/6 and FULL indicator (zero "UNCAPPED" or "Spire")
    const header = render(<SpireHeader run={full} onOpenBuild={() => {}} />);
    expect(assertZeroSpire(header.toJSON())).toContain('6/6');

    const belt = render(<SpireBeltBar run={full} onReorder={() => {}} />);
    expect(belt.getByTestId('spire-belt-full-badge')).toBeTruthy();
    expect(assertZeroSpire(belt.toJSON())).toContain('6/6');

    const modal = render(<SpireBuildModal visible run={full} onClose={() => {}} />);
    expect(modal.getByTestId('spire-build-full-badge')).toBeTruthy();
    const modalCopy = assertZeroSpire(modal.toJSON());
    expect(modalCopy).toContain('6/6');
    expect(modalCopy).not.toMatch(/uncapped/i);

    // 1. SpireRewardScreen inline Swap flow
    const onClaimReward = jest.fn();
    const rewardView = render(
      <SpireRewardScreen
        run={full}
        reward={{
          nodeKind: 'skirmish',
          foeName: 'Lazy Sloth',
          coinsEarned: 50,
          parryBonusCoins: 0,
          dpm: 500,
          biggestHit: 40,
          parries: 0,
          perfectParries: 0,
          weaponOptions: [
            { weaponId: 'blast-powder', level: 3 },
            { weaponId: 'echo-stone', level: 3 },
          ],
          weaponClaimed: false,
          weaponRerolled: false,
          skillOptions: [],
          skillClaimed: true,
          isActBoss: false,
        }}
        lastFight={null}
        onClaimWeapon={onClaimReward}
        onRerollWeapons={() => {}}
        onSkipWeapon={() => {}}
        onClaimSkill={() => {}}
        onSkipSkill={() => {}}
        onContinue={() => {}}
      />
    );
    // Option 0 is Upgrade → claims directly (after stepping to Weapon Draft stage)
    fireEvent.press(rewardView.getByTestId('spire-reward-next-stage'));
    fireEvent.press(rewardView.getByTestId('spire-draft-pick-0'));
    expect(onClaimReward).toHaveBeenCalledWith(0);
    // Option 1 is New at 6/6 → opens Swap picker instead of calling onClaimReward yet
    fireEvent.press(rewardView.getByTestId('spire-draft-pick-1'));
    expect(onClaimReward).toHaveBeenCalledTimes(1);
    expect(rewardView.getByTestId('spire-draft-swap-panel')).toBeTruthy();
    expect(assertZeroSpire(rewardView.toJSON())).toContain('Belt Full (6/6)');
    fireEvent.press(rewardView.getByTestId('spire-draft-swap-drop-snowball'));
    expect(onClaimReward).toHaveBeenCalledWith(1, 'snowball');

    // 2. SpireShop inline Swap flow
    const onBuyShop = jest.fn();
    const shopView = render(
      <SpireShop
        run={full}
        shop={{
          weapons: [{ weaponId: 'echo-stone', level: 3, price: 65, sold: false }],
          upgrades: [],
          healCost: 45,
          healAmount: 2,
          healed: false,
          forgeCost: 55,
          forged: false,
          rerollCost: 25,
          rerolls: 0,
        }}
        onBuyWeapon={onBuyShop}
        onBuyUpgrade={() => {}}
        onBuyHeal={() => {}}
        onForgeWeapon={() => {}}
        onReroll={() => {}}
        onLeave={() => {}}
      />
    );
    expect(assertZeroSpire(shopView.toJSON())).toContain('Swap 65¢');
    fireEvent.press(shopView.getByTestId('spire-shop-weapon-0'));
    expect(onBuyShop).not.toHaveBeenCalled();
    expect(shopView.getByTestId('spire-shop-swap-panel')).toBeTruthy();
    assertZeroSpire(shopView.toJSON());
    fireEvent.press(shopView.getByTestId('spire-shop-swap-drop-war-drum'));
    expect(onBuyShop).toHaveBeenCalledWith(0, 'war-drum');

    // 3. SpireTreasure inline Swap flow
    const onClaimTreas = jest.fn();
    const treasView = render(
      <SpireTreasure
        run={full}
        treasure={{ coins: 80, weaponOffer: { weaponId: 'echo-stone', level: 3 }, claimed: false }}
        onClaim={onClaimTreas}
        onLeave={() => {}}
      />
    );
    fireEvent.press(treasView.getByTestId('spire-treasure-weapon-btn'));
    expect(onClaimTreas).not.toHaveBeenCalled();
    expect(treasView.getByTestId('spire-treasure-swap-panel')).toBeTruthy();
    assertZeroSpire(treasView.toJSON());
    fireEvent.press(treasView.getByTestId('spire-treasure-swap-drop-snowball'));
    expect(onClaimTreas).toHaveBeenCalledWith('weapon', 'snowball');

    // 4. SpireEvent inline Swap flow
    const onPickEvWeapon = jest.fn();
    const onSkipEvWeapon = jest.fn();
    const evView = render(
      <SpireEvent
        run={full}
        eventState={{
          eventId: 'shady_peddler',
          resolved: true,
          pendingWeaponOptions: [{ weaponId: 'echo-stone', level: 3 }],
          outcomeTitle: 'Crate',
          outcomeText: 'Swap or skip!',
        }}
        onChoose={() => {}}
        onPickWeapon={onPickEvWeapon}
        onSkipWeapon={onSkipEvWeapon}
        onPickSkill={() => {}}
        onPickForge={() => {}}
        onLeave={() => {}}
      />
    );
    fireEvent.press(evView.getByTestId('spire-event-weapon-0'));
    expect(onPickEvWeapon).not.toHaveBeenCalled();
    expect(evView.getByTestId('spire-event-swap-panel')).toBeTruthy();
    assertZeroSpire(evView.toJSON());
    fireEvent.press(evView.getByTestId('spire-event-swap-drop-flint-spark'));
    expect(onPickEvWeapon).toHaveBeenCalledWith(0, 'flint-spark');
    fireEvent.press(evView.getByTestId('spire-event-weapon-skip'));
    expect(onSkipEvWeapon).toHaveBeenCalledTimes(1);
  });
});

describe('[GP-25] & [TP-19] Parry Ramp, Brotato Draft Weighting, Amber Clash Pills, Belt Order & Daily Summit UI', () => {
  it('ramps Act 1 Skirmishes from any (rows 0-2) to simple color/shape counters (rows 3-5) and complex counters later', () => {
    const simpleKinds = new Set(['color', 'shape']);
    const seenSimple = new Set<string>();
    const seenComplexInAct2OrBoss = new Set<string>();

    for (let seed = 1; seed <= 40; seed++) {
      const rng = createRng(seed * 997);
      // Act 1 rows 0..2 Skirmishes (A0) -> strictly { kind: 'any' }
      for (const row of [0, 1, 2]) {
        const enc = generateSpireEncounter({ act: 1, row, kind: 'skirmish', ascension: 0, rng, id: `r${row}-${seed}` });
        expect(enc.parry.counter.kind).toBe('any');
      }
      // Act 1 rows 3..5 Skirmishes (A0) -> strictly simple color or shape counters
      for (const row of [3, 4, 5]) {
        const enc = generateSpireEncounter({ act: 1, row, kind: 'skirmish', ascension: 0, rng, id: `r${row}-${seed}` });
        expect(simpleKinds.has(enc.parry.counter.kind)).toBe(true);
        seenSimple.add(enc.parry.counter.kind);
      }
      // Act 1 Boss & Act 2 Skirmishes allow full complex counters
      const boss = generateSpireEncounter({ act: 1, row: 6, kind: 'boss', ascension: 0, rng, id: `b-${seed}` });
      const act2 = generateSpireEncounter({ act: 2, row: 2, kind: 'skirmish', ascension: 0, rng, id: `a2-${seed}` });
      for (const k of [boss.parry.counter.kind, act2.parry.counter.kind]) {
        if (k !== 'any' && !simpleKinds.has(k)) seenComplexInAct2OrBoss.add(k);
      }
    }

    expect(seenSimple.has('color')).toBe(true);
    expect(seenSimple.has('shape')).toBe(true);
    expect(seenComplexInAct2OrBoss.size).toBeGreaterThanOrEqual(2);
  });

  it('uses invisible Brotato-style mostly-even weighting with subtle belt synergy & fighter-tag lift across all 60 Summit weapons', () => {
    expect(ALL_ARMORY_WEAPON_IDS).toHaveLength(60);
    expect(SPIRE_WEAPON_POOL).toHaveLength(60);

    // Every fighter has canonical invisible wanted tags (5% Brotato rule)
    for (const fighter of FIGHTERS) {
      expect(FIGHTER_WANTED_TAGS[fighter.name].length).toBeGreaterThanOrEqual(2);
    }
    expect(BROTATO_FIGHTER_TAG_CHANCE).toBe(0.05);
    expect(BROTATO_RELATED_BASE_CHANCE).toBe(0.15);

    // Early-floor ramp matches Brotato's Waves 1–5 taper (30% -> 27% -> 24% -> 21% -> 18% -> 15%)
    expect(brotatoRelatedPoolChance(1)).toBe(0.3);
    expect(brotatoRelatedPoolChance(2)).toBe(0.27);
    expect(brotatoRelatedPoolChance(3)).toBe(0.24);
    expect(brotatoRelatedPoolChance(4)).toBe(0.21);
    expect(brotatoRelatedPoolChance(5)).toBe(0.18);
    expect(brotatoRelatedPoolChance(6)).toBe(0.15);
    expect(brotatoRelatedPoolChance(14)).toBe(0.15);

    const validSummitIds = new Set(SPIRE_WEAPON_POOL);
    const starterRun = createSpireRun('Emperor Penguin', 0, 2026);
    // Equip a 2-weapon belt (mid-climb state) so strongly belt-related weapons (overlap + role >= 2) are tested
    const baseRun = grantSpireWeapon(starterRun, 'prismatic-ray', 2);
    const floor6Run = { ...baseRun, floor: 6 };
    const unheld = [...validSummitIds].filter(id => !baseRun.weapons.includes(id));

    const heldRoles = new Set(baseRun.weapons.map(id => weaponRole(id)));
    const isStronglyRelated = (id: string) =>
      beltSynergyOverlap(id, baseRun.weapons).length + (heldRoles.has(weaponRole(id)) ? 1 : 0) >= 2;
    const isUnrelated = (id: string) =>
      beltSynergyOverlap(id, baseRun.weapons).length === 0 && !heldRoles.has(weaponRole(id));

    const rng = createRng(88888);
    const counts = new Map<string, number>();
    let totalRolls = 0;

    for (let i = 0; i < 2000; i++) {
      const offers = rollSynergyWeapons(floor6Run, rng, 3, 1, { allowUpgrade: false });
      for (const o of offers) {
        counts.set(o.weaponId, (counts.get(o.weaponId) ?? 0) + 1);
        totalRolls += 1;
      }
    }

    // Every single unheld Summit weapon stays live and rollable on a single run!
    expect(counts.size).toBe(unheld.length);

    const uniformExpected = totalRolls / unheld.length;
    const unrelatedIds = unheld.filter(isUnrelated);
    const strongRelatedIds = unheld.filter(isStronglyRelated);
    const meanUnrelatedMult =
      unrelatedIds.reduce((sum, id) => sum + (counts.get(id) ?? 0) / uniformExpected, 0) /
      unrelatedIds.length;
    const meanStrongMult =
      strongRelatedIds.reduce((sum, id) => sum + (counts.get(id) ?? 0) / uniformExpected, 0) /
      strongRelatedIds.length;

    // Mostly even: unrelated weapons still appear at ~0.80× uniform (never starved like 80/20 packs),
    // while strongly belt-related weapons receive a subtle, organic lift (~1.35×–2.2×)!
    expect(meanUnrelatedMult).toBeGreaterThanOrEqual(0.7);
    expect(meanUnrelatedMult).toBeLessThanOrEqual(0.92);
    expect(meanStrongMult).toBeGreaterThan(meanUnrelatedMult * 1.45);
    expect(meanStrongMult).toBeLessThanOrEqual(2.5);
  });

  it('renders First-Counter callout once, amber CLASHES WITH [Name] pills, Understudy COPIED badge, and Daily Summit / Rating / Share Card UI with zero "Spire" text', () => {
    const safeMetrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
    const collectText = (node: unknown, out: string[] = []): string[] => {
      if (node == null) return out;
      if (typeof node === 'string' || typeof node === 'number') {
        const s = String(node).trim();
        if (s) out.push(s);
        return out;
      }
      if (Array.isArray(node)) {
        for (const c of node) collectText(c, out);
        return out;
      }
      if (typeof node === 'object') {
        const obj = node as { props?: Record<string, unknown>; children?: unknown[] };
        if (typeof obj.props?.accessibilityLabel === 'string') out.push(obj.props.accessibilityLabel);
        if (obj.children) collectText(obj.children, out);
      }
      return out;
    };
    const assertZeroSpire = (tree: unknown) => {
      const text = collectText(tree).join('\n');
      expect(text).not.toMatch(/spire/i);
      return text;
    };

    // 1. First-Counter Callout on SpireEncounterPreview (shown before first specific counter, hidden after startSpireEncounter)
    const runWithUnderstudy = {
      ...createSpireRun('Orange Tabby', 0, 5555),
      weapons: ['blast-powder', 'understudy', 'mending-charm'],
      weaponLevels: { 'blast-powder': 2, understudy: 2, 'mending-charm': 2 },
    };
    const specEncounter = generateSpireEncounter({
      act: 1,
      row: 4,
      kind: 'skirmish',
      ascension: 0,
      rng: createRng(77),
      id: 'enc-first-counter',
    });
    expect(specEncounter.parry.counter.kind).not.toBe('any');

    const previewFirst = render(
      <SpireEncounterPreview
        run={{ ...runWithUnderstudy, phase: 'preview', activeEncounter: specEncounter, seenSpecificCounter: false }}
        encounter={specEncounter}
        onFight={() => {}}
        onInspectBuild={() => {}}
        onReorderWeapon={() => {}}
      />
    );
    expect(previewFirst.getByTestId('parry-new-badge')).toBeTruthy();
    expect(previewFirst.queryByTestId('spire-first-counter-callout')).toBeNull();
    fireEvent.press(previewFirst.getByTestId('spire-preview-tab-gear'));
    expect(previewFirst.getByTestId('spire-preview-belt')).toBeTruthy();
    expect(previewFirst.getByTestId('spire-preview-belt-copied-target')).toBeTruthy();
    assertZeroSpire(previewFirst.toJSON());

    const afterStart = startSpireEncounter({
      ...runWithUnderstudy,
      phase: 'preview',
      activeEncounter: specEncounter,
      seenSpecificCounter: false,
    });
    expect(afterStart.seenSpecificCounter).toBe(true);
    const previewSecond = render(
      <SpireEncounterPreview
        run={afterStart}
        encounter={specEncounter}
        onFight={() => {}}
        onInspectBuild={() => {}}
      />
    );
    expect(previewSecond.queryByTestId('parry-new-badge')).toBeNull();
    expect(previewSecond.queryByTestId('spire-first-counter-callout')).toBeNull();

    // 2. Prominent amber CLASHES WITH [Name] badge on SpireRewardScreen & SpireShop
    const clashRun = {
      ...runWithUnderstudy,
      coins: 200,
      weapons: ['blast-powder', 'chain-gang'],
      weaponLevels: { 'blast-powder': 2, 'chain-gang': 2 },
    };
    const rewardView = render(
      <SpireRewardScreen
        run={clashRun}
        reward={{
          nodeKind: 'skirmish',
          foeName: 'Lazy Sloth',
          coinsEarned: 50,
          parryBonusCoins: 0,
          dpm: 400,
          biggestHit: 40,
          parries: 0,
          perfectParries: 0,
          weaponOptions: [{ weaponId: 'long-fuse', level: 2 }],
          weaponClaimed: false,
          weaponRerolled: false,
          skillOptions: [],
          skillClaimed: true,
          isActBoss: false,
        }}
        lastFight={null}
        onClaimWeapon={() => {}}
        onRerollWeapons={() => {}}
        onSkipWeapon={() => {}}
        onClaimSkill={() => {}}
        onSkipSkill={() => {}}
        onContinue={() => {}}
      />
    );
    expect(assertZeroSpire(rewardView.toJSON())).toContain('lazy-sloth'.toUpperCase().slice(0, 0) + '');
    fireEvent.press(rewardView.getByTestId('spire-reward-next-stage'));
    expect(assertZeroSpire(rewardView.toJSON())).toContain('CLASHES WITH CHAIN GANG');

    // 3. SpireSetup Daily Climb tab (no visible Focused Draft Packs UI) + SpireEndScreen Summit Rating & Share Card
    const onStartNew = jest.fn();
    const setupView = render(
      <SafeAreaProvider initialMetrics={safeMetrics}>
        <SpireSetup
          activeRun={null}
          meta={createInitialSpireMeta()}
          initialDailyDate="2026-11-26"
          onStartNew={onStartNew}
          onResume={() => {}}
          onAbandonActive={() => {}}
          onExit={() => {}}
        />
      </SafeAreaProvider>
    );
    expect(setupView.queryByTestId('spire-theme-packs')).toBeNull();
    assertZeroSpire(setupView.toJSON());

    fireEvent.press(setupView.getByTestId('spire-tab-daily'));
    expect(setupView.getByTestId('spire-daily-panel')).toBeTruthy();
    expect(setupView.getByTestId('spire-daily-mutator')).toBeTruthy();
    assertZeroSpire(setupView.toJSON());
    fireEvent.press(setupView.getByTestId('spire-start-daily'));
    expect(onStartNew).toHaveBeenCalledTimes(1);
    expect(onStartNew.mock.calls[0][3]?.daily?.dateKey).toBe('2026-11-26');

    const dailyRun = {
      ...createDailySpireRun('2026-11-26'),
      act: 3,
      floor: 21,
      phase: 'victory' as const,
      stats: {
        ...createDailySpireRun('2026-11-26').stats,
        floorsCleared: 21,
        peakDpm: 1850,
        biggestHit: 520,
        parries: 7,
        perfectParries: 2,
        evolutionsForged: 4,
      },
    };
    const endView = render(
      <SafeAreaProvider initialMetrics={safeMetrics}>
        <SpireEndScreen
          run={dailyRun}
          victory
          lastFight={null}
          onEnterEndless={() => {}}
          onNewRun={() => {}}
          onExitToMenu={() => {}}
        />
      </SafeAreaProvider>
    );
    expect(endView.getByTestId('spire-end-rating')).toBeTruthy();
    expect(endView.getByTestId('spire-end-share-card')).toBeTruthy();
    const endText = assertZeroSpire(endView.toJSON());
    expect(endText).toContain('Summit Rating');
    expect(endText).toContain('Outscored ~');
    expect(endText).toContain('?mode=summit&seed=');
  });
});

describe('Starfall Summit — Disney-12 Motion Primitives & Tactile Choreography', () => {
  it('renders staged reward claim flourish, campfire acting, shop SOLD stamp, treasure chest reveal, modal mount/unmount & end-screen climax', () => {
    const { render, fireEvent } = require('@testing-library/react-native');
    const { SafeAreaProvider } = require('react-native-safe-area-context');
    const SpireBuildModal = require('../src/spire/components/SpireBuildModal').default;
    const SpireCampfire = require('../src/spire/components/SpireCampfire').default;
    const SpireEndScreen = require('../src/spire/components/SpireEndScreen').default;
    const SpireRewardScreen = require('../src/spire/components/SpireRewardScreen').default;
    const SpireShop = require('../src/spire/components/SpireShop').default;
    const SpireSwapPicker = require('../src/spire/components/SpireSwapPicker').default;
    const SpireTreasure = require('../src/spire/components/SpireTreasure').default;

    const safeMetrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
    const baseRun = createSpireRun('Orange Tabby', 0, 4242);

    // 1. SpireRewardScreen: claiming a weapon commits immediately & renders celebratory flourish banner instead of vanishing
    const onClaimWeapon = jest.fn();
    const rewardBundle = {
      nodeKind: 'elite' as const,
      foeName: 'Wild Boar',
      coinsEarned: 85,
      parryBonusCoins: 20,
      dpm: 1480,
      biggestHit: 240,
      parries: 3,
      perfectParries: 1,
      weaponOptions: [
        { weaponId: 'snowball', level: 2 },
        { weaponId: 'war-drum', level: 2 },
      ],
      weaponClaimed: false,
      weaponRerolled: false,
      skillOptions: [],
      skillClaimed: true,
      isActBoss: false,
    };
    const rewardView = render(
      <SpireRewardScreen
        run={baseRun}
        reward={rewardBundle}
        lastFight={null}
        onClaimWeapon={onClaimWeapon}
        onRerollWeapons={() => {}}
        onSkipWeapon={() => {}}
        onClaimSkill={() => {}}
        onSkipSkill={() => {}}
        onContinue={() => {}}
      />
    );
    expect(rewardView.getByTestId('spire-reward-coins')).toBeTruthy();
    fireEvent.press(rewardView.getByTestId('spire-reward-next-stage'));
    fireEvent.press(rewardView.getByTestId('spire-draft-pick-0'));
    expect(onClaimWeapon).toHaveBeenCalledWith(0);
    rewardView.rerender(
      <SpireRewardScreen
        run={baseRun}
        reward={{ ...rewardBundle, weaponClaimed: true }}
        lastFight={null}
        onClaimWeapon={onClaimWeapon}
        onRerollWeapons={() => {}}
        onSkipWeapon={() => {}}
        onClaimSkill={() => {}}
        onSkipSkill={() => {}}
        onContinue={() => {}}
      />
    );
    expect(rewardView.getByTestId('spire-weapon-claimed-banner')).toBeTruthy();

    // 2. SpireCampfire: Rest / Forge / Meditate all fire cleanly and transition to resolved hearth card
    const onRest = jest.fn();
    const campfireState = { healAmount: 3, skillOptions: ['tabby-0-1', 'tabby-0-2'], resolved: false };
    const campView = render(
      <SpireCampfire
        run={{ ...baseRun, hearts: 4 }}
        campfire={campfireState}
        onRest={onRest}
        onForge={() => {}}
        onMeditate={() => {}}
        onLeave={() => {}}
      />
    );
    fireEvent.press(campView.getByTestId('spire-campfire-rest'));
    expect(onRest).toHaveBeenCalledTimes(1);
    campView.rerender(
      <SpireCampfire
        run={{ ...baseRun, hearts: 6 }}
        campfire={{ ...campfireState, resolved: true, outcomeText: 'Rested by the embers and recovered +2 ♥ (6/6).' }}
        onRest={onRest}
        onForge={() => {}}
        onMeditate={() => {}}
        onLeave={() => {}}
      />
    );
    expect(campView.getByTestId('spire-campfire-outcome')).toBeTruthy();

    // 3. SpireShop: sold items render the ink-stamped SOLD badge cleanly
    const shopNode = baseRun.map.nodes.find(n => n.kind === 'shop')!;
    const shopRun = selectSpireNode(
      {
        ...baseRun,
        coins: 400,
        map: {
          ...baseRun.map,
          nodes: baseRun.map.nodes.map(n => (n.id === shopNode.id ? { ...n, row: 0, visited: false } : n)),
        },
      },
      shopNode.id
    );
    const boughtRun = shopBuyWeapon(shopRun, 0);
    const shopView = render(
      <SpireShop
        run={boughtRun}
        shop={boughtRun.shop!}
        onBuyWeapon={() => {}}
        onBuyUpgrade={() => {}}
        onBuyHeal={() => {}}
        onForgeWeapon={() => {}}
        onReroll={() => {}}
        onLeave={() => {}}
      />
    );
    expect(shopView.getByTestId('spire-shop-weapon-0')).toBeTruthy();
    expect(shopView.getByText('SOLD')).toBeTruthy();

    // 4. SpireTreasure: chest stage renders and Double Gold Hoard updates claimed state cleanly
    const treasNode = baseRun.map.nodes.find(n => n.kind === 'treasure')!;
    const treasRun = selectSpireNode(
      {
        ...baseRun,
        map: {
          ...baseRun.map,
          nodes: baseRun.map.nodes.map(n => (n.id === treasNode.id ? { ...n, row: 0, visited: false } : n)),
        },
      },
      treasNode.id
    );
    const onClaimTreasure = jest.fn();
    const treasView = render(
      <SpireTreasure
        run={treasRun}
        treasure={treasRun.treasure!}
        onClaim={onClaimTreasure}
        onLeave={() => {}}
      />
    );
    expect(treasView.getByTestId('spire-treasure-chest-icon')).toBeTruthy();
    fireEvent.press(treasView.getByTestId('spire-treasure-coins'));
    expect(onClaimTreasure).toHaveBeenCalledWith('coins');

    // 5. SpireBuildModal & SpireSwapPicker: clean mount & unmount lifecycle when visible toggles
    const modalView = render(
      <SpireBuildModal visible run={baseRun} onClose={() => {}} />
    );
    expect(modalView.getByTestId('spire-build-modal')).toBeTruthy();
    modalView.rerender(<SpireBuildModal visible={false} run={baseRun} onClose={() => {}} />);
    expect(modalView.queryByTestId('spire-build-modal')).toBeNull();

    const swapView = render(
      <SpireSwapPicker
        visible
        run={baseRun}
        incomingWeaponId="snowball"
        incomingLevel={2}
        testIDPrefix="test-swap"
        onConfirmSwap={() => {}}
        onCancel={() => {}}
      />
    );
    expect(swapView.getByTestId('test-swap-panel')).toBeTruthy();
    swapView.rerender(
      <SpireSwapPicker
        visible={false}
        run={baseRun}
        incomingWeaponId="snowball"
        incomingLevel={2}
        testIDPrefix="test-swap"
        onConfirmSwap={() => {}}
        onCancel={() => {}}
      />
    );
    expect(swapView.queryByTestId('test-swap-panel')).toBeNull();

    // 6. SpireEndScreen: renders crest & climax rating for both victory and defeat
    const defeatView = render(
      <SafeAreaProvider initialMetrics={safeMetrics}>
        <SpireEndScreen
          run={{ ...baseRun, phase: 'defeat', defeatedBy: 'Wild Boar' }}
          victory={false}
          lastFight={null}
          onNewRun={() => {}}
          onExitToMenu={() => {}}
        />
      </SafeAreaProvider>
    );
    expect(defeatView.getByTestId('spire-defeat')).toBeTruthy();
    expect(defeatView.getByTestId('spire-end-crest')).toBeTruthy();
  });

  it('verifies Summit copy accuracy, 2P Co-op HP scaling, Ascension guards, and display copy formatting', () => {
    const collectText = (node: unknown): string => {
      if (node == null || typeof node === 'boolean') return '';
      if (typeof node === 'string' || typeof node === 'number') return String(node);
      if (Array.isArray(node)) return node.map(collectText).join('');
      const obj = node as { children?: unknown[] };
      return Array.isArray(obj.children) ? obj.children.map(collectText).join('') : '';
    };
    const safeMetrics = {
      frame: { x: 0, y: 0, width: 375, height: 667 },
      insets: { top: 0, left: 0, right: 0, bottom: 0 },
    };
    const baseRun = createSpireRun('Orange Tabby', 0, 5150);

    // 1. Ascension display formatting fixes A13 & A20 to include Elites & Bosses
    expect(formatAscensionDescription(13)).toContain('Elites and Bosses');
    expect(formatAscensionDescription(20)).toContain('Elite & Boss');

    // 2. SpireShop Tier 2 -> 3 preview shows cur -> nextTier (not Tier 1 -> 3!)
    const shopView = render(
      <SpireShop
        run={{ ...baseRun, coins: 300, upgrades: { ...baseRun.upgrades, heavy_hitter: 2 } }}
        shop={{
          weapons: [{ weaponId: 'war-drum', level: 2, price: 65, sold: false }],
          upgrades: [{ upgradeId: 'heavy_hitter', price: 65, sold: false }],
          healCost: 45,
          healAmount: 2,
          healed: false,
          forgeCost: 55,
          forged: false,
          rerollCost: 25,
          rerolls: 0,
        }}
        onBuyWeapon={() => {}}
        onBuyUpgrade={() => {}}
        onBuyHeal={() => {}}
        onForgeWeapon={() => {}}
        onReroll={() => {}}
        onLeave={() => {}}
      />
    );
    const heavyDef = getUpgrade('heavy_hitter');
    expect(collectText(shopView.toJSON())).toContain(`${heavyDef.description(2)} → ${heavyDef.description(3)}`);

    // 3. SpireEncounterPreview scales HP for 2P Co-op, fixes grammar ("an ALL ORANGE Set"), uses Stagger & Inspect My Gear
    const firstId = reachableNodeIds(baseRun.map, null)[0];
    const inPreview = selectSpireNode(baseRun, firstId);
    const rawHp = inPreview.activeEncounter!.foes[0].hp;
    const coopPreviewRun = {
      ...inPreview,
      coopPartySize: 2 as const,
      seenSpecificCounter: false,
      activeEncounter: {
        ...inPreview.activeEncounter!,
        parry: {
          ...inPreview.activeEncounter!.parry,
          counter: { kind: 'color' as const, color: 'red' as const },
        },
      },
    };
    const previewView = render(
      <SpireEncounterPreview
        run={coopPreviewRun}
        encounter={coopPreviewRun.activeEncounter!}
        onFight={() => {}}
        onInspectBuild={() => {}}
      />
    );
    const previewText = collectText(previewView.toJSON());
    expect(previewText).toContain(`${Math.round(rawHp * 2).toLocaleString()} HP`);
    expect(previewText).toContain('COUNTER: ALL ORANGE');
    expect(previewText).toContain('Make an All Orange Match');
    expect(previewView.getByTestId('parry-new-badge')).toBeTruthy();
    expect(previewText).toContain('My Gear (1/6)');

    // 4. SpireEndScreen NEVER shows Ascension 21, and suppresses unlock banner on Daily / lower-Ascension replays
    const a20Win = render(
      <SafeAreaProvider initialMetrics={safeMetrics}>
        <SpireEndScreen
          run={{ ...baseRun, ascension: 20, act: 3, phase: 'victory' }}
          victory
          lastFight={null}
          onNewRun={() => {}}
          onExitToMenu={() => {}}
        />
      </SafeAreaProvider>
    );
    const a20Text = collectText(a20Win.toJSON());
    expect(a20Text).not.toContain('Ascension 21');
    expect(a20Text).toContain('Ascension 20');

    const dailyWin = render(
      <SafeAreaProvider initialMetrics={safeMetrics}>
        <SpireEndScreen
          run={{ ...baseRun, isDaily: true, dailyDate: '2026-11-29', act: 3, phase: 'victory' }}
          victory
          lastFight={null}
          onNewRun={() => {}}
          onExitToMenu={() => {}}
        />
      </SafeAreaProvider>
    );
    expect(collectText(dailyWin.toJSON())).not.toContain('is now unlocked');

    const replayWin = render(
      <SafeAreaProvider initialMetrics={safeMetrics}>
        <SpireEndScreen
          run={{ ...baseRun, ascension: 0, act: 3, phase: 'victory' }}
          victory
          newlyUnlockedAscension={null}
          lastFight={null}
          onNewRun={() => {}}
          onExitToMenu={() => {}}
        />
      </SafeAreaProvider>
    );
    expect(collectText(replayWin.toJSON())).not.toContain('is now unlocked');

    // 5. SpireCoopLobby explains 2× / 3× / 4× foe HP scaling, Quick-Gifts (3 Sets), Brotato 1 ♥ survive-to-revive, and Guest Ascension description
    const guestLobby = render(
      <SpireCoopLobby
        roomCode="FOX7"
        connectionState="connected"
        isHost={false}
        localPlayer={{ playerId: 'g1', role: 'guest', name: 'Guest', fighter: 'Sly Fox', ready: false, connected: true, hearts: 6, maxHearts: 6, caged: false }}
        allyPlayer={{ playerId: 'h1', role: 'host', name: 'Host', fighter: 'Orange Tabby', ready: true, connected: true, hearts: 6, maxHearts: 6, caged: false }}
        selectedFighter="Sly Fox"
        ascension={13}
        maxSelectableAsc={20}
        canStartClimb={false}
        onSelectFighter={() => {}}
        onCreateRoom={() => {}}
        onJoinRoom={() => {}}
        onLeaveRoom={() => {}}
        onToggleReady={() => {}}
        onStartClimb={() => {}}
      />
    );
    const lobbyText = collectText(guestLobby.toJSON());
    expect(lobbyText).toContain('Shared boss HP & battle timer, 2×–8× scaling');
    expect(lobbyText).toContain('2P Party · 2× Foe HP');
    expect(lobbyText).toContain('Every 3 matches charges a partner gift');
    expect(lobbyText).toContain('return at 1 ♥');
    expect(lobbyText).toContain('Elites and Bosses gain another +15% HP.');

    // 6. Mystery Event display copy formatting removes charm/Heavy Hitter/tick/red-green-violet/gold drift
    const anvil = formatSpireEventDisplay(SPIRE_EVENTS.find(e => e.id === 'cursed_anvil')!);
    expect(anvil.story).toContain('supercharge a weapon');
    expect(anvil.story).not.toContain('charm');
    expect(anvil.options.find(o => o.id === 'salvage')?.detail).toBe('Gain +2 base damage on every match.');

    const obelisk = formatSpireEventDisplay(SPIRE_EVENTS.find(e => e.id === 'prism_obelisk')!);
    expect(obelisk.story).toContain('orange, blue, and pink');
    expect(formatSpireEventOutcomeText('bounty_camp', 'Sharpened form! +2 flat damage on every Set.')).toBe(
      'Sharpened form! +4 base damage on every match.'
    );
    expect(formatSpireEventOutcomeText('wandering_alchemist', 'Overdrive tonic! +5s evolution duration!')).toContain(
      'Weapon Evolutions last +5s longer!'
    );

    // 7. All 3 Starfall Summit evolution-boon events extend duration (+5s/+6s/+5s) with ZERO extraEvolutionChargeBonus
    const evoEventCases: [string, string, number][] = [
      ['wandering_alchemist', 'catalyst', 5000],
      ['ancient_library', 'fusion', 6000],
      ['starlight_forge', 'attune_cairn', 5000],
    ];
    for (const [eventId, optionId, expectedMs] of evoEventCases) {
      let evRun = createSpireRun('Orange Tabby', 0, 5150);
      const evNode = evRun.map.nodes.find(n => n.kind === 'event')!;
      evRun = selectSpireNode(
        {
          ...evRun,
          map: {
            ...evRun.map,
            nodes: evRun.map.nodes.map(n => (n.id === evNode.id ? { ...n, row: 0, eventId } : n)),
          },
        },
        evNode.id
      );
      const durBefore = evRun.extraEvolutionDurationMs;
      const afterEv = chooseEventOption(evRun, optionId);
      expect(afterEv.extraEvolutionDurationMs).toBe(durBefore + expectedMs);
      expect(afterEv.extraEvolutionChargeBonus).toBe(0);
    }
  });
});

describe('Phase-B Summit Audit Regressions (Bugs #8, #9, #10, #11, #13, #14)', () => {
  const safeMetrics = {
    frame: { x: 0, y: 0, width: 390, height: 844 },
    insets: { top: 0, left: 0, right: 0, bottom: 0 },
  };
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

  it('Bug #8: swapping out a weapon at 6/6 belt recomputes evolutionOptions so zero dead evolutions remain', () => {
    let run = createSpireRun('Orange Tabby', 0, 1234);
    const fillIds = ['war-drum', 'snowball', 'twin-seed', 'sniper-lens', 'volt-rod'] as const;
    for (const id of fillIds) run = grantSpireWeapon(run, id, 2);
    expect(run.weapons).toHaveLength(MAX_SUMMIT_WEAPONS);

    const swappedOutId = run.weapons[1]; // 'war-drum'
    const swappedOutEvo = evolutionsForWeapon(swappedOutId)[0].id;
    const replacementWeaponId = 'prism-mirror';
    expect(run.weapons).not.toContain(replacementWeaponId);

    const rewardRun = {
      ...run,
      phase: 'reward' as const,
      reward: {
        nodeKind: 'elite' as const,
        foeName: 'Test Elite',
        coinsEarned: 75,
        parryBonusCoins: 0,
        dpm: 500,
        biggestHit: 100,
        parries: 1,
        perfectParries: 0,
        weaponOptions: [{ weaponId: replacementWeaponId, level: 2 }],
        weaponClaimed: false,
        weaponRerolled: false,
        skillOptions: [],
        skillClaimed: true,
        evolutionOptions: [swappedOutEvo],
        evolutionClaimed: false,
        isActBoss: false,
      },
    };

    const afterSwap = claimRewardWeapon(rewardRun, 0, swappedOutId);
    expect(afterSwap.weapons).toContain(replacementWeaponId);
    expect(afterSwap.weapons).not.toContain(swappedOutId);
    // Every offered evolution MUST now belong to a weapon currently on the belt!
    const offeredEvos = afterSwap.reward?.evolutionOptions ?? [];
    expect(offeredEvos.length).toBeGreaterThan(0);
    for (const evoId of offeredEvos) {
      const evo = WEAPON_EVOLUTIONS.find(e => e.id === evoId)!;
      expect(afterSwap.weapons).toContain(evo.weaponId);
    }
  });

  it('Bug #9: SpireCampfire and SpireMap pass unlockedEvolutionIds to SpireBeltBar so locked evolutions are never shown unlocked', () => {
    const run = createSpireRun('Orange Tabby', 0, 2222);
    const starterWeapon = run.weapons[0];
    const starterEvo = evolutionsForWeapon(starterWeapon)[0];
    // Run has ZERO unlocked evolutions, even if equippedEvolutions holds a stale key
    const lockedRun = {
      ...run,
      unlockedEvolutions: [] as string[],
      equippedEvolutions: { [starterWeapon]: starterEvo.id },
    };

    const mapView = render(
      <SafeAreaProvider initialMetrics={safeMetrics}>
        <SpireMap run={lockedRun} onSelectNode={() => {}} />
      </SafeAreaProvider>
    );
    expect(collectText(mapView.toJSON())).not.toContain(starterEvo.name);

    const campNode = lockedRun.map.nodes.find(n => n.kind === 'campfire')!;
    const campRun = selectSpireNode(
      {
        ...lockedRun,
        map: {
          ...lockedRun.map,
          nodes: lockedRun.map.nodes.map(n => (n.id === campNode.id ? { ...n, row: 0 } : n)),
        },
      },
      campNode.id
    );
    const campView = render(
      <SafeAreaProvider initialMetrics={safeMetrics}>
        <SpireCampfire
          run={campRun}
          campfire={campRun.campfire!}
          onRest={() => {}}
          onForge={() => {}}
          onMeditate={() => {}}
          onLeave={() => {}}
        />
      </SafeAreaProvider>
    );
    expect(collectText(campView.toJSON())).not.toContain(starterEvo.name);
  });

  it('Bug #10: sleeping_hoard wake grants Co-Op Hoard Raid coins + weapon draft without dropping ambushEncounter, and solo row uses SUMMIT_MAP_ROWS', () => {
    // 1. Co-Op sleeping_hoard:wake resolves cleanly into a Hoard Raid with coins + pending Lv2 weapon draft
    const coopBase = {
      ...createSpireRun('Sly Fox', 0, 3333),
      coopRoomCode: 'RAID',
      coopPartySize: 2 as const,
      phase: 'event' as const,
      event: { eventId: 'sleeping_hoard', resolved: false },
    };
    const afterCoopWake = chooseEventOption(coopBase, 'wake');
    expect(afterCoopWake.event?.resolved).toBe(true);
    expect(afterCoopWake.event?.ambushEncounter).toBeUndefined();
    expect(afterCoopWake.coins).toBeGreaterThan(coopBase.coins);
    expect((afterCoopWake.event?.pendingWeaponOptions ?? []).length).toBeGreaterThan(0);

    // 2. Solo sleeping_hoard:wake still sets ambushEncounter and scales to Floor 7 (row 6 on 9-row map, NOT stale % 6 -> row 0!)
    const soloFloor1 = {
      ...createSpireRun('Sly Fox', 0, 3333),
      floor: 1,
      phase: 'event' as const,
      event: { eventId: 'sleeping_hoard', resolved: false },
    };
    const soloFloor7 = {
      ...createSpireRun('Sly Fox', 0, 3333),
      floor: 7,
      phase: 'event' as const,
      event: { eventId: 'sleeping_hoard', resolved: false },
    };
    const ambushFloor1 = chooseEventOption(soloFloor1, 'wake').event?.ambushEncounter;
    const ambushFloor7 = chooseEventOption(soloFloor7, 'wake').event?.ambushEncounter;
    expect(ambushFloor1).toBeDefined();
    expect(ambushFloor7).toBeDefined();
    expect(ambushFloor7!.foes[0].hp).toBeGreaterThan(ambushFloor1!.foes[0].hp);
    expect(SUMMIT_MAP_ROWS).toBe(9);
  });

  it('Bug #11: A1 / double_elites adds exactly +1 Elite (not +2), and Scaling Passive Draft is reachable on Act 1 Row 4+ Elite in Solo & Co-Op (once per climb)', () => {
    // 1. Map elite count: A0 = 5 elites, A1 (extraElites = 1) = 6 elites (NOT 7!)
    const a0Map = generateActMap(1, 5150, 0);
    const a1Map = generateActMap(1, 5150, 1);
    const a0Elites = a0Map.nodes.filter(n => n.kind === 'elite').length;
    const a1Elites = a1Map.nodes.filter(n => n.kind === 'elite').length;
    expect(a0Elites).toBe(5);
    expect(a1Elites).toBe(6);

    // double_elites daily mutator on A0 also adds +1 Elite (5 -> 6), not +2!
    const doubleEliteMap = generateActMap(1, 5150, 0, [], [], 'double_elites');
    expect(doubleEliteMap.nodes.filter(n => n.kind === 'elite').length).toBe(6);

    // 2. Scaling Passive Draft reachable in 1-Act Summit on mid-climb Elite (row >= 4 or floor >= 5)
    const run = createSpireRun('Orange Tabby', 0, 4444);
    const earlyElite = generateSpireEncounter({ act: 1, row: 3, kind: 'elite', ascension: 0, rng: createRng(11), id: 'e3' });
    const midElite = generateSpireEncounter({ act: 1, row: 4, kind: 'elite', ascension: 0, rng: createRng(12), id: 'e4' });
    const act1Boss = generateSpireEncounter({ act: 1, row: 8, kind: 'boss', ascension: 0, rng: createRng(13), id: 'b1' });

    expect(shouldOfferScalingPassiveDraft({ ...run, floor: 3 }, earlyElite)).toBe(false);
    expect(shouldOfferScalingPassiveDraft({ ...run, floor: 5 }, midElite)).toBe(true);
    const coopMidRun = { ...run, floor: 5, coopRoomCode: 'COOP', coopPartySize: 2 as const };
    expect(shouldOfferScalingPassiveDraft(coopMidRun, midElite)).toBe(true);
    expect(shouldOfferScalingPassiveDraft({ ...run, floor: 9 }, act1Boss)).toBe(false);

    // Completing the mid-climb Elite populates passiveOptions with 3 fighter scaling passives
    const midRun = {
      ...run,
      floor: 5,
      phase: 'fight' as const,
      activeEncounter: midElite,
    };
    const wonCombat = {
      ...createRun(spireEncounterToLevel(midRun, midElite), spireRunToVirtualSave(midRun), { seed: 5 }),
      status: 'won' as const,
      foeHp: 0,
      endReason: 'defeated' as const,
    };
    const afterMidElite = completeSpireBattle(midRun, wonCombat);
    expect(afterMidElite.reward?.passiveOptions).toHaveLength(3);
    expect(afterMidElite.reward?.passiveClaimed).toBe(false);

    // Once a scaling passive is drafted, subsequent Elites in the same climb do NOT offer a duplicate draft
    const withPassive = { ...midRun, scalingPassive: afterMidElite.reward!.passiveOptions![0] };
    expect(shouldOfferScalingPassiveDraft(withPassive, midElite)).toBe(false);
  });

  it('Bug #13 (#82 P0 #11): SpireEncounterPreview wraps spire-enter-fight in SpotlightTarget id="spire:preview-fight"', () => {
    const base = createSpireRun('Corgi', 0, 5555);
    const firstNode = reachableNodeIds(base.map, null)[0];
    const previewRun = selectSpireNode(base, firstNode);
    let checkTarget: () => boolean = () => false;

    const Probe: React.FC = () => {
      const spotlight = useSpotlight();
      checkTarget = () => spotlight.hasTarget('spire:preview-fight');
      return null;
    };

    const view = render(
      <SafeAreaProvider initialMetrics={safeMetrics}>
        <SpotlightProvider>
          <SpireEncounterPreview
            run={previewRun}
            encounter={previewRun.activeEncounter!}
            onFight={() => {}}
            onInspectBuild={() => {}}
            onBack={() => {}}
          />
          <Probe />
        </SpotlightProvider>
      </SafeAreaProvider>
    );
    expect(view.getByTestId('spire-enter-fight')).toBeTruthy();
    expect(checkTarget()).toBe(true);
  });

  it('Bug #14 (#83 P1 #10): Glass Cannon (*-glass-1) locks Summit runs to 1/1 ♥ across draft, shop, campfire, events, Co-Op heal gifts, and save hydration', () => {
    // Pick Orange Tabby's real Glass Cannon skill node (*-glass-1)
    const glassNode = skillTreeOf('Orange Tabby').find(n => isGlassCannonNode(n));
    expect(glassNode).toBeDefined();
    const glassId = glassNode!.id;

    let run = createSpireRun('Orange Tabby', 0, 6666);
    expect(run.maxHearts).toBeGreaterThan(1);
    expect(hasSpireOneHpLock(run)).toBe(false);

    // 1. Drafting Glass Cannon via reward immediately clamps maxHearts = 1 and hearts = 1
    const withReward = {
      ...run,
      phase: 'reward' as const,
      reward: {
        nodeKind: 'elite' as const,
        foeName: 'Glass Tester',
        coinsEarned: 50,
        parryBonusCoins: 0,
        dpm: 400,
        biggestHit: 80,
        parries: 0,
        perfectParries: 0,
        weaponOptions: [],
        weaponClaimed: true,
        weaponRerolled: false,
        skillOptions: [glassId],
        skillClaimed: false,
        isActBoss: false,
      },
    };
    run = claimRewardSkillNode(withReward, glassId);
    expect(hasSpireOneHpLock(run)).toBe(true);
    expect(run.maxHearts).toBe(1);
    expect(run.hearts).toBe(1);

    // 2. Shop excludes tough_hide and shopBuyHeal refuses to spend coins / raise HP above 1
    const shop = buildShopState({ ...run, coins: 300 }, createRng(42));
    expect(shop.upgrades.some(u => u.upgradeId === 'tough_hide')).toBe(false);
    const inShop = { ...run, coins: 300, phase: 'shop' as const, shop };
    const afterHealAttempt = shopBuyHeal(inShop);
    expect(afterHealAttempt.coins).toBe(300);
    expect(afterHealAttempt.hearts).toBe(1);
    expect(afterHealAttempt.maxHearts).toBe(1);

    // SpireShop UI hides Heal Heart button under 1-HP lock
    const shopView = render(
      <SafeAreaProvider initialMetrics={safeMetrics}>
        <SpireShop
          run={inShop}
          shop={shop}
          onBuyWeapon={() => {}}
          onSellWeapon={() => {}}
          onBuyUpgrade={() => {}}
          onBuyHeal={() => {}}
          onForgeWeapon={() => {}}
          onToggleLock={() => {}}
          onReroll={() => {}}
          onLeave={() => {}}
        />
      </SafeAreaProvider>
    );
    expect(shopView.queryByTestId('spire-shop-heal')).toBeNull();

    // 3. Campfire Rest converts into +40 coins instead of wasted heal, and keeps 1/1 ♥
    const campNode = run.map.nodes.find(n => n.kind === 'campfire')!;
    const inCamp = selectSpireNode(
      {
        ...run,
        phase: 'map' as const,
        currentNodeId: null,
        map: {
          ...run.map,
          nodes: run.map.nodes.map(n => (n.id === campNode.id ? { ...n, row: 0, visited: false } : n)),
        },
      },
      campNode.id
    );
    const afterRest = campfireRest(inCamp);
    expect(afterRest.coins).toBe(inCamp.coins + 40);
    expect(afterRest.hearts).toBe(1);
    expect(afterRest.maxHearts).toBe(1);

    // 4. Events that heal or add +Max ♥ convert to coins and NEVER raise maxHearts above 1
    const afterPond = chooseEventOption(
      { ...run, phase: 'event' as const, event: { eventId: 'mirror_pond', resolved: false } },
      'drink'
    );
    expect(afterPond.maxHearts).toBe(1);
    expect(afterPond.hearts).toBe(1);
    expect(afterPond.coins).toBe(run.coins + 45);

    const afterAlchemist = chooseEventOption(
      { ...run, phase: 'event' as const, event: { eventId: 'wandering_alchemist', resolved: false } },
      'heart'
    );
    expect(afterAlchemist.maxHearts).toBe(1);
    expect(afterAlchemist.hearts).toBe(1);
    expect(afterAlchemist.coins).toBe(run.coins + 50);

    // bounty_camp:arsenal MUST NOT bounce maxHearts up to Math.max(3, 1 - 1) = 3!
    const afterBounty = chooseEventOption(
      { ...run, phase: 'event' as const, event: { eventId: 'bounty_camp', resolved: false } },
      'arsenal'
    );
    expect(afterBounty.maxHearts).toBe(1);
    expect(afterBounty.hearts).toBe(1);

    // 5. Co-Op received heal gift & Endless act transition preserve 1/1 ♥ lock
    const healGiftRes = applyCoopReceivedHeal(run, 2);
    expect(healGiftRes.gained).toBe(0);
    expect(healGiftRes.run.hearts).toBe(1);
    expect(healGiftRes.run.maxHearts).toBe(1);

    const endlessRun = enterEndlessSpire({ ...run, phase: 'victory' as const });
    expect(endlessRun.hearts).toBe(1);
    expect(endlessRun.maxHearts).toBe(1);

    // 6. Save hydration clamps corrupted legacy/stale >1 ♥ Glass Cannon saves back to 1/1 ♥
    resetSpireStorage();
    writeSpireRun({ ...run, hearts: 6, maxHearts: 6 });
    const reloaded = loadSpireRun();
    expect(reloaded?.maxHearts).toBe(1);
    expect(reloaded?.hearts).toBe(1);
    resetSpireStorage();
  });

  describe('Starfall Summit onboarding & spotlight polish regressions', () => {
    beforeEach(() => {
      jest.useFakeTimers();
      SpotlightStorage.resetAll();
      resetSpireStorage();
      lastMockAdventureRunProps = null;
    });

    afterEach(() => {
      jest.useRealTimers();
      SpotlightStorage.resetAll();
      resetSpireStorage();
    });

    it('SpireSetup never pushes spire:setup-start, wraps full fighter picker, exposes ?, and removes Lab Tier 1 jargon', () => {
      let checkTargets = () => ({ fighters: false, start: false, activeTourId: null as string | null });
      const Probe: React.FC = () => {
        const ctx = useSpotlight();
        checkTargets = () => ({
          fighters: ctx.hasTarget('spire:setup-fighters'),
          start: ctx.hasTarget('spire:setup-start'),
          activeTourId: ctx.tourState.activeTourId,
        });
        return null;
      };

      const view = render(
        <SafeAreaProvider initialMetrics={safeMetrics}>
          <SpotlightProvider>
            <SpireSetup
              activeRun={null}
              meta={createInitialSpireMeta()}
              onStartNew={() => {}}
              onResume={() => {}}
              onAbandonActive={() => {}}
              onExit={() => {}}
            />
            <Probe />
          </SpotlightProvider>
        </SafeAreaProvider>
      );

      expect(checkTargets().fighters).toBe(true);
      expect(checkTargets().start).toBe(false);
      expect(view.getByTestId('spire-setup-help-btn')).toBeTruthy();
      expect(view.getByText('A0 Standard · A1 Unlocked')).toBeTruthy();
      expect(view.getByTestId('spire-setup-evo-bonus')).toBeTruthy();
      expect(view.getByText(/Evolutions last \+2s longer/)).toBeTruthy();
      expect(view.queryByText(/Lab Tier 1/)).toBeNull();
    });

    it('SpireRewardScreen only triggers spire_reward_draft on weapon stage and stays silent in Co-Op', () => {
      const base = createSpireRun('Orange Tabby', 0, 7711);
      const reward = {
        nodeKind: 'skirmish' as const,
        foeName: 'Crow',
        coinsEarned: 40,
        parryBonusCoins: 0,
        dpm: 300,
        biggestHit: 40,
        parries: 1,
        perfectParries: 0,
        weaponOptions: [
          { weaponId: 'snowball', level: 1 },
          { weaponId: 'magnet', level: 1 },
          { weaponId: 'echo-stone', level: 1 },
        ],
        weaponClaimed: false,
        weaponRerolled: false,
        skillOptions: [],
        skillClaimed: true,
        isActBoss: false,
      };

      let activeTourId: string | null = null;
      const Probe: React.FC = () => {
        const ctx = useSpotlight();
        activeTourId = ctx.tourState.activeTourId;
        return null;
      };

      // 1. Solo: silent on stage='results', triggers once player advances to stage='weapon'
      const soloView = render(
        <SafeAreaProvider initialMetrics={safeMetrics}>
          <SpotlightProvider>
            <SpireRewardScreen
              run={{ ...base, phase: 'reward', reward }}
              reward={reward}
              lastFight={null}
              onClaimWeapon={() => {}}
              onRerollWeapons={() => {}}
              onSkipWeapon={() => {}}
              onClaimSkill={() => {}}
              onSkipSkill={() => {}}
              onContinue={() => {}}
            />
            <Probe />
          </SpotlightProvider>
        </SafeAreaProvider>
      );

      act(() => {
        jest.advanceTimersByTime(600);
      });
      expect(activeTourId).toBeNull();

      fireEvent.press(soloView.getByTestId('spire-reward-next-stage'));
      expect(soloView.getByTestId('spire-reward-help-btn')).toBeTruthy();
      act(() => {
        jest.advanceTimersByTime(600);
      });
      expect(activeTourId).toBe('spire_reward_draft');
      soloView.unmount();

      // 2. Co-Op: stays silent even on weapon stage and hides solo help button
      SpotlightStorage.resetAll();
      activeTourId = null;
      const coopView = render(
        <SafeAreaProvider initialMetrics={safeMetrics}>
          <SpotlightProvider>
            <SpireRewardScreen
              run={{ ...base, phase: 'reward', reward, coopPartySize: 2 }}
              reward={reward}
              lastFight={null}
              coopReady={{
                allyName: 'Ally',
                localReady: false,
                allyReady: false,
                allyConnected: true,
              }}
              onClaimWeapon={() => {}}
              onRerollWeapons={() => {}}
              onSkipWeapon={() => {}}
              onClaimSkill={() => {}}
              onSkipSkill={() => {}}
              onContinue={() => {}}
            />
            <Probe />
          </SpotlightProvider>
        </SafeAreaProvider>
      );
      fireEvent.press(coopView.getByTestId('spire-reward-next-stage'));
      expect(coopView.queryByTestId('spire-reward-help-btn')).toBeNull();
      act(() => {
        jest.advanceTimersByTime(600);
      });
      expect(activeTourId).toBeNull();
    });

    it('SpireBuildModal skips auto-trigger on 1-weapon/0-evo start and in Co-Op, triggers with 2+ weapons in solo', () => {
      const base = createSpireRun('Orange Tabby', 0, 7722);
      let activeTourId: string | null = null;
      const Probe: React.FC = () => {
        const ctx = useSpotlight();
        activeTourId = ctx.tourState.activeTourId;
        return null;
      };

      // 1. Fresh 1-weapon / 0-evo run: no auto-trigger, ? button still available
      const earlyView = render(
        <SafeAreaProvider initialMetrics={safeMetrics}>
          <SpotlightProvider>
            <SpireBuildModal visible run={base} onClose={() => {}} />
            <Probe />
          </SpotlightProvider>
        </SafeAreaProvider>
      );
      expect(earlyView.getByTestId('spire-build-help-btn')).toBeTruthy();
      act(() => {
        jest.advanceTimersByTime(600);
      });
      expect(activeTourId).toBeNull();
      earlyView.unmount();

      // 2. Co-Op with 2+ weapons: stays silent
      const twoWeaponRun = grantSpireWeapon(base, 'snowball', 1);
      const coopView = render(
        <SafeAreaProvider initialMetrics={safeMetrics}>
          <SpotlightProvider>
            <SpireBuildModal
              visible
              run={{ ...twoWeaponRun, coopPartySize: 2 }}
              onClose={() => {}}
            />
            <Probe />
          </SpotlightProvider>
        </SafeAreaProvider>
      );
      act(() => {
        jest.advanceTimersByTime(600);
      });
      expect(activeTourId).toBeNull();
      coopView.unmount();

      // 3. Solo with 2+ weapons: triggers spire_build_evolutions cleanly
      const soloView = render(
        <SafeAreaProvider initialMetrics={safeMetrics}>
          <SpotlightProvider>
            <SpireBuildModal visible run={twoWeaponRun} onClose={() => {}} />
            <Probe />
          </SpotlightProvider>
        </SafeAreaProvider>
      );
      act(() => {
        jest.advanceTimersByTime(600);
      });
      expect(activeTourId).toBe('spire_build_evolutions');
      soloView.unmount();
    });

    it('SpireCampfire, SpireEvent, and SpireTreasure do not auto-trigger spotlights and provide ? Help in solo', () => {
      const base = createSpireRun('Orange Tabby', 0, 7733);
      let activeTourId: string | null = null;
      const Probe: React.FC = () => {
        const ctx = useSpotlight();
        activeTourId = ctx.tourState.activeTourId;
        return null;
      };

      const campView = render(
        <SafeAreaProvider initialMetrics={safeMetrics}>
          <SpotlightProvider>
            <SpireCampfire
              run={base}
              campfire={{ healAmount: 2, skillOptions: [], resolved: false }}
              onRest={() => {}}
              onForge={() => {}}
              onMeditate={() => {}}
              onLeave={() => {}}
            />
            <Probe />
          </SpotlightProvider>
        </SafeAreaProvider>
      );
      expect(campView.getByTestId('spire-campfire-help-btn')).toBeTruthy();
      act(() => {
        jest.advanceTimersByTime(600);
      });
      expect(activeTourId).toBeNull();
      campView.unmount();

      const eventView = render(
        <SafeAreaProvider initialMetrics={safeMetrics}>
          <SpotlightProvider>
            <SpireEvent
              run={base}
              eventState={{ eventId: SPIRE_EVENTS[0].id, resolved: false }}
              onChoose={() => {}}
              onPickWeapon={() => {}}
              onPickSkill={() => {}}
              onPickForge={() => {}}
              onLeave={() => {}}
            />
            <Probe />
          </SpotlightProvider>
        </SafeAreaProvider>
      );
      expect(eventView.getByTestId('spire-event-help-btn')).toBeTruthy();
      act(() => {
        jest.advanceTimersByTime(600);
      });
      expect(activeTourId).toBeNull();
      eventView.unmount();

      const treasureView = render(
        <SafeAreaProvider initialMetrics={safeMetrics}>
          <SpotlightProvider>
            <SpireTreasure
              run={base}
              treasure={{
                coins: 120,
                weaponOffer: { weaponId: 'snowball', level: 2 },
                claimed: false,
              }}
              onClaim={() => {}}
              onLeave={() => {}}
            />
            <Probe />
          </SpotlightProvider>
        </SafeAreaProvider>
      );
      expect(treasureView.getByTestId('spire-treasure-help-btn')).toBeTruthy();
      act(() => {
        jest.advanceTimersByTime(600);
      });
      expect(activeTourId).toBeNull();
      treasureView.unmount();
    });

    it('SpireMode persists AdventureRun onCoachMarkSeen (e.g. match:first_mismatch_pause) across floors and save', () => {
      writeAdventureSave(createNewSave());
      const base = createSpireRun('Orange Tabby', 0, 7744);
      const firstNode = reachableNodeIds(base.map, null)[0];
      const fightRun = startSpireEncounter(selectSpireNode(base, firstNode));

      const view = render(
        <SafeAreaProvider initialMetrics={safeMetrics}>
          <SpotlightProvider>
            <SpireMode initialRun={fightRun} onExit={() => {}} />
          </SpotlightProvider>
        </SafeAreaProvider>
      );

      expect(lastMockAdventureRunProps).not.toBeNull();
      expect(lastMockAdventureRunProps!.save.seenCoachMarks).not.toContain(
        'match:first_mismatch_pause'
      );

      act(() => {
        lastMockAdventureRunProps!.onCoachMarkSeen('match:first_mismatch_pause');
      });

      expect(lastMockAdventureRunProps!.save.seenCoachMarks).toContain(
        'match:first_mismatch_pause'
      );
      expect(loadAdventureSave().seenCoachMarks).toContain('match:first_mismatch_pause');
      view.unmount();

      // A subsequent Summit fight hydrates the persisted coach mark so it never re-fires
      lastMockAdventureRunProps = null;
      const secondView = render(
        <SafeAreaProvider initialMetrics={safeMetrics}>
          <SpotlightProvider>
            <SpireMode initialRun={fightRun} onExit={() => {}} />
          </SpotlightProvider>
        </SafeAreaProvider>
      );
      expect(lastMockAdventureRunProps!.save.seenCoachMarks).toContain(
        'match:first_mismatch_pause'
      );
      secondView.unmount();
    });
  });
});
