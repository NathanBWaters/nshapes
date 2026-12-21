/**
 * Contraption Lab v2 — Unit & Integration Guardrails.
 * Verifies:
 *  - All 16 attributes, 22 weapons, 46 converter relics, 5 presets, and 6 biome enemies
 *  - Progressive Disclosure (`getVisibleLabAttributes` hides unused 0-stats until active!)
 *  - Nathan's dream Brotato loop (`Links -> Coins -> Damage + >100% Double Blast -> Shrapnel Loom`)
 *  - Playstyle-warping Trait Hunts (`All-Bolt`, `Rainbow`, `All-Unique`, `Shading Dare`)
 *  - Long Pinball cascades (`Marks -> Laser -> Ricochet -> Pinball Bombs -> Blast -> Echo`) with card VFX
 *  - Overshield mistake absorption (`Aegis Ward` + `applyLabMistake`)
 *  - Full cross-floor RunCarryoverState (hardened Slot Power, Starting Links, Coins, Permanent Evolutions)
 */
import { allSets } from '@/adventure/engine/sets';
import { getIconRegistryEntry } from '@/components/Icon';
import { LAB_ATTRIBUTES, LAB_ENEMIES, LAB_PRESETS, LAB_RELICS, LAB_WEAPONS } from '@/lab/catalog';
import {
  advanceAfterLabFloorWin,
  applyLabMistake,
  buyLabShopOffer,
  computeLabLiveStats,
  computeShopSynergyCallout,
  createLabRun,
  evolveLabWeapon,
  forgeLabBoardSlot,
  forgeLabStartingLink,
  getVisibleLabAttributes,
  resolveLabMatch,
  startLabFloor,
} from '@/lab/engine';
import type { Card } from '@/types';

