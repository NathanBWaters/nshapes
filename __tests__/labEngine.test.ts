/**
 * Contraption Lab — Unit & Integration Guardrails.
 * Verifies:
 *  - Nathan's dream Brotato loop (`Links -> Coins -> Damage + >100% Double Blast -> Shrapnel Loom`)
 *  - Board-changing weapons (`Clarity Lens`, `Mirror Shard`, `Neat Freak`, `Falling Tiles`, `Piñata`, `Paint Roller`)
 *  - Full cross-floor RunCarryoverState (hardened Slot Power, Starting Links, Coins, Permanent Evolutions)
 *  - Flattened human-scale numbers (zero {evo} spikes!) & guaranteed valid SET after every turn
 */
import { allSets } from '@/adventure/engine/sets';
import { getIconRegistryEntry } from '@/components/Icon';
import { LAB_ATTRIBUTES, LAB_ENEMIES, LAB_PRESETS, LAB_RELICS, LAB_WEAPONS } from '@/lab/catalog';
import {
  advanceAfterLabFloorWin,
  buyLabShopOffer,
  computeLabLiveStats,
  computeShopSynergyCallout,
  createLabRun,
  evolveLabWeapon,
  forgeLabBoardSlot,
  forgeLabStartingLink,
  resolveLabMatch,
  startLabFloor,
} from '@/lab/engine';

describe('Contraption Lab Prototype Engine', () => {
  it('registers only verified ICON_REGISTRY keys across all attributes, weapons, relics, and enemies', () => {
    for (const a of LAB_ATTRIBUTES) expect(getIconRegistryEntry(a.icon)).toBeDefined();
    for (const w of LAB_WEAPONS) expect(getIconRegistryEntry(w.icon)).toBeDefined();
    for (const r of LAB_RELICS) expect(getIconRegistryEntry(r.icon)).toBeDefined();
    for (const e of LAB_ENEMIES) expect(getIconRegistryEntry(e.enemy.icon)).toBeDefined();
    expect(LAB_WEAPONS.length).toBe(12);
    expect(LAB_RELICS.length).toBe(24);
    expect(LAB_PRESETS.length).toBe(3);
  });

  it('executes the Links -> Coins -> Damage + Blast % causal loop cleanly with readable steps', () => {
    const baseRun = createLabRun('links_coins_bombs', 1337);
    // Boost coins earned so Powder Purse pushes Blast % past 100% (Double Blast overflow!)
    const richRun = {
      ...baseRun,
      coins: 60,
      attrs: { ...baseRun.attrs, startingLinks: 4, totalCoinsEarned: 110 },
      relics: [...baseRun.relics, 'shrapnel-loom', 'blast-anvil'],
    };
    const { run, fight } = startLabFloor(richRun);
    expect(fight.connections.length).toBe(4);

    const liveBefore = computeLabLiveStats(run, fight);
    // Blast Powder (35%) + Powder Purse (110/10 * 10 = 110%) = 145% (Double Blast overflow!)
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

    // Damage stays in flattened human-scale range (no 10,000+ omega cliff!)
    expect(res.totalDamage).toBeGreaterThan(50);
    expect(res.totalDamage).toBeLessThan(600);
    // Board always has >= 1 valid SET after resolution
    expect(allSets(res.fight.board, res.fight.activeAttributes).length).toBeGreaterThan(0);
    // Coins increased via Gilded Tethers
    expect(res.run.coins).toBeGreaterThan(richRun.coins);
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

    // Simulate forging +5 new Slot Power on slot 0 and finishing with 4 active Links
    const forgedFight = {
      ...fight,
      foeHp: 0,
      status: 'won' as const,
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
    // 60% of +5 = +3 hardened permanently onto Run Board slot 0!
    expect(inShop.slotPower[0]).toBe(3);
    expect(inShop.lastVictory?.hardenedSlotPower).toBe(3);
    // 4+ live links grants +1 permanent Starting Link!
    expect(inShop.attrs.startingLinks).toBe(run.attrs.startingLinks + 1);
    expect(inShop.shop?.offers.length).toBe(4);

    // Forge Blueprint Slot & Starting Link & Permanent Weapon Evolution in Shop
    const richShop = { ...inShop, coins: 200 };
    const afterSlot = forgeLabBoardSlot(richShop, 0);
    expect(afterSlot.slotPower[0]).toBe(6);

    const afterLink = forgeLabStartingLink(afterSlot);
    expect(afterLink.attrs.startingLinks).toBe(inShop.attrs.startingLinks + 1);

    const afterEvo = evolveLabWeapon(afterLink, 'link-stone');
    expect(afterEvo.evolvedWeapons).toContain('link-stone');

    const afterBuy = buyLabShopOffer(afterEvo, 0);
    expect(afterBuy.shop?.offers[0].sold).toBe(true);

    // Start Floor 2 and verify all carryover appears on Turn 1!
    const { fight: floor2 } = startLabFloor(afterBuy);
    expect(floor2.slotPower[0]).toBe(6);
    expect(floor2.connections.length).toBe(afterBuy.attrs.startingLinks);
  });

  it('detects cross-attribute synergy loop callouts in the Brotato Shop', () => {
    const run = createLabRun('links_coins_bombs', 555);
    const loopCallout = computeShopSynergyCallout(run, 'relic', 'shrapnel-loom');
    expect(loopCallout).toBeDefined();
    expect(loopCallout).toContain('COMPLETES LOOP');
  });
});
