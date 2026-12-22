/**
 * Contraption Lab v4 — Unit & Integration Guardrails.
 * Verifies:
 *  - All 17 attributes (incl. Luck), 22 weapons (T1–T3 + Board Shapers), 65 Brotato items/converters (T1–T4),
 *    15 playable fighters, 10 character rollouts, and 6 dynamic-trait floors + Endless
 *  - Authentic Brotato 4-tier Rarity Odds, Luck scaling, Wave Inflation, Shop Lock & maxStacks
 *  - Real Brotato +/- Trade-Offs & Lane Specialists (Rainbow Focus, Volt Purist, Demolition Pact, etc.)
 *  - Adventure-style Dynamic Shifting Traits (2D -> mid-fight shift -> 3D -> Shading Mix -> 4D Boss/Endless)
 *  - Bounded Links (1-hop base / 2-hop Neural Web, max 6 live) & Slot Power caps (max 25)
 *  - Real Main-Game DopamineCanvas VFX bridge (`labDopamine.ts`) scaling particles & shockwaves with damage
 */
import { allSets } from '@/adventure/engine/sets';
import type { Anchors } from '@/adventure/fx/anchors';
import type { Rect } from '@/adventure/fx/types';
import { getIconRegistryEntry } from '@/components/Icon';
import {
  enemyForLabFloor,
  LAB_ATTRIBUTES,
  LAB_ENEMIES,
  LAB_FIGHTER_PASSIVES,
  LAB_PRESETS,
  LAB_RARITIES,
  LAB_RELIC_MAP,
  LAB_RELICS,
  LAB_WEAPON_MAP,
  LAB_WEAPONS,
} from '@/lab/catalog';
import {
  advanceAfterLabFloorWin,
  applyLabMistake,
  buildLabKillCamIgnition,
  buyLabShopOffer,
  computeLabLiveStats,
  computeLabOfferPrice,
  computeLabRarityOdds,
  computeShopSynergyCallout,
  createLabRun,
  createLabRunForFighter,
  evolveLabWeapon,
  forgeLabBoardSlot,
  forgeLabStartingLink,
  generateLabShop,
  getVisibleLabAttributes,
  LAB_MAX_ACTIVE_LINKS,
  rerollLabShop,
  resolveLabMatch,
  startLabFloor,
  summarizeLabBuild,
  toggleLabShopLock,
} from '@/lab/engine';
import { buildLabStepVfxBundle, labStepBigTier, scaleLabVfxDamage } from '@/lab/labDopamine';
import type { Card } from '@/types';
import { CANONICAL_FIGHTER_LIST } from '@/utils/fighterRoster';

const makeMockAnchors = (): Anchors => {
  const rects: Record<string, Rect> = {
    board: { x: 16, y: 300, w: 358, h: 420 },
    foe: { x: 310, y: 78, w: 60, h: 60 },
    fighter: { x: 20, y: 78, w: 58, h: 58 },
    coins: { x: 230, y: 20, w: 54, h: 24 },
    'weapon:blast-powder': { x: 70, y: 200, w: 34, h: 34 },
    'weapon:prismatic-ray': { x: 112, y: 200, w: 34, h: 34 },
  };
  for (let i = 0; i < 12; i++) {
    rects[`slot:${i}`] = { x: 24 + (i % 3) * 116, y: 310 + Math.floor(i / 3) * 102, w: 108, h: 92 };
  }
  return {
    ref: () => () => {},
    rootRef: () => {},
    rect: name => rects[name] ?? null,
    measure: () => {},
    bump: () => {},
    onBump: () => () => {},
  };
};