describe('Contraption Lab v2 Engine', () => {
  it('registers only verified ICON_REGISTRY keys across all 16 attributes, 22 weapons, 46 relics, 5 presets, and 6 enemies', () => {
    for (const a of LAB_ATTRIBUTES) expect(getIconRegistryEntry(a.icon)).toBeDefined();
    for (const w of LAB_WEAPONS) expect(getIconRegistryEntry(w.icon)).toBeDefined();
    for (const r of LAB_RELICS) expect(getIconRegistryEntry(r.icon)).toBeDefined();
    for (const e of LAB_ENEMIES) expect(getIconRegistryEntry(e.enemy.icon)).toBeDefined();
    expect(LAB_ATTRIBUTES.length).toBe(16);
    expect(LAB_WEAPONS.length).toBe(22);
    expect(LAB_RELICS.length).toBe(46);
    expect(LAB_PRESETS.length).toBe(5);
    expect(LAB_ENEMIES.length).toBe(6);
  });

  it('hides unused 0-stats via progressive disclosure until activated by the build', () => {
    const fresh = createLabRun('fresh', 101);
    const { run, fight } = startLabFloor(fresh);
    const stats = computeLabLiveStats(run, fight);
    const visibleIds = getVisibleLabAttributes(run, fight, stats, null).map(a => a.id);

    // Fresh start has 1 starting link and 18 coins — zero fire, laser, blast, echo, etc.
    expect(visibleIds).toContain('coins');
    expect(visibleIds).toContain('links');
    expect(visibleIds).not.toContain('fire');
    expect(visibleIds).not.toContain('laser');
    expect(visibleIds).not.toContain('ricochet');
    expect(visibleIds).not.toContain('blast');
    expect(visibleIds).not.toContain('echo');
    expect(visibleIds).not.toContain('shields');
    expect(visibleIds).not.toContain('bolts');

    // Once Flint Spark is added, Fire wakes up and appears immediately!
    const withFire = { ...run, weapons: [...run.weapons, 'flint-spark'] };
    const fireStats = computeLabLiveStats(withFire, fight);
    const fireVisibleIds = getVisibleLabAttributes(withFire, fight, fireStats, null).map(a => a.id);
    expect(fireVisibleIds).toContain('fire');
    expect(fireVisibleIds).not.toContain('laser');
  });

  it('executes the Links -> Coins -> Damage + Blast % causal loop cleanly with VFX metadata', () => {
    const baseRun = createLabRun('links_coins_bombs', 1337);
    const richRun = {
      ...baseRun,
      coins: 60,
      attrs: { ...baseRun.attrs, startingLinks: 4, totalCoinsEarned: 110 },
      relics: [...baseRun.relics, 'shrapnel-loom', 'blast-anvil'],
    };
    const { run, fight } = startLabFloor(richRun);
    expect(fight.connections.length).toBe(4);

    const liveBefore = computeLabLiveStats(run, fight);
    expect(liveBefore.blastPct).toBe(145);
    expect(liveBefore.heavyPurseBonus).toBe(30);

    const sets = allSets(fight.board, fight.activeAttributes);
    expect(sets.length).toBeGreaterThan(0);

    const res = resolveLabMatch(run, fight, sets[0]);
    expect(res.valid).toBe(true);
    expect(res.steps.length).toBeGreaterThanOrEqual(4);

    const sources = res.steps.map(s => s.sourceRef);
    expect(sources).toContain('relic:gilded-tethers');
    expect(sources).toContain('relic:heavy-purse');
    expect(sources).toContain('weapon:blast-powder');
    expect(sources).toContain('relic:blast-anvil');
    expect(res.steps.find(s => s.sourceRef === 'weapon:blast-powder')?.vfx).toBe('explosion');
    for (const step of res.steps) {
      expect(step.vfx).toBeDefined();
    }

    expect(res.totalDamage).toBeGreaterThan(50);
    expect(res.totalDamage).toBeLessThan(650);
    expect(allSets(res.fight.board, res.fight.activeAttributes).length).toBeGreaterThan(0);
    expect(res.run.coins).toBeGreaterThan(richRun.coins);
  });

  it('rewards All-Bolt, Rainbow, and All-Unique trait hunts with permanent run scaling', () => {
    const base = createLabRun('storm_prism', 2026);
    const upgraded = {
      ...base,
      weapons: [...base.weapons, 'overvolt-coil'],
      relics: [...base.relics, 'bolt-forge', 'bolt-surge', 'rainbow-beam', 'unique-anvil'],
    };
    const { run, fight } = startLabFloor(upgraded);

    // Craft an All-Bolt + Rainbow SET in slots 0, 1, 2 (all squiggle, 3 colors, 3 numbers)
    const boltTrio: Card[] = [
      { id: 'bolt-0', shape: 'squiggle', color: 'red', number: 1, shading: 'solid', selected: false },
      { id: 'bolt-1', shape: 'squiggle', color: 'green', number: 2, shading: 'solid', selected: false },
      { id: 'bolt-2', shape: 'squiggle', color: 'purple', number: 3, shading: 'solid', selected: false },
    ];
    const boardWithBolts = [...fight.board];
    boardWithBolts[0] = boltTrio[0];
    boardWithBolts[1] = boltTrio[1];
    boardWithBolts[2] = boltTrio[2];

    const boltRes = resolveLabMatch(run, { ...fight, board: boardWithBolts }, boltTrio);
    expect(boltRes.valid).toBe(true);
    expect(boltRes.isRainbow).toBe(true);
    expect(boltRes.run.attrs.boltCharge).toBe(6);
    expect(boltRes.run.attrs.rainbowCount).toBe(1);
    expect(boltRes.run.attrs.bonusLaserPct).toBeGreaterThanOrEqual(15); // Storm Battery +10% & Spectrum Ray +5%
    expect(boltRes.run.attrs.bonusRicochetPct).toBe(10);
    // Spectrum Ray fired a real Laser beam!
    expect(boltRes.steps.some(s => s.vfx === 'beam')).toBe(true);
    // Thunder Anvil stamped +4 permanent Slot Power on slots 0..2!
    expect(boltRes.fight.slotPower[0]).toBeGreaterThanOrEqual(4);
    // Volt Overdrive immediately reflects +30% Blast & +15% Echo from 6 Bolt Charge!
    const statsAfterBolt = computeLabLiveStats(boltRes.run, boltRes.fight);
    expect(statsAfterBolt.blastPct).toBeGreaterThanOrEqual(30);
    expect(statsAfterBolt.echoPct).toBeGreaterThanOrEqual(15);

    // Now craft a true All-Unique SET (3 shapes, 3 colors, 3 numbers!)
    const uniqueTrio: Card[] = [
      { id: 'uniq-0', shape: 'oval', color: 'red', number: 1, shading: 'solid', selected: false },
      { id: 'uniq-1', shape: 'diamond', color: 'green', number: 2, shading: 'solid', selected: false },
      { id: 'uniq-2', shape: 'squiggle', color: 'purple', number: 3, shading: 'solid', selected: false },
    ];
    const boardWithUnique = [...boltRes.fight.board];
    boardWithUnique[3] = uniqueTrio[0];
    boardWithUnique[4] = uniqueTrio[1];
    boardWithUnique[5] = uniqueTrio[2];

    const uniqueRes = resolveLabMatch(
      boltRes.run,
      { ...boltRes.fight, foeHp: 999, status: 'playing', board: boardWithUnique },
      uniqueTrio
    );
    expect(uniqueRes.valid).toBe(true);
    expect(uniqueRes.run.attrs.uniqueCount).toBe(1);
    // Prism Compass (+15% Laser, +15% Blast) + Unique Catalyst (+15% Blast, +10% Echo)
    expect(uniqueRes.run.attrs.bonusBlastPct).toBe(30);
    expect(uniqueRes.run.attrs.bonusEchoPct).toBe(10);
    expect(uniqueRes.steps.some(s => s.sourceRef === 'weapon:prism-compass')).toBe(true);
    expect(uniqueRes.steps.some(s => s.sourceRef === 'relic:unique-snowball')).toBe(true);
  });

  it('chains Pinball Lasers, Marks, Ricochets, and Free Blasts into long cascading combos', () => {
    const base = createLabRun('pinball_lasers', 5555);
    const juiced = {
      ...base,
      attrs: { ...base.attrs, bonusLaserPct: 80, bonusRicochetPct: 80, bonusEchoPct: 100 },
      relics: [...base.relics, 'laser-mint', 'pinball-sparks', 'blast-anvil'],
    };
    const { run, fight } = startLabFloor(juiced);

    // Ensure at least 1 card in our matched set is Marked!
    const sets = allSets(fight.board, fight.activeAttributes);
    const chosen = sets[0];
    const markedBoard = fight.board.map(c => (c.id === chosen[0].id ? { ...c, marked: true, magnet: true } : c));
    const trioWithMark = chosen.map(c => (c.id === chosen[0].id ? { ...c, marked: true, magnet: true } : c));

    const res = resolveLabMatch(run, { ...fight, foeHp: 1200, board: markedBoard }, trioWithMark);
    expect(res.valid).toBe(true);
    // Long multi-step cascade (Magnet -> Marked Column -> Laser -> Laser Mint -> Laser Anvil -> Ricochet -> Pinball Sparks -> Blast -> Echo!)
    expect(res.steps.length).toBeGreaterThanOrEqual(8);
    expect(res.steps.some(s => s.vfx === 'beam')).toBe(true);
    expect(res.steps.some(s => s.vfx === 'zap')).toBe(true);
    expect(res.steps.some(s => s.vfx === 'explosion')).toBe(true);
    expect(res.fight.lasersThisFight).toBeGreaterThanOrEqual(1);
    expect(res.fight.ricochetsThisFight).toBeGreaterThanOrEqual(1);
    expect(res.fight.blastsThisFight).toBeGreaterThanOrEqual(1);
  });

  it('supports Prism Veil 4th-trait Shading Dare and Aegis Ward Overshield mistake absorption', () => {
    const base = createLabRun('fresh', 8080);
    const dareRun = { ...base, weapons: ['prism-veil', 'aegis-ward'] };
    const { run, fight } = startLabFloor(dareRun);

    // 4th trait Shading is active and board has a valid 4-trait SET!
    expect(fight.activeAttributes).toEqual(['shape', 'color', 'number', 'shading']);
    expect(allSets(fight.board, fight.activeAttributes).length).toBeGreaterThan(0);

    // Aegis Ward opens with 2 Overshields that absorb mistakes cleanly!
    expect(fight.shields).toBe(2);
    const afterMistake = applyLabMistake(run, fight);
    expect(afterMistake.shielded).toBe(true);
    expect(afterMistake.fight.shields).toBe(1);
    expect(afterMistake.run.hearts).toBe(run.hearts);

    // Matching a valid 4-trait SET doubles damage and drops +8 Veil bonus coins
    const sets = allSets(afterMistake.fight.board, afterMistake.fight.activeAttributes);
    const res = resolveLabMatch(afterMistake.run, afterMistake.fight, sets[0]);
    expect(res.valid).toBe(true);
    expect(res.totalCoins).toBeGreaterThanOrEqual(10);
    expect(res.steps.some(s => s.sourceRef === 'weapon:aegis-ward')).toBe(true);
  });

  it('runs board-changing weapons (Clarity Lens, Falling Tiles, Neat Freak, Mirror Shard) cleanly', () => {
    const base = createLabRun('board_sculptor', 9001);
    const withClarity = { ...base, weapons: [...base.weapons, 'clarity-lens'] };
    let { run, fight } = startLabFloor(withClarity);

    let sawClarity = false;
    let sawFalling = false;
    for (let m = 0; m < 4 && fight.status === 'playing'; m++) {
      const sets = allSets(fight.board, fight.activeAttributes);
      expect(sets.length).toBeGreaterThan(0);
      const res = resolveLabMatch(run, fight, sets[0]);
      expect(res.valid).toBe(true);
      if (res.steps.some(s => s.sourceRef === 'weapon:clarity-lens')) sawClarity = true;
      if (res.steps.some(s => s.sourceRef === 'weapon:falling-tiles')) sawFalling = true;
      run = res.run;
      fight = res.fight;
    }

    expect(sawClarity).toBe(true);
    expect(sawFalling).toBe(true);
    expect(allSets(fight.board, fight.activeAttributes).length).toBeGreaterThan(0);
  });

  it('hardens newly forged Slot Power, carries Starting Links & Permanent Evolutions across floors', () => {
    const base = createLabRun('links_coins_bombs', 777);
    const { run, fight } = startLabFloor(base);

    const forgedFight = {
      ...fight,
      foeHp: 0,
      status: 'won' as const,
      longestChainSteps: 9,
      slotPower: fight.slotPower.map((v, i) => (i === 0 ? v + 5 : v)),
      connections: [
        { id: 'l1', positionA: 0, positionB: 1, createdAt: 0 },
        { id: 'l2', positionA: 2, positionB: 5, createdAt: 0 },
        { id: 'l3', positionA: 3, positionB: 4, createdAt: 0 },
        { id: 'l4', positionA: 6, positionB: 7, createdAt: 0 },
      ],
    };

    const inShop = advanceAfterLabFloorWin(run, forgedFight);
    expect(inShop.phase).toBe('shop');
    expect(inShop.floor).toBe(2);
    expect(inShop.slotPower[0]).toBe(3);
    expect(inShop.lastVictory?.hardenedSlotPower).toBe(3);
    expect(inShop.lastVictory?.longestChainSteps).toBe(9);
    expect(inShop.attrs.startingLinks).toBe(run.attrs.startingLinks + 1);
    expect(inShop.shop?.offers.length).toBe(4);

    const richShop = { ...inShop, coins: 200 };
    const afterSlot = forgeLabBoardSlot(richShop, 0);
    expect(afterSlot.slotPower[0]).toBe(6);

    const afterLink = forgeLabStartingLink(afterSlot);
    expect(afterLink.attrs.startingLinks).toBe(inShop.attrs.startingLinks + 1);

    const afterEvo = evolveLabWeapon(afterLink, 'link-stone');
    expect(afterEvo.evolvedWeapons).toContain('link-stone');

    const afterBuy = buyLabShopOffer(afterEvo, 0);
    expect(afterBuy.shop?.offers[0].sold).toBe(true);

    const { fight: floor2 } = startLabFloor(afterBuy);
    expect(floor2.slotPower[0]).toBe(6);
    expect(floor2.connections.length).toBe(afterBuy.attrs.startingLinks);
  });

  it('detects cross-attribute synergy loop callouts across the expanded 16-node catalog', () => {
    const run = createLabRun('links_coins_bombs', 555);
    const loopCallout = computeShopSynergyCallout(run, 'relic', 'shrapnel-loom');
    expect(loopCallout).toBeDefined();
    expect(loopCallout).toContain('COMPLETES LOOP');

    const pinball = createLabRun('pinball_lasers', 556);
    const pinballCallout = computeShopSynergyCallout(pinball, 'relic', 'blast-marks');
    expect(pinballCallout).toBeDefined();
    expect(pinballCallout).toContain('COMPLETES LOOP');
  });
});