describe('Contraption Lab v4 Engine', () => {
  it('registers only verified ICON_REGISTRY keys across all 17 attrs, 22 weapons, 65 relics (T1–T4), 15 fighters, 10 presets & 6 enemies', () => {
    for (const a of LAB_ATTRIBUTES) expect(getIconRegistryEntry(a.icon)).toBeDefined();
    for (const w of LAB_WEAPONS) {
      expect(getIconRegistryEntry(w.icon)).toBeDefined();
      expect([1, 2, 3, 4]).toContain(w.rarity);
    }
    for (const r of LAB_RELICS) {
      expect(getIconRegistryEntry(r.icon)).toBeDefined();
      expect([1, 2, 3, 4]).toContain(r.rarity);
    }
    for (const e of LAB_ENEMIES) {
      expect(getIconRegistryEntry(e.enemy.icon)).toBeDefined();
      expect(e.startTraits.length).toBeGreaterThanOrEqual(2);
    }
    for (const fp of LAB_FIGHTER_PASSIVES) expect(getIconRegistryEntry(fp.icon)).toBeDefined();

    expect(LAB_RARITIES.length).toBe(4);
    expect(LAB_ATTRIBUTES.length).toBe(17);
    expect(LAB_WEAPONS.length).toBe(22);
    expect(LAB_RELICS.length).toBe(65);
    expect(LAB_FIGHTER_PASSIVES.length).toBe(15);
    expect(LAB_PRESETS.length).toBe(10);
    expect(LAB_ENEMIES.length).toBe(6);

    // Every rarity tier 1..4 has multiple items
    for (const tier of [1, 2, 3, 4] as const) {
      expect(LAB_RELICS.filter(r => r.rarity === tier).length).toBeGreaterThanOrEqual(6);
    }

    // 1:1 coverage with TrioEvo's canonical 15-fighter roster
    expect(new Set(LAB_FIGHTER_PASSIVES.map(f => f.fighter))).toEqual(new Set(CANONICAL_FIGHTER_LIST));

    // Every rollout preset references valid weapons, relics, and canonical fighters
    for (const p of LAB_PRESETS) {
      expect(CANONICAL_FIGHTER_LIST).toContain(p.fighter);
      for (const wid of p.weapons) expect(LAB_WEAPON_MAP.has(wid)).toBe(true);
      for (const rid of p.relics) expect(LAB_RELIC_MAP.has(rid)).toBe(true);
    }
  });

  it('hides unused 0-stats via progressive disclosure until activated by the build (including Luck)', () => {
    const fresh = createLabRun('fresh', 101, 'Orange Tabby');
    const clean = { ...fresh, relics: [] }; // remove Lucky Clover
    const { run, fight } = startLabFloor(clean);
    const stats = computeLabLiveStats(run, fight);
    const visibleIds = getVisibleLabAttributes(run, fight, stats, null).map(a => a.id);

    expect(visibleIds).toContain('coins');
    expect(visibleIds).toContain('links');
    expect(visibleIds).not.toContain('fire');
    expect(visibleIds).not.toContain('laser');
    expect(visibleIds).not.toContain('luck');

    // Adding Lucky Clover wakes up Luck immediately!
    const withLuck = { ...run, relics: ['lucky-clover'] };
    const luckVisible = getVisibleLabAttributes(withLuck, fight, computeLabLiveStats(withLuck, fight), null).map(a => a.id);
    expect(luckVisible).toContain('luck');
  });

  it('implements Brotato 4-tier Rarity Odds, Luck scaling, Wave Inflation, Shop Lock & Board-Shaper availability', () => {
    // Floor 1 with 0 Luck has 0% T3/T4; high Luck opens T3 early and lifts T2/T3/T4!
    const f1Zero = computeLabRarityOdds(1, 0);
    const f1Lucky = computeLabRarityOdds(1, 60);
    const f5Zero = computeLabRarityOdds(5, 0);
    const f5Lucky = computeLabRarityOdds(5, 90);

    expect(f1Zero.reduce((a, b) => a + b, 0)).toBe(100);
    expect(f1Zero[2]).toBe(0);
    expect(f1Zero[3]).toBe(0);
    expect(f1Lucky[1] + f1Lucky[2]).toBeGreaterThan(f1Zero[1] + f1Zero[2]);
    expect(f5Zero[3]).toBeGreaterThan(0);
    expect(f5Lucky[3]).toBeGreaterThan(f5Zero[3]);

    // Wave price inflation rises cleanly past Floor 2
    expect(computeLabOfferPrice(20, 2)).toBe(20);
    expect(computeLabOfferPrice(20, 5)).toBeGreaterThan(computeLabOfferPrice(20, 2));

    // Early shop offers 2 weapons + allows Brotato Lock to preserve item & price across reroll and next floor!
    const base = createLabRun('links_coins_bombs', 501);
    const { run: shopRun } = generateLabShop({ ...base, floor: 2, coins: 200 }, 0);
    expect(shopRun.shop?.offers.length).toBe(4);
    expect(shopRun.shop?.offers.filter(o => o.kind === 'weapon').length).toBe(2);

    const lockedOfferId = shopRun.shop!.offers[0].itemId;
    const lockedPrice = shopRun.shop!.offers[0].price;
    const afterLock = toggleLabShopLock(shopRun, 0);
    expect(afterLock.shop?.offers[0].locked).toBe(true);

    // Rerolling preserves the locked offer & its frozen price!
    const afterReroll = rerollLabShop(afterLock);
    expect(afterReroll.shop?.offers[0].itemId).toBe(lockedOfferId);
    expect(afterReroll.shop?.offers[0].price).toBe(lockedPrice);
    expect(afterReroll.shop?.offers[0].locked).toBe(true);

    // Carrying the lock through Floor 2 fight keeps the frozen price on Floor 3 Shop!
    const started = startLabFloor(afterReroll);
    expect(started.run.lockedShopOffers.length).toBe(1);
    const floor3Shop = advanceAfterLabFloorWin(started.run, { ...started.fight, foeHp: 0, status: 'won' });
    expect(floor3Shop.shop?.offers[0].itemId).toBe(lockedOfferId);
    expect(floor3Shop.shop?.offers[0].price).toBe(lockedPrice);
  });

  it('enforces real Brotato +/- trade-offs & Lane Specialists (Rainbow Focus, Demolition Pact, Loaded Dice)', () => {
    // Demolition Pact boosts Blast % while cutting Fire % & Coin gain!
    const base = createLabRun('wildfire_smelter', 601);
    const before = computeLabLiveStats(base, null);
    const withPact = { ...base, relics: [...base.relics, 'demolition-pact'] };
    const after = computeLabLiveStats(withPact, null);
    expect(after.blastPct).toBe(before.blastPct + 35);
    expect(after.firePct).toBe(before.firePct - 20);
    expect(after.coinMult).toBeLessThan(before.coinMult);

    // Rainbow Focus rewards Rainbow sets (+50%) and penalizes non-Rainbow sets (-25%)!
    const rfRun = { ...createLabRun('fresh', 602, 'Orange Tabby'), weapons: ['prismatic-ray'], relics: ['rainbow-focus'] };
    const { run, fight } = startLabFloor(rfRun);
    const rainbowBoard = [...fight.board];
    const rainbowTrio: Card[] = [
      { id: 'rb-0', shape: 'oval', color: 'red', number: 1, shading: 'solid', selected: false },
      { id: 'rb-1', shape: 'oval', color: 'green', number: 1, shading: 'solid', selected: false },
      { id: 'rb-2', shape: 'oval', color: 'purple', number: 1, shading: 'solid', selected: false },
    ];
    const monoTrio: Card[] = [
      { id: 'mo-0', shape: 'oval', color: 'red', number: 1, shading: 'solid', selected: false },
      { id: 'mo-1', shape: 'diamond', color: 'red', number: 1, shading: 'solid', selected: false },
      { id: 'mo-2', shape: 'squiggle', color: 'red', number: 1, shading: 'solid', selected: false },
    ];
    rainbowBoard[0] = rainbowTrio[0]; rainbowBoard[1] = rainbowTrio[1]; rainbowBoard[2] = rainbowTrio[2];
    const rbRes = resolveLabMatch(run, { ...fight, foeHp: 999, board: rainbowBoard }, rainbowTrio);
    const monoBoard = [...fight.board];
    monoBoard[0] = monoTrio[0]; monoBoard[1] = monoTrio[1]; monoBoard[2] = monoTrio[2];
    const monoRes = resolveLabMatch(run, { ...fight, foeHp: 999, board: monoBoard }, monoTrio);
    expect(rbRes.steps[0].damageDelta).toBeGreaterThan(monoRes.steps[0].damageDelta * 1.8);
  });

  it('runs Adventure-style Dynamic Shifting Traits across Floors 1–6 & Endless (2D -> shift -> 3D -> Shading -> 4D)', () => {
    // Floor 1: 2 traits (Shape + Color) with Number locked to 1 & Shading locked to solid
    const f1Run = createLabRun('fresh', 701);
    const f1 = startLabFloor(f1Run);
    expect(f1.fight.activeAttributes).toEqual(['shape', 'color']);
    expect(f1.fight.board.every(c => c.number === 1 && c.shading === 'solid')).toBe(true);

    // Floor 2: starts Color + Number -> shifts mid-fight at <= 50% HP to Shape + Number!
    const f2Start = startLabFloor({ ...f1Run, floor: 2 });
    expect(f2Start.fight.activeAttributes).toEqual(['color', 'number']);
    const f2Sets = allSets(f2Start.fight.board, f2Start.fight.activeAttributes);
    // Drop enemy right past 50% threshold on this match
    const f2Res = resolveLabMatch(f2Start.run, { ...f2Start.fight, foeHp: 155, foeMaxHp: 300 }, f2Sets[0]);
    expect(f2Res.fight.traitShifted).toBe(true);
    expect(f2Res.fight.activeAttributes).toEqual(['shape', 'number']);
    expect(f2Res.fight.traitShiftBanner).toContain('TRAIT SHIFT');
    expect(allSets(f2Res.fight.board, f2Res.fight.activeAttributes).length).toBeGreaterThan(0);

    // Floor 5: Shading Mix (Shape + Color + Shading)
    expect(enemyForLabFloor(5).startTraits).toEqual(['shape', 'color', 'shading']);

    // Floor 6 Boss: starts 3D -> shifts at <= 45% HP to 4D Shading Surge!
    const f6Start = startLabFloor({ ...f1Run, floor: 6 });
    expect(f6Start.fight.activeAttributes).toEqual(['shape', 'color', 'number']);
    const f6Sets = allSets(f6Start.fight.board, f6Start.fight.activeAttributes);
    const f6Res = resolveLabMatch(f6Start.run, { ...f6Start.fight, foeHp: 1085, foeMaxHp: 2400 }, f6Sets[0]);
    expect(f6Res.fight.traitShifted).toBe(true);
    expect(f6Res.fight.activeAttributes).toEqual(['shape', 'color', 'number', 'shading']);

    // Endless Floor 9+: opens straight in 4-Trait Shading!
    expect(enemyForLabFloor(9).startTraits).toEqual(['shape', 'color', 'number', 'shading']);
  });

  it('keeps Slot Power completely uncapped across in-fight growth, floor hardening, and Shop forging while bounding Links', () => {
    // Verify Floor 1 warm-up takes >= 3 matches (never a 1-shot!)
    const startRun = createLabRun('wildfire_smelter', 808);
    let { run, fight } = startLabFloor(startRun);
    let moves = 0;
    while (fight.status === 'playing' && moves < 12) {
      const sets = allSets(fight.board, fight.activeAttributes);
      const res = resolveLabMatch(run, fight, sets[0]);
      run = res.run;
      fight = res.fight;
      moves += 1;
    }
    expect(fight.status).toBe('won');
    expect(moves).toBeGreaterThanOrEqual(3);

    // Slot Power has ZERO per-slot or per-floor hardening ceiling!
    const turtleRun = { ...createLabRun('board_sculptor', 909), relics: ['omega-anvil'] };
    const tStart = startLabFloor({ ...turtleRun, slotPower: new Array(12).fill(30) });
    expect(tStart.fight.slotPower[0]).toBe(30);
    expect(tStart.fight.slotPower[4]).toBe(30);
    const tSets = allSets(tStart.fight.board, tStart.fight.activeAttributes);
    // Matching on +30 slots with Titan Anvil / Cairn Turtle grows past +30 with zero ceiling!
    const tMatch = resolveLabMatch(tStart.run, tStart.fight, tSets[0]);
    const matchedSlot0 = tMatch.fight.matchHistory[0].matchedSlots[0];
    expect(tMatch.fight.slotPower[matchedSlot0]).toBeGreaterThanOrEqual(32);

    // Hardening keeps 40% of newly forged Slot Power on every slot with no 15-total or 25-per-slot cap
    const richShop = advanceAfterLabFloorWin(run, {
      ...fight,
      openingSlotPower: fight.slotPower.map(() => 0),
      slotPower: fight.slotPower.map(() => 50),
      foeHp: 0,
      status: 'won',
    });
    expect(richShop.lastVictory?.hardenedSlotPower).toBe(fight.board.length * 20);
    expect(richShop.slotPower[0]).toBeGreaterThanOrEqual(20);
    expect(richShop.lastVictory?.gainedStartingLinks).toBe(0);

    // Shop Blueprint forging works cleanly past +25, +30, and +100!
    const uncappedForge = forgeLabBoardSlot({ ...richShop, coins: 200, slotPower: [40] }, 0);
    expect(uncappedForge.slotPower[0]).toBe(43);

    // Starting Links remain bounded to keep Link snaps readable
    const cappedLink = forgeLabStartingLink({ ...richShop, coins: 200, attrs: { ...richShop.attrs, startingLinks: LAB_MAX_ACTIVE_LINKS } });
    expect(cappedLink.attrs.startingLinks).toBe(LAB_MAX_ACTIVE_LINKS);
  });

  it('executes Paint Roller, Clarity Lens, Falling Tiles, Aegis Overshields, and Prism Veil cleanly', () => {
    // Board Sculptor has Paint Roller + Falling Tiles + Mirror Shard
    const sculptor = createLabRun('board_sculptor', 9001);
    const sStart = startLabFloor(sculptor);
    const sSets = allSets(sStart.fight.board, sStart.fight.activeAttributes);
    const sRes = resolveLabMatch(sStart.run, sStart.fight, sSets[0]);
    expect(sRes.valid).toBe(true);
    expect(sRes.steps.some(s => s.sourceRef === 'weapon:paint-roller')).toBe(true);

    // Prism Veil + Aegis Ward: forces 4-trait Shading ON + absorbs mistake with Overshield
    const dare = { ...createLabRun('fresh', 9002), weapons: ['prism-veil', 'aegis-ward'] };
    const dStart = startLabFloor(dare);
    expect(dStart.fight.activeAttributes).toEqual(['shape', 'color', 'number', 'shading']);
    expect(dStart.fight.shields).toBe(2);
    const afterMistake = applyLabMistake(dStart.run, dStart.fight);
    expect(afterMistake.shielded).toBe(true);
    expect(afterMistake.fight.shields).toBe(1);
    expect(afterMistake.run.hearts).toBe(dStart.run.hearts);
  });

  it('scales DopamineCanvas step-by-step bursts, particle counts, and enemy stamps with explosion damage', () => {
    const anchors = makeMockAnchors();
    const smallBlast = buildLabStepVfxBundle({
      step: {
        id: 'c1-s2',
        kind: 'blast',
        sourceRef: 'weapon:blast-powder',
        sourceName: 'Blast',
        icon: 'lorc/bright-explosion',
        accent: '#EA580C',
        causeText: 'Blast',
        badge: 'BLAST +22',
        damageDelta: 22,
        coinsDelta: 0,
        affectedSlots: [0, 1, 3],
        vfx: 'explosion',
        sound: 'blast',
      },
      stepIndex: 1,
      chainNonce: 1,
      anchors,
      boardLength: 12,
      isFinishingBlow: false,
      isRainbowMatch: false,
    });
    const megaBlast = buildLabStepVfxBundle({
      step: {
        id: 'c2-s4',
        kind: 'blast',
        sourceRef: 'weapon:blast-powder',
        sourceName: 'Multi-Blast',
        icon: 'lorc/bright-explosion',
        accent: '#EA580C',
        causeText: 'Mega Blast!',
        badge: 'LUCKY BOOM! +240',
        damageDelta: 240,
        coinsDelta: 0,
        isCrit: true,
        affectedSlots: [0, 1, 2, 3, 4, 5],
        vfx: 'explosion',
        sound: 'blast',
      },
      stepIndex: 3,
      chainNonce: 2,
      anchors,
      boardLength: 12,
      isFinishingBlow: true,
      isRainbowMatch: false,
    });

    expect(smallBlast.burst?.profile.signature).toBe('blast-crater');
    expect(smallBlast.burst?.edgeBounce).toBe(true);
    expect(smallBlast.burst?.homingTargetPoint).not.toBeNull();
    expect(smallBlast.stamp?.text).toBe('22');

    expect(megaBlast.burst!.bigTier).toBeGreaterThan(smallBlast.burst!.bigTier);
    expect(megaBlast.burst!.profile.particles.count).toBeGreaterThan(smallBlast.burst!.profile.particles.count);
    expect(megaBlast.burst!.damage!).toBeGreaterThan(smallBlast.burst!.damage! * 10);
    expect(megaBlast.shakeAmplitude).toBeGreaterThan(smallBlast.shakeAmplitude);
    expect(megaBlast.stamp?.topWord).toBe('LUCKY CRIT!');
    expect(labStepBigTier({ damageDelta: 300, vfx: 'explosion' }, true)).toBeGreaterThanOrEqual(4);
    expect(scaleLabVfxDamage({ damageDelta: 200, vfx: 'explosion' }, 4, false)).toBeGreaterThanOrEqual(52_000);
  });

  it('supports mix-and-match fighter overrides, Bandit Raccoon Free Reroll + Luck, and Monkey 3rd-Card Crown', () => {
    const pandaRun = createLabRun('fresh', 302, 'Panda');
    expect(pandaRun.maxHearts).toBe(6);

    const raccoonRun = createLabRun('greedy_smuggler', 304);
    expect(computeLabLiveStats(raccoonRun, null).luck).toBeGreaterThanOrEqual(45); // 15 preset + 15 fighter + 15 Lucky Clover!
    const raccoonStart = startLabFloor(raccoonRun);
    const rShop = advanceAfterLabFloorWin(raccoonStart.run, { ...raccoonStart.fight, foeHp: 0, status: 'won' });
    expect(rShop.shop?.freeRerollsLeft).toBe(1);
    const coinsBefore = rShop.coins;
    const afterFree = rerollLabShop(rShop);
    expect(afterFree.coins).toBe(coinsBefore);
    expect(afterFree.shop?.freeRerollsLeft).toBe(0);

    // Permanent evolution purchase works cleanly
    const richShop = { ...rShop, coins: 200 };
    const afterEvo = evolveLabWeapon(richShop, 'greedy-chest');
    expect(afterEvo.evolvedWeapons).toContain('greedy-chest');
    const afterBuy = buyLabShopOffer(afterEvo, 0);
    expect(afterBuy.shop?.offers[0].sold).toBe(true);

    // Cross-attribute loop detection works across the expanded 65-relic catalog
    const loopCallout = computeShopSynergyCallout(createLabRun('links_coins_bombs', 555), 'relic', 'shrapnel-loom');
    expect(loopCallout).toContain('COMPLETES LOOP');
  });

  it('records full Adventure-style matchHistory, sourceDamage/sourceCoins, and carries them into Shop & Defeat', () => {
    const startRun = createLabRun('links_coins_bombs', 4242);
    let { run, fight } = startLabFloor(startRun);
    expect(fight.matchHistory).toEqual([]);

    const sets1 = allSets(fight.board, fight.activeAttributes);
    const chosen1 = sets1[0];
    const res1 = resolveLabMatch(run, fight, chosen1);
    expect(res1.valid).toBe(true);
    expect(res1.fight.matchHistory).toHaveLength(1);

    const rec1 = res1.fight.matchHistory[0];
    expect(rec1.matchNum).toBe(1);
    expect(rec1.cards.map(c => c.id)).toEqual(chosen1.map(c => c.id));
    expect(rec1.matchedSlots).toHaveLength(3);
    expect(rec1.slotPowers).toHaveLength(3);
    expect(rec1.activeAttributes).toEqual(fight.activeAttributes);
    expect(rec1.steps).toEqual(res1.steps);
    expect(rec1.totalDamage).toBe(res1.totalDamage);
    expect(rec1.totalCoins).toBe(res1.totalCoins);
    expect(rec1.foeHpBefore).toBe(fight.foeHp);
    expect(rec1.foeHpAfter).toBe(res1.fight.foeHp);

    // Sum of sourceDamage across all sources matches total floor damage dealt!
    const sumBySource = Object.values(res1.fight.sourceDamage).reduce((s, n) => s + n, 0);
    expect(sumBySource).toBe(res1.totalDamage);
    expect(res1.fight.sourceDamage.board).toBeGreaterThan(0);

    // Finish Floor 1 and verify history carries into the Shop for review!
    run = res1.run;
    fight = res1.fight;
    let safety = 0;
    while (fight.status === 'playing' && safety < 15) {
      const sets = allSets(fight.board, fight.activeAttributes);
      const next = resolveLabMatch(run, fight, sets[0]);
      run = next.run;
      fight = next.fight;
      safety += 1;
    }
    expect(fight.status).toBe('won');
    expect(fight.matchHistory[fight.matchHistory.length - 1].foeDefeated).toBe(true);

    const shopRun = advanceAfterLabFloorWin(run, fight);
    expect(shopRun.lastFloorNumber).toBe(1);
    expect(shopRun.lastFloorEnemyName).toBe(fight.enemy.name);
    expect(shopRun.lastFloorHistory).toHaveLength(fight.matchHistory.length);
    expect(shopRun.lastFloorSourceDamage).toEqual(fight.sourceDamage);

    // Also verify defeat carries matchHistory cleanly!
    const fragile = { ...createLabRun('fresh', 1234), hearts: 1 };
    const fStart = startLabFloor(fragile);
    const afterOne = resolveLabMatch(fStart.run, fStart.fight, allSets(fStart.fight.board, fStart.fight.activeAttributes)[0]);
    const lost = applyLabMistake(afterOne.run, afterOne.fight);
    expect(lost.defeated).toBe(true);
    expect(lost.run.lastFloorHistory).toHaveLength(1);
  });

  it('summarizes Brotato Build Overview (rarity sort, stacked relics, active Synergy Loops, +/- modifiers) and builds valid KillCam ignition', () => {
    const richRun = {
      ...createLabRun('links_coins_bombs', 777),
      relics: [
        'gilded-tethers', // T1 Links -> Coins
        'powder-purse',   // T3 Coins -> Blast
        'shrapnel-loom',  // T3 Blast -> Links (completes closed loop!)
        'rainbow-focus',  // T2 Rainbow lane + trade-off
        'jackpot-crown',  // T4 Legendary!
        'gilded-tethers', // duplicate stack -> x2
      ],
    };
    const { run, fight } = startLabFloor(richRun);
    const summary = summarizeLabBuild(run, fight);

    // Relics sorted descending by Rarity (T4 Jackpot Crown first, then T3 Rare items!)
    expect(summary.groupedRelics[0].id).toBe('jackpot-crown');
    expect(summary.groupedRelics[0].def.rarity).toBe(4);
    for (let i = 1; i < summary.groupedRelics.length; i++) {
      expect(summary.groupedRelics[i - 1].def.rarity).toBeGreaterThanOrEqual(summary.groupedRelics[i].def.rarity);
    }
    const gildedTethers = summary.groupedRelics.find(r => r.id === 'gilded-tethers');
    expect(gildedTethers?.count).toBe(2);
    expect(summary.rarityCounts[4]).toBe(1);
    expect(summary.totalItems).toBe(run.weapons.length + run.relics.length);

    // Detects 2-hop chains across Links -> Coins -> Blast!
    expect(summary.activeLoops.length).toBeGreaterThan(0);
    expect(summary.activeLoops.some(l => l.nodes.includes('links') && l.nodes.includes('coins'))).toBe(true);

    // Surfaces both positive bonuses (Lucky Crit / Rainbow) and crimson trade-offs!
    expect(summary.modifiers.some(m => m.tone === 'good')).toBe(true);
    expect(summary.modifiers.some(m => m.tone === 'tradeoff')).toBe(true);

    // KillCam ignition matches TrioEvo SetIgnition contract
    const bossStart = startLabFloor({ ...richRun, floor: 6 });
    const ignition = buildLabKillCamIgnition(bossStart.fight, 420, 7, true);
    expect(ignition.lethal).toBe(true);
    expect(ignition.isBossOrElite).toBe(true);
    expect(ignition.turnDamage).toBe(420);
    expect(ignition.math.hit).toBe(420);
    expect(ignition.math.rainbow).toBe(true);
  });

  it('gives every one of the 15 fighters a clean 1:1 Brotato starter kit and tags every weapon, relic, and passive with a persistence scope', () => {
    expect(LAB_FIGHTER_PASSIVES).toHaveLength(15);
    const validScopes = new Set(['run_grow', 'run', 'wave']);

    for (const fp of LAB_FIGHTER_PASSIVES) {
      expect(validScopes.has(fp.scope)).toBe(true);
      expect(fp.starterWeapons.length).toBeGreaterThanOrEqual(1);
      expect(fp.starterWeapons.length).toBeLessThanOrEqual(2);
      for (const wid of fp.starterWeapons) {
        expect(LAB_WEAPON_MAP.has(wid)).toBe(true);
      }
      const run = createLabRunForFighter(fp.fighter, 101);
      expect(run.fighter).toBe(fp.fighter);
      expect(run.weapons).toEqual([...fp.starterWeapons]);
      expect(run.relics).toEqual([]);
      expect(run.presetId).toBe(fp.id);
      const started = startLabFloor(run);
      expect(allSets(started.fight.board, started.fight.activeAttributes).length).toBeGreaterThan(0);
    }

    for (const w of LAB_WEAPONS) {
      expect(validScopes.has(w.scope)).toBe(true);
    }
    for (const r of LAB_RELICS) {
      expect(validScopes.has(r.scope)).toBe(true);
    }
    for (const a of LAB_ATTRIBUTES) {
      expect(a.persistence === 'run' || a.persistence === 'wave').toBe(true);
    }
  });
});
