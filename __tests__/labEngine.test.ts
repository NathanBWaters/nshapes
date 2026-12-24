/**
 * Summit Peak — Unit & Integration Guardrails.
 * Verifies:
 *  - All 19 attributes (incl. Luck, Crit % & Vitality), 28 weapons (T1–T3 + Board Shapers),
 *    89 arena-roguelike converter relics (T1–T4), 15 playable fighters, 10 character rollouts,
 *    and 6 dynamic-trait floors + Endless
 *  - 4-tier Rarity Odds, Luck scaling, Wave Inflation, Shop Lock & maxStacks
 *  - Real +/- Trade-Offs & Lane Specialists (Rainbow Focus, Volt Purist, Demolition Pact, etc.)
 *  - 2× Critical Hits, >100% 3× Super Crits, Executioner's Crown, Crossbow Sight, Glass Lance & Sniper Lens
 *  - Vitality, Healing, Full-Heart Overheal Payoffs & Phoenix Feather Second Wind
 *  - Co-Op Pure Engine Helpers (Party HP Scaling, Authoritative Boss HP Trait Shift, Caged KO & Gifts)
 *  - BattleDamageStory Single-Floor & Multi-Floor Conservation + Monotonic Cumulative Curves
 *  - Adventure-style Dynamic Shifting Traits (2-trait -> mid-fight shift -> 3-trait -> Shading Mix -> 4-trait Boss/Endless)
 *  - Bounded Links (1-hop base / 2-hop Neural Web, max 6 live) & uncapped Slot Power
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
  buildLabClimbDamageStory,
  buildLabCoopDamageBreakdown,
  buildLabFloorDamageStory,
  describeLabDamageSource,
} from '@/lab/damageStory';
import {
  advanceAfterLabFloorWin,
  applyCoopLabBossHp,
  applyCoopLabGift,
  applyLabMistake,
  buildLabKillCamIgnition,
  buyLabShopOffer,
  centerSlotForBoard,
  claimLabTreasureChoice,
  classifyLabMatch,
  computeLabHiddenChestChancePct,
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
  getUnderstudyTargets,
  getVisibleLabAttributes,
  healLabRun,
  LAB_MAX_ACTIVE_LINKS,
  LAB_MAX_RETRIES,
  labWeaponCount,
  reorderLabWeapon,
  rerollLabShop,
  resolveLabMatch,
  retryLabFloor,
  SHADING_ENABLING_RELIC_IDS,
  skipLabTreasureChest,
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

describe('Summit Peak Engine', () => {
  it('registers only verified ICON_REGISTRY keys across all 19 attrs, 28 weapons, 89 relics (T1–T4), 15 fighters, 10 presets & 6 enemies', () => {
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
    expect(LAB_ATTRIBUTES.length).toBe(20);
    expect(LAB_WEAPONS.length).toBe(38);
    expect(LAB_RELICS.length).toBe(153);
    expect(LAB_FIGHTER_PASSIVES.length).toBe(15);
    expect(LAB_PRESETS.length).toBe(10);
    expect(LAB_ENEMIES.length).toBe(6);

    // Every rarity tier 1..4 has multiple items
    for (const tier of [1, 2, 3, 4] as const) {
      expect(LAB_RELICS.filter(r => r.rarity === tier).length).toBeGreaterThanOrEqual(8);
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

  it('hides unused 0-stats via progressive disclosure until activated by the build (including Luck, Crit & Vitality)', () => {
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
    expect(visibleIds).not.toContain('crit');
    expect(visibleIds).not.toContain('vitality');

    // Adding Lucky Clover wakes up Luck; adding Sharp Whetstone wakes up Crit; adding Medic Pouch wakes up Vitality!
    const withLuck = { ...run, relics: ['lucky-clover', 'sharp-whetstone', 'medic-pouch'] };
    const unlockedVisible = getVisibleLabAttributes(withLuck, fight, computeLabLiveStats(withLuck, fight), null).map(a => a.id);
    expect(unlockedVisible).toContain('luck');
    expect(unlockedVisible).toContain('crit');
    expect(unlockedVisible).toContain('vitality');
  });

  it('implements 4-tier Rarity Odds, Luck scaling, Wave Inflation, Shop Lock & Board-Shaper availability', () => {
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

    // Early shop offers 2 weapons + allows Shop Lock to preserve item & price across reroll and next floor!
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

  it('enforces arena-roguelike +/- trade-offs & Lane Specialists (Rainbow Focus, Demolition Pact, Loaded Dice)', () => {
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

  it('runs Adventure-style Dynamic Shifting Traits across Floors 1–6 & Endless (2-trait -> shift -> 3-trait -> Shading -> 4-trait)', () => {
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

    // Floor 6 Boss: starts 3-trait -> shifts at <= 45% HP to 4-Trait Shading Surge!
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

  it('scales DopamineCanvas step-by-step bursts, particle counts, and enemy stamps with explosion & crit damage', () => {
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
        badge: 'CRIT BOOM! +240',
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
    const superCritBundle = buildLabStepVfxBundle({
      step: {
        id: 'c3-s1',
        kind: 'crit',
        sourceRef: 'board',
        sourceName: 'Super Crit Set!',
        icon: 'lorc/bowie-knife',
        accent: '#9333EA',
        causeText: 'SUPER CRIT ×3!',
        badge: '×3 120 DMG',
        damageDelta: 120,
        coinsDelta: 0,
        isCrit: true,
        isSuperCrit: true,
        affectedSlots: [0, 1, 2],
        vfx: 'starburst',
        sound: 'rainbow',
      },
      stepIndex: 0,
      chainNonce: 3,
      anchors,
      boardLength: 12,
      isFinishingBlow: false,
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
    expect(megaBlast.stamp?.topWord).toBe('CRIT ×2!');
    expect(superCritBundle.stamp?.topWord).toBe('SUPER CRIT ×3!');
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

    // Cross-attribute loop detection works across the expanded 89-relic catalog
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

  it('summarizes Summit Peak Build Overview (rarity sort, stacked relics, active Synergy Loops, +/- modifiers) and builds valid KillCam ignition', () => {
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

    // Surfaces both positive bonuses (Crit / Rainbow) and crimson trade-offs!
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

  it('gives every one of the 15 fighters a clean 1:1 Summit Peak starter kit and tags every weapon, relic, and passive with a persistence scope', () => {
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

  it('executes 2× Crits, >100% 3× Super Crits, Executioner Crown (2.5×/3.5×), Crossbow Sight, Glass Lance & Sniper Lens', () => {
    const trio: Card[] = [
      { id: 'crit-0', shape: 'oval', color: 'red', number: 1, shading: 'solid', selected: false },
      { id: 'crit-1', shape: 'diamond', color: 'red', number: 1, shading: 'solid', selected: false },
      { id: 'crit-2', shape: 'squiggle', color: 'red', number: 1, shading: 'solid', selected: false },
    ];

    // 1. Baseline 0% Crit vs 100% Crit (exact 2×) vs 200% Crit (exact 3× Super Crit)
    const baseRun = {
      ...createLabRun('fresh', 1337, 'Corgi'),
      weapons: [],
      relics: [],
      attrs: { ...createLabRun('fresh', 1337, 'Corgi').attrs, startingLinks: 0, bonusCritPct: 0 },
    };
    const start0 = startLabFloor(baseRun);
    const board = [...start0.fight.board];
    board[0] = trio[0];
    board[1] = trio[1];
    board[2] = trio[2];

    const res0 = resolveLabMatch(start0.run, { ...start0.fight, board, foeHp: 999, foeMaxHp: 999 }, trio);
    expect(res0.steps[0].isCrit).toBe(false);
    expect(res0.steps[0].isSuperCrit).toBe(false);
    const baseDmg = res0.steps[0].damageDelta;

    const run100 = { ...start0.run, attrs: { ...start0.run.attrs, bonusCritPct: 100 } };
    const res100 = resolveLabMatch(run100, { ...start0.fight, board, foeHp: 999, foeMaxHp: 999 }, trio);
    expect(res100.steps[0].isCrit).toBe(true);
    expect(res100.steps[0].isSuperCrit).toBe(false);
    expect(res100.steps[0].damageDelta).toBe(Math.round(baseDmg * 2));
    expect(res100.fight.critsThisFight).toBe(1);

    // critPct > 100 rolls 3× Super Crit (at 150%, some seeds roll 3×; at 200%, guaranteed 3×!)
    let rolledSuperAt150 = false;
    for (let s = 1; s <= 30; s++) {
      const r150 = { ...start0.run, rngState: s * 97, attrs: { ...start0.run.attrs, bonusCritPct: 150 } };
      const out = resolveLabMatch(r150, { ...start0.fight, board, foeHp: 999, foeMaxHp: 999 }, trio);
      expect(out.steps[0].isCrit).toBe(true);
      if (out.steps[0].isSuperCrit) {
        rolledSuperAt150 = true;
        expect(out.steps[0].damageDelta).toBe(Math.round(baseDmg * 3));
      }
    }
    expect(rolledSuperAt150).toBe(true);

    const run200 = { ...start0.run, attrs: { ...start0.run.attrs, bonusCritPct: 200 } };
    const res200 = resolveLabMatch(run200, { ...start0.fight, board, foeHp: 999, foeMaxHp: 999 }, trio);
    expect(res200.steps[0].isCrit).toBe(true);
    expect(res200.steps[0].isSuperCrit).toBe(true);
    expect(res200.steps[0].damageDelta).toBe(Math.round(baseDmg * 3));
    expect(res200.fight.superCritsThisFight).toBe(1);

    // 2. Executioner's Crown lifts Crits to 2.5× and Super Crits to 3.5×!
    const crownRun100 = {
      ...start0.run,
      relics: ['executioners-crown'],
      attrs: { ...start0.run.attrs, bonusCritPct: 60 }, // 40% + 60% = 100% Crit
    };
    expect(computeLabLiveStats(crownRun100, start0.fight).critMult).toBe(2.5);
    const crownRes25 = resolveLabMatch(crownRun100, { ...start0.fight, board, foeHp: 999, foeMaxHp: 999 }, trio);
    expect(crownRes25.steps[0].isCrit).toBe(true);
    expect(crownRes25.steps[0].isSuperCrit).toBe(false);
    expect(crownRes25.steps[0].damageDelta).toBe(Math.round(baseDmg * 2.5));

    const crownRun200 = {
      ...start0.run,
      relics: ['executioners-crown'],
      attrs: { ...start0.run.attrs, bonusCritPct: 160 }, // 40% + 160% = 200% Super Crit
    };
    const crownRes35 = resolveLabMatch(crownRun200, { ...start0.fight, board, foeHp: 999, foeMaxHp: 999 }, trio);
    expect(crownRes35.steps[0].isSuperCrit).toBe(true);
    expect(crownRes35.steps[0].damageDelta).toBe(Math.round(baseDmg * 3.5));

    // 3. Crossbow Sight guarantees Crit on Marked cards across all seeds!
    const xbowRun = { ...start0.run, weapons: ['crossbow-sight'], relics: [] };
    const markedBoard = [...board];
    markedBoard[0] = { ...trio[0], marked: true, magnet: true };
    const markedTrio = [markedBoard[0], markedBoard[1], markedBoard[2]];
    for (let s = 1; s <= 15; s++) {
      const xr = resolveLabMatch({ ...xbowRun, rngState: s * 31 }, { ...start0.fight, board: markedBoard, foeHp: 999, foeMaxHp: 999 }, markedTrio);
      expect(xr.steps[0].isCrit).toBe(true);
    }

    // 4. Glass Lance fires a free Laser on Crit + Sniper Lens stamps +2 Slot Power on Crit!
    const lanceLensRun = {
      ...start0.run,
      weapons: ['glass-lance', 'sniper-lens'],
      relics: ['executioners-crown'], // 30 + 30 + 40 = 100% Crit!
    };
    const llFight = { ...start0.fight, board, slotPower: new Array(12).fill(0), foeHp: 999, foeMaxHp: 999 };
    const llRes = resolveLabMatch(lanceLensRun, llFight, trio);
    expect(llRes.steps[0].isCrit).toBe(true);
    expect(llRes.steps.some(s => s.sourceRef === 'weapon:glass-lance')).toBe(true);
    expect(llRes.steps.some(s => s.kind === 'laser')).toBe(true);
    expect(llRes.fight.lasersThisFight).toBeGreaterThanOrEqual(1);
    expect(llRes.steps.some(s => s.sourceRef === 'weapon:sniper-lens')).toBe(true);
    expect(llRes.fight.slotPower[0]).toBeGreaterThanOrEqual(2);
  });

  it('executes Medic Pouch, Heart Siphon, Overheal Cannon, Vitality Forge & Phoenix Feather (tuned healing)', () => {
    const base = createLabRun('fresh', 2026, 'Corgi');

    // 1. Medic Pouch: heals on 6th match when injured, Overheals (+6 Coins) at full Hearts + triggers Vitality Forge & Overheal Cannon!
    const medicRun = {
      ...base,
      weapons: [],
      relics: ['medic-pouch', 'vitality-forge', 'overheal-cannon'],
      hearts: 6,
      maxHearts: 8,
    };
    const bStart = startLabFloor(medicRun);
    const injuredFight = { ...bStart.fight, matches: 5, foeHp: 999, foeMaxHp: 999 };
    const center = centerSlotForBoard(injuredFight.board.length);
    const bHealRes = resolveLabMatch(bStart.run, injuredFight, allSets(injuredFight.board, injuredFight.activeAttributes)[0]);
    expect(bHealRes.run.hearts).toBe(7);
    expect(bHealRes.fight.healsThisFight).toBe(1);
    expect(bHealRes.fight.slotPower[center]).toBeGreaterThanOrEqual(3); // Vitality Forge stamped center spot!
    expect(bHealRes.steps.some(s => s.sourceRef === 'relic:vitality-forge')).toBe(true);

    // At full Hearts, 6th match triggers Overheal -> Medic Pouch +6¢ + Overheal Cannon (+18 burst + Free Blast) + Vitality Forge!
    const fullRun = { ...bStart.run, hearts: 8, maxHearts: 8 };
    const fullFight = { ...bStart.fight, matches: 5, shields: 0, foeHp: 999, foeMaxHp: 999 };
    const bOverRes = resolveLabMatch(fullRun, fullFight, allSets(fullFight.board, fullFight.activeAttributes)[0]);
    expect(bOverRes.fight.overhealsThisFight).toBeGreaterThanOrEqual(1);
    expect(bOverRes.steps.some(s => s.sourceRef === 'relic:overheal-cannon' && s.damageDelta === 18)).toBe(true);
    expect(bOverRes.fight.blastsThisFight).toBeGreaterThanOrEqual(1);
    expect(bOverRes.fight.slotPower[center]).toBeGreaterThanOrEqual(3);

    // 2. Heart Siphon: every 3rd Crit (tuned from 2nd) heals +1 ♥ when injured, or deals +28 Overheal burst at full ♥!
    const siphonRun = {
      ...base,
      weapons: ['heart-siphon'],
      relics: [],
      hearts: 8,
      maxHearts: 8,
      attrs: { ...base.attrs, bonusCritPct: 100 },
    };
    const sStart = startLabFloor(siphonRun);
    const sRes = resolveLabMatch(
      sStart.run,
      { ...sStart.fight, critTriggerCarry: 2, foeHp: 999, foeMaxHp: 999 },
      allSets(sStart.fight.board, sStart.fight.activeAttributes)[0]
    );
    expect(sRes.fight.overhealsThisFight).toBeGreaterThanOrEqual(1);
    expect(sRes.steps.some(s => s.sourceRef === 'weapon:heart-siphon' && s.damageDelta === 28)).toBe(true);

    // 3. Medic Pouch boosts Shop Heal from +2 to +3 Hearts!
    const medicShopBase = generateLabShop({ ...base, relics: ['medic-pouch'], hearts: 4, maxHearts: 8, coins: 100 }, 0).run;
    const afterShopHeal = healLabRun(medicShopBase);
    expect(afterShopHeal.hearts).toBe(7); // +2 base + 1 Medic Pouch = +3!
    expect(afterShopHeal.shop?.healed).toBe(true);

    // 4. Phoenix Feather Second Wind rescues once per wave with +1 Heart (tuned from +2)!
    const phxRun = { ...base, weapons: [], relics: ['phoenix-feather'], hearts: 1, maxHearts: 8 };
    const pStart = startLabFloor(phxRun);
    const rescue = applyLabMistake(pStart.run, { ...pStart.fight, shields: 0 });
    expect(rescue.phoenixSaved).toBe(true);
    expect(rescue.defeated).toBe(false);
    expect(rescue.run.hearts).toBe(1);
    expect(rescue.fight.phoenixUsedThisFight).toBe(true);
    expect(rescue.fight.foeHp).toBe(Math.max(0, pStart.fight.foeHp - 35));
    expect(rescue.fight.damageDealt).toBe(35);

    // Second lethal mistake in the same wave cannot trigger Phoenix Feather again -> defeat!
    const lethal2 = applyLabMistake({ ...rescue.run, hearts: 1 }, rescue.fight);
    expect(lethal2.phoenixSaved).toBeUndefined();
    expect(lethal2.defeated).toBe(true);
    expect(lethal2.fight.status).toBe('lost');
  });

  it('supports Co-Op pure engine helpers (party HP scaling, authoritative boss HP Trait Shift, caged KO & gifts)', () => {
    const base = createLabRun('fresh', 5150, 'Corgi');

    // 1. startLabFloor({ coopPartySize: 3 }) scales foe HP 3×
    const f2Solo = startLabFloor({ ...base, floor: 2 });
    const f2Coop = startLabFloor({ ...base, floor: 2 }, { coopPartySize: 3 });
    expect(f2Coop.fight.foeMaxHp).toBe(f2Solo.fight.foeMaxHp * 3);
    expect(f2Coop.fight.foeHp).toBe(f2Coop.fight.foeMaxHp);

    // 2. applyCoopLabBossHp triggers mid-fight Trait Shift cleanly at <= 50% HP and guarantees a valid Set
    const noChange = applyCoopLabBossHp(f2Coop.run, f2Coop.fight, f2Coop.fight.foeHp, f2Coop.fight.foeMaxHp);
    expect(noChange.traitShifted).toBe(false);

    const shifted = applyCoopLabBossHp(f2Coop.run, f2Coop.fight, Math.floor(f2Coop.fight.foeMaxHp * 0.45));
    expect(shifted.traitShifted).toBe(true);
    expect(shifted.fight.traitShifted).toBe(true);
    expect(shifted.fight.activeAttributes).toEqual(['shape', 'number']);
    expect(shifted.fight.traitShiftBanner).toContain('TRAIT SHIFT');
    expect(allSets(shifted.fight.board, shifted.fight.activeAttributes).length).toBeGreaterThan(0);

    // 3. applyLabMistake({ isCoop: true }) cages player at 0 ♥ instead of instant defeat
    const oneHpRun = { ...shifted.run, hearts: 1, relics: [] };
    const cagedRes = applyLabMistake(oneHpRun, { ...shifted.fight, shields: 0 }, { isCoop: true });
    expect(cagedRes.caged).toBe(true);
    expect(cagedRes.fight.caged).toBe(true);
    expect(cagedRes.defeated).toBe(false);
    expect(cagedRes.run.hearts).toBe(0);
    expect(cagedRes.fight.status).toBe('playing');

    // Mistake while already caged is a clean no-op
    const whileCaged = applyLabMistake(cagedRes.run, cagedRes.fight, { isCoop: true });
    expect(whileCaged.fight).toBe(cagedRes.fight);

    // 4. applyCoopLabGift applies heal (and full-HP shield overheal), wild_card, and cleanse
    const injuredGift = applyCoopLabGift({ ...shifted.run, hearts: 5, maxHearts: 8 }, shifted.fight, 'heal');
    expect(injuredGift.run.hearts).toBe(6);
    expect(injuredGift.fight.healsThisFight).toBe(shifted.fight.healsThisFight + 1);

    const fullHealGift = applyCoopLabGift({ ...shifted.run, hearts: 8, maxHearts: 8 }, { ...shifted.fight, shields: 1 }, 'heal');
    expect(fullHealGift.run.hearts).toBe(8);
    expect(fullHealGift.fight.shields).toBe(2);
    expect(fullHealGift.fight.overhealsThisFight).toBe(shifted.fight.overhealsThisFight + 1);

    const wildGift = applyCoopLabGift({ ...shifted.run, hints: 2 }, shifted.fight, 'wild_card');
    expect(wildGift.run.hints).toBe(3);
    expect(wildGift.fight.board.filter(c => c.holo).length).toBeGreaterThan(shifted.fight.board.filter(c => c.holo).length);

    const cleanseGift = applyCoopLabGift(
      shifted.run,
      { ...shifted.fight, shields: 1, timeLeftMs: 20_000, timerTotalMs: 80_000 },
      'cleanse'
    );
    expect(cleanseGift.fight.shields).toBe(2);
    expect(cleanseGift.fight.timeLeftMs).toBe(26_000);
  });

  it('builds exact, damage-conserving, monotonic floor and multi-floor Climb Damage Stories', () => {
    const emptyRun = createLabRun('links_coins_bombs', 8888);
    const emptyStory = buildLabFloorDamageStory(emptyRun, [], 1, 'Scout Bloop');
    expect(emptyStory.totalDamage).toBe(0);
    expect(emptyStory.sources).toEqual([]);
    expect(emptyStory.points).toEqual([]);

    // Play through Floor 1 and Floor 2 to build a real multi-floor climb
    let { run, fight } = startLabFloor(emptyRun);
    let safety = 0;
    while (fight.status === 'playing' && safety < 20) {
      const res = resolveLabMatch(run, { ...fight, elapsedMs: fight.elapsedMs + 3000 }, allSets(fight.board, fight.activeAttributes)[0]);
      run = res.run;
      fight = res.fight;
      safety += 1;
    }
    expect(fight.status).toBe('won');

    // Single-floor story conservation & monotonicity
    const floor1Story = buildLabFloorDamageStory(run, fight.matchHistory, fight.floor, fight.enemy.name);
    expect(floor1Story.totalDamage).toBe(fight.damageDealt);
    expect(floor1Story.sources.reduce((s, x) => s + x.totalDamage, 0)).toBe(fight.damageDealt);
    expect(floor1Story.points.length).toBe(fight.matchHistory.length + 1);
    expect(floor1Story.points[0].totalCumulative).toBe(0);
    expect(floor1Story.points[floor1Story.points.length - 1].totalCumulative).toBe(fight.damageDealt);
    for (let i = 1; i < floor1Story.points.length; i++) {
      expect(floor1Story.points[i].totalCumulative).toBeGreaterThanOrEqual(floor1Story.points[i - 1].totalCumulative);
      expect(floor1Story.points[i].tMs).toBeGreaterThan(floor1Story.points[i - 1].tMs);
    }
    for (let i = 1; i < floor1Story.sources.length; i++) {
      expect(floor1Story.sources[i - 1].totalDamage).toBeGreaterThanOrEqual(floor1Story.sources[i].totalDamage);
    }
    for (const src of floor1Story.sources) {
      expect(src.cumulative.length).toBe(floor1Story.points.length);
      expect(src.cumulative[src.cumulative.length - 1]).toBe(src.totalDamage);
      for (let i = 1; i < src.cumulative.length; i++) {
        expect(src.cumulative[i]).toBeGreaterThanOrEqual(src.cumulative[i - 1]);
      }
    }

    // Co-Op serialization preserves totalDamage and source structure
    const coopBreakdown = buildLabCoopDamageBreakdown(run, fight);
    expect(coopBreakdown.totalDamage).toBe(Math.round(floor1Story.totalDamage));
    expect(coopBreakdown.sources.length).toBe(floor1Story.sources.length);

    // Advance into Floor 2 and clear Floor 2 for a full multi-floor Climb Damage Story
    const f1Damage = fight.damageDealt;
    const shopAfterF1 = advanceAfterLabFloorWin(run, fight);
    const f2Start = startLabFloor(shopAfterF1);
    let run2 = f2Start.run;
    let fight2 = f2Start.fight;
    safety = 0;
    while (fight2.status === 'playing' && safety < 30) {
      const res = resolveLabMatch(run2, { ...fight2, elapsedMs: fight2.elapsedMs + 3000 }, allSets(fight2.board, fight2.activeAttributes)[0]);
      run2 = res.run;
      fight2 = res.fight;
      safety += 1;
    }
    expect(fight2.status).toBe('won');
    const shopAfterF2 = advanceAfterLabFloorWin(run2, fight2);

    const climbStory = buildLabClimbDamageStory(shopAfterF2, null);
    expect(climbStory.xAxisMode).toBe('floors');
    expect(climbStory.totalDamage).toBe(f1Damage + fight2.damageDealt);
    expect(climbStory.sources.reduce((s, x) => s + x.totalDamage, 0)).toBe(f1Damage + fight2.damageDealt);
    expect(climbStory.points.length).toBe(3); // Start + F1 + F2
    expect(climbStory.points[0].totalCumulative).toBe(0);
    expect(climbStory.points[1].totalCumulative).toBe(f1Damage);
    expect(climbStory.points[2].totalCumulative).toBe(f1Damage + fight2.damageDealt);
    for (const src of climbStory.sources) {
      expect(src.cumulative.length).toBe(3);
      expect(src.cumulative[2]).toBe(src.totalDamage);
      expect(src.cumulative[1]).toBeGreaterThanOrEqual(src.cumulative[0]);
      expect(src.cumulative[2]).toBeGreaterThanOrEqual(src.cumulative[1]);
    }

    // Source description helper resolves weapons, relics, and fighter passives cleanly
    expect(describeLabDamageSource('lab_weapon:blast-powder', shopAfterF2)?.title).toBe('Blast Powder');
    expect(describeLabDamageSource('lab_relic:gilded-tethers', shopAfterF2)?.title).toBe('Gilded Tethers');
    expect(describeLabDamageSource('lab_fighter:tabby_scrappy', shopAfterF2)?.title).toContain('Orange Tabby');
  });

  it('supports up to 2 Floor Retries on defeat, restoring pre-floor state & full Hearts cleanly', () => {
    const fresh = createLabRunForFighter('Axolotl', 7777);
    expect(fresh.retriesLeft).toBe(LAB_MAX_RETRIES);
    const started = startLabFloor(fresh);
    const coinsAtFloorStart = started.run.coins;
    const damageHistAtFloorStart = started.run.floorDamageHistory?.length ?? 0;

    // Make 1 match then lose all Hearts
    let curRun = started.run;
    let curFight = started.fight;
    const m1 = resolveLabMatch(curRun, curFight, allSets(curFight.board, curFight.activeAttributes)[0]);
    curRun = m1.run;
    curFight = m1.fight;
    while (curRun.phase !== 'defeat') {
      const miss = applyLabMistake(curRun, curFight);
      curRun = miss.run;
      curFight = miss.fight;
    }
    expect(curRun.phase).toBe('defeat');
    expect(curRun.hearts).toBe(0);
    expect(curRun.retriesLeft).toBe(2);

    // Retry #1 restores pre-floor coins, full maxHearts, trims failed floor damage history, and decrements retriesLeft
    const retry1 = retryLabFloor(curRun);
    expect(retry1).not.toBeNull();
    expect(retry1!.run.phase).toBe('fight');
    expect(retry1!.run.floor).toBe(1);
    expect(retry1!.run.retriesLeft).toBe(1);
    expect(retry1!.run.hearts).toBe(retry1!.run.maxHearts);
    expect(retry1!.run.coins).toBe(coinsAtFloorStart);
    expect(retry1!.run.floorDamageHistory?.length ?? 0).toBe(damageHistAtFloorStart);
    expect(allSets(retry1!.fight.board, retry1!.fight.activeAttributes).length).toBeGreaterThan(0);

    // Retry #2 works and brings retriesLeft to 0
    const retry2 = retryLabFloor({ ...retry1!.run, phase: 'defeat', hearts: 0 });
    expect(retry2).not.toBeNull();
    expect(retry2!.run.retriesLeft).toBe(0);
    expect(retry2!.run.hearts).toBe(retry2!.run.maxHearts);

    // Retry #3 is blocked cleanly once 2 retries are exhausted
    expect(retryLabFloor({ ...retry2!.run, phase: 'defeat', hearts: 0 })).toBeNull();
  });

  it('delivers 3–4 early Shop buys after Floor 1 and populates CoinBankAnimation before/after totals', () => {
    let totalBuys = 0;
    for (const fp of LAB_FIGHTER_PASSIVES) {
      let { run, fight } = startLabFloor(createLabRunForFighter(fp.fighter, 4242));
      let guard = 0;
      while (fight.status === 'playing' && guard < 30) {
        const res = resolveLabMatch(run, fight, allSets(fight.board, fight.activeAttributes)[0]);
        run = res.run;
        fight = res.fight;
        guard += 1;
      }
      expect(fight.status).toBe('won');
      const coinsBefore = run.coins;
      let shopRun = advanceAfterLabFloorWin(run, fight);
      expect(shopRun.lastVictory?.coinsBeforeReward).toBe(coinsBefore);
      expect(shopRun.lastVictory?.coinsAfterReward).toBe(shopRun.coins);
      expect(shopRun.coins).toBe(coinsBefore + (shopRun.lastVictory?.coinReward ?? 0));

      let buys = 0;
      for (let pass = 0; pass < 3; pass++) {
        const sorted = shopRun.shop!.offers.map((o, i) => ({ o, i })).sort((a, b) => a.o.price - b.o.price);
        for (const { o, i } of sorted) {
          if (!o.sold && shopRun.coins >= o.price) {
            const prevBuys = shopRun.stats.shopBuys;
            shopRun = buyLabShopOffer(shopRun, i);
            if (shopRun.stats.shopBuys > prevBuys) buys += 1;
          }
        }
        if (shopRun.shop!.freeRerollsLeft > 0 || (shopRun.coins >= shopRun.shop!.rerollCost + 14 && shopRun.shop!.offers.every(o => o.sold))) {
          shopRun = rerollLabShop(shopRun);
        } else {
          break;
        }
      }
      totalBuys += buys;
    }
    const avgBuys = totalBuys / LAB_FIGHTER_PASSIVES.length;
    expect(avgBuys).toBeGreaterThanOrEqual(3);
  });

  it('spawns Hidden Treasure Chests (~33% at 0 Luck, scaling monotonically with Luck up to 85%) and awards 1 of 3 free items mid-fight', () => {
    expect(computeLabHiddenChestChancePct(0)).toBe(33);
    expect(computeLabHiddenChestChancePct(25)).toBeGreaterThan(33);
    expect(computeLabHiddenChestChancePct(50)).toBeGreaterThan(computeLabHiddenChestChancePct(25));
    expect(computeLabHiddenChestChancePct(200)).toBe(85);

    // Empirical spawn rate across 300 seeds at 0 Luck vs 60 Luck
    let spawnsZeroLuck = 0;
    let spawnsHighLuck = 0;
    for (let s = 1; s <= 300; s++) {
      const zeroRun = createLabRunForFighter('Orange Tabby', s * 37);
      const zStart = startLabFloor(zeroRun);
      if (zStart.fight.hiddenChestSlot !== null && zStart.fight.hiddenChestSlot !== undefined) {
        spawnsZeroLuck += 1;
      }
      const luckyRun = { ...zeroRun, attrs: { ...zeroRun.attrs, luck: 60 } };
      const lStart = startLabFloor(luckyRun);
      if (lStart.fight.hiddenChestSlot !== null && lStart.fight.hiddenChestSlot !== undefined) {
        spawnsHighLuck += 1;
      }
    }
    // Default ~33% (around 1 in 3 fights) and high Luck substantially higher
    expect(spawnsZeroLuck).toBeGreaterThanOrEqual(70);
    expect(spawnsZeroLuck).toBeLessThanOrEqual(130);
    expect(spawnsHighLuck).toBeGreaterThan(spawnsZeroLuck + 65);

    // Deterministic mid-fight chest reveal on matching the glowing card slot
    const run0 = createLabRunForFighter('Orange Tabby', 4242);
    const s0 = startLabFloor(run0, { forceHiddenChestSlot: 0 });
    const sets = allSets(s0.fight.board, s0.fight.activeAttributes);
    expect(sets.length).toBeGreaterThan(0);
    const targetSet = sets[0];
    const chestSlot = s0.fight.board.findIndex(c => c.id === targetSet[0].id);
    const forced = startLabFloor(run0, { forceHiddenChestSlot: chestSlot });
    expect(forced.fight.hiddenChestSlot).toBe(chestSlot);

    const matchSet = allSets(forced.fight.board, forced.fight.activeAttributes).find(trio =>
      trio.some(c => c.id === forced.fight.board[chestSlot].id)
    )!;
    expect(matchSet).toBeDefined();

    const mRes = resolveLabMatch(forced.run, forced.fight, matchSet);
    expect(mRes.valid).toBe(true);
    expect(mRes.fight.hiddenChestSlot).toBeNull();
    expect(mRes.fight.hiddenChestFound).toBe(true);
    expect(mRes.run.pendingTreasure).toBeTruthy();
    expect(mRes.run.pendingTreasure!.choices).toHaveLength(3);
    expect(mRes.steps.some(st => st.badge === 'TREASURE!' && st.affectedSlots.includes(chestSlot))).toBe(true);

    // Claiming choice 0 equips the free item immediately mid-fight (0 coins spent!) & clears pendingTreasure
    const coinsBefore = mRes.run.coins;
    const gearBefore = mRes.run.weapons.length + mRes.run.relics.length;
    const claimed = claimLabTreasureChoice(mRes.run, mRes.fight, 0);
    expect(claimed.claimed).toBeTruthy();
    expect(claimed.run.pendingTreasure).toBeNull();
    expect(claimed.run.coins).toBe(coinsBefore);
    expect(claimed.run.weapons.length + claimed.run.relics.length).toBe(gearBefore + 1);
    expect(claimed.run.stats.chestsOpened).toBe(1);
    expect(claimed.fight).toBeTruthy();

    // Double-claiming after clear is safely a no-op
    const doubleClaim = claimLabTreasureChoice(claimed.run, claimed.fight, 0);
    expect(doubleClaim.claimed).toBeNull();

    // Skipping awards bonus Coins instead & increments chestsOpened
    const skipped = skipLabTreasureChest(mRes.run);
    expect(skipped.pendingTreasure).toBeNull();
    expect(skipped.coins).toBe(coinsBefore + mRes.run.pendingTreasure!.skipCoins);
    expect(skipped.stats.chestsOpened).toBe(1);

    // Retrying a floor after grabbing a mid-fight chest restores pre-floor gear (prevents retry-farming exploits)
    const afterRetry = retryLabFloor({ ...claimed.run, phase: 'defeat', hearts: 0 });
    expect(afterRetry).not.toBeNull();
    expect(afterRetry!.run.weapons.length + afterRetry!.run.relics.length).toBe(gearBefore);
  });

  it('implements Understudy left-copy, evolved Twin Stage, reorderLabWeapon, and Slot-1 safe no-op', () => {
    const base = createLabRunForFighter('Orange Tabby', 7001);

    // Slot 0 (base): copies nothing (safe no-op, never copies itself!)
    const slot0 = { ...base, weapons: ['understudy', 'blast-powder', 'flint-spark'], evolvedWeapons: [] };
    expect(getUnderstudyTargets(slot0)).toEqual([]);
    expect(labWeaponCount(slot0, 'blast-powder')).toBe(1);
    expect(labWeaponCount(slot0, 'understudy')).toBe(1);
    expect(computeLabLiveStats(slot0, null).blastPct).toBe(30);

    // Reorder Understudy to Slot 1 -> copies Blast Powder (2× Blast % = 60%)!
    const slot1 = reorderLabWeapon(slot0, 0, 1);
    expect(slot1.weapons).toEqual(['blast-powder', 'understudy', 'flint-spark']);
    expect(getUnderstudyTargets(slot1)).toEqual(['blast-powder']);
    expect(labWeaponCount(slot1, 'blast-powder')).toBe(2);
    expect(labWeaponCount(slot1, 'flint-spark')).toBe(1);
    expect(computeLabLiveStats(slot1, null).blastPct).toBe(60);
    expect(computeLabLiveStats(slot1, null).firePct).toBe(30);

    // Evolve Understudy (Twin Stage) in Slot 1 -> copies BOTH Blast Powder AND Flint Spark!
    const twinStage = { ...slot1, evolvedWeapons: ['understudy'] };
    expect(getUnderstudyTargets(twinStage)).toEqual(['blast-powder', 'flint-spark']);
    expect(labWeaponCount(twinStage, 'blast-powder')).toBe(2);
    expect(labWeaponCount(twinStage, 'flint-spark')).toBe(2);
    expect(computeLabLiveStats(twinStage, null).blastPct).toBe(60);
    expect(computeLabLiveStats(twinStage, null).firePct).toBe(60);

    // Out-of-bounds reorder is a clean no-op
    expect(reorderLabWeapon(slot1, -1, 1)).toBe(slot1);
    expect(reorderLabWeapon(slot1, 0, 99)).toBe(slot1);
  });

  it('enforces classifyLabMatch Exact Subset Trigger Hierarchy (All-Unique, Clone Trio, Wild-Safe & Inactive-Trait Guard)', () => {
    const mk = (id: string, color: Card['color'], shape: Card['shape'], number: Card['number'], shading: Card['shading'], isWild = false): Card => ({
      id, color, shape, number, shading, selected: false, ...(isWild ? { isWild: true } : {}),
    });

    // 1. All-Unique Law: triggers Rainbow + AllDiffShapes + AllDiffNumbers + AllDiffShading simultaneously!
    const allUniqueTrio = [
      mk('u1', 'red', 'oval', 1, 'solid'),
      mk('u2', 'green', 'diamond', 2, 'striped'),
      mk('u3', 'purple', 'squiggle', 3, 'open'),
    ];
    const uTraits = classifyLabMatch(allUniqueTrio, ['shape', 'color', 'number', 'shading']);
    expect(uTraits.isAllUnique).toBe(true);
    expect(uTraits.isRainbow).toBe(true);
    expect(uTraits.isAllDiffShapes).toBe(true);
    expect(uTraits.isAllDiffNumbers).toBe(true);
    expect(uTraits.isAllDiffShading).toBe(true);
    expect(uTraits.isAllSameEverything).toBe(false);

    // Verify independent if-blocks in resolveLabMatch fire BOTH Rainbow Chronicle, Geo Compass, Ascending Ladder, Ink Spectrum & Prism Obelisk on ONE All-Unique Set!
    const baseRun = createLabRunForFighter('Corgi', 7102);
    const patternRun = {
      ...baseRun,
      weapons: [],
      relics: ['rainbow-chronicle', 'geo-compass', 'ascending-ladder', 'ink-spectrum', 'prism-obelisk'],
    };
    const pStart = startLabFloor(patternRun);
    const pBoard = [...pStart.fight.board];
    pBoard[0] = allUniqueTrio[0];
    pBoard[1] = allUniqueTrio[1];
    pBoard[2] = allUniqueTrio[2];
    const pRes = resolveLabMatch(
      pStart.run,
      { ...pStart.fight, activeAttributes: ['shape', 'color', 'number', 'shading'], board: pBoard, foeHp: 9999, foeMaxHp: 9999 },
      allUniqueTrio
    );
    expect(pRes.valid).toBe(true);
    expect(pRes.steps.some(s => s.sourceRef === 'relic:rainbow-chronicle')).toBe(true);
    expect(pRes.steps.some(s => s.sourceRef === 'relic:geo-compass')).toBe(true);
    expect(pRes.steps.some(s => s.sourceRef === 'relic:ascending-ladder')).toBe(true);
    expect(pRes.steps.some(s => s.sourceRef === 'relic:ink-spectrum')).toBe(true);
    expect(pRes.steps.some(s => s.sourceRef === 'relic:prism-obelisk')).toBe(true);

    // 2. Clone Trio (All-Exact-Same) Subset Law: triggers allSame* + exact values + cross-trait pair!
    const cloneTrio = [
      mk('c1', 'red', 'oval', 3, 'solid'),
      mk('c2', 'red', 'oval', 3, 'solid'),
      mk('c3', 'red', 'oval', 3, 'solid'),
    ];
    const cTraits = classifyLabMatch(cloneTrio, ['shape', 'color', 'number', 'shading']);
    expect(cTraits.isAllSameEverything).toBe(true);
    expect(cTraits.isAllUnique).toBe(false);
    expect(cTraits.allOrange).toBe(true);
    expect(cTraits.allCircles).toBe(true);
    expect(cTraits.all3s).toBe(true);
    expect(cTraits.allSolid).toBe(true);
    expect(cTraits.isAllOrangeCircles).toBe(true);

    // 3. Inactive-Trait Guard: when Shading & Number are NOT active, shading/number flags stay strictly false!
    const floor1Traits = classifyLabMatch(cloneTrio, ['shape', 'color']);
    expect(floor1Traits.allOrange).toBe(true);
    expect(floor1Traits.allCircles).toBe(true);
    expect(floor1Traits.all3s).toBe(false);
    expect(floor1Traits.allSolid).toBe(false);
    expect(floor1Traits.isAllSameEverything).toBe(true);

    // 4. Wild-safe mutual exclusivity: 1 wild + 2 identical = Clone Trio; 2 wilds = All-Unique!
    const oneWildSame = [mk('w1', 'red', 'oval', 1, 'solid'), mk('w2', 'red', 'oval', 1, 'solid'), mk('w3', 'purple', 'squiggle', 2, 'open', true)];
    const owTraits = classifyLabMatch(oneWildSame, ['shape', 'color']);
    expect(owTraits.isAllSameEverything).toBe(true);
    expect(owTraits.isAllUnique).toBe(false);

    const twoWilds = [mk('w4', 'red', 'oval', 1, 'solid'), mk('w5', 'green', 'diamond', 2, 'striped', true), mk('w6', 'purple', 'squiggle', 3, 'open', true)];
    const twTraits = classifyLabMatch(twoWilds, ['shape', 'color']);
    expect(twTraits.isAllUnique).toBe(true);
    expect(twTraits.isAllSameEverything).toBe(false);
  });

  it('keeps unique card.ids & valid Sets across Clone Trios, Whole-Board Morphs, and Shading-enabling relics', () => {
    // 1. Shading-enabling relics turn Shading ON cleanly from Floor 1!
    for (const rid of SHADING_ENABLING_RELIC_IDS) {
      const r0 = { ...createLabRunForFighter('Corgi', 7200), relics: [rid] };
      const st = startLabFloor(r0);
      expect(st.fight.activeAttributes).toContain('shading');
      expect(allSets(st.fight.board, st.fight.activeAttributes).length).toBeGreaterThan(0);
    }

    // 2. Clone Mirror + World Brush + Whole-Board Morphs NEVER duplicate card.id and always guarantee >= 1 valid Set!
    const base = createLabRunForFighter('Corgi', 7205);
    const morphRun = {
      ...base,
      weapons: ['clone-mirror', 'world-brush'],
      evolvedWeapons: ['clone-mirror', 'world-brush'],
      relics: ['solar-wash', 'circle-lathe', 'carbon-paper', 'trait-sculptor', 'doppel-sigil', 'singularity-crown'],
    };
    const started = startLabFloor(morphRun);
    let curRun = started.run;
    let curFight = { ...started.fight, foeHp: 9999, foeMaxHp: 9999 };
    for (let m = 0; m < 8; m++) {
      const sets = allSets(curFight.board, curFight.activeAttributes);
      expect(sets.length).toBeGreaterThan(0);
      const res = resolveLabMatch(curRun, curFight, sets[0]);
      expect(res.valid).toBe(true);
      const ids = new Set(res.fight.board.map(c => c.id));
      expect(ids.size).toBe(res.fight.board.length); // Zero duplicate card.ids!
      expect(allSets(res.fight.board, res.fight.activeAttributes).length).toBeGreaterThan(0);
      curRun = res.run;
      curFight = res.fight;
    }
    expect(curFight.sourceTriggers['weapon:clone-mirror']).toBeGreaterThan(0);
  });

  it('executes new Adventure weapons (Bingo, Bowling, Lasso, Twin Seed, Polar, Goose, Snowball, Wild) & economy/curse relics', () => {
    const base = createLabRunForFighter('Orange Tabby', 7300);

    // 1. Snowball grows every clean match (+2 base) and halves on unshielded mistake
    const snowRun = { ...base, weapons: ['snowball'], relics: [] };
    const sStart = startLabFloor(snowRun);
    const sRes1 = resolveLabMatch(sStart.run, { ...sStart.fight, foeHp: 999, foeMaxHp: 999 }, allSets(sStart.fight.board, sStart.fight.activeAttributes)[0]);
    expect(sRes1.run.attrs.snowballDmg).toBe(2);
    const sRes2 = resolveLabMatch(sRes1.run, sRes1.fight, allSets(sRes1.fight.board, sRes1.fight.activeAttributes)[0]);
    expect(sRes2.run.attrs.snowballDmg).toBe(4);
    const afterMistake = applyLabMistake(sRes2.run, { ...sRes2.fight, shields: 0 });
    expect(afterMistake.run.attrs.snowballDmg).toBe(2);

    // 1b. Devil's Bargain grants immediate +12 Base DMG & +10% Crit for the sacrificed Max Heart even at full HP!
    const cleanStats = computeLabLiveStats({ ...base, weapons: [], relics: [] });
    const devilStats = computeLabLiveStats({ ...base, weapons: [], relics: ['devils-bargain'] });
    expect(devilStats.vitalityBonusDmg - cleanStats.vitalityBonusDmg).toBe(12);
    expect(devilStats.critPct - cleanStats.critPct).toBe(10);
    const devilHurtStats = computeLabLiveStats({ ...base, hearts: base.maxHearts - 1, weapons: [], relics: ['devils-bargain'] });
    expect(devilHurtStats.vitalityBonusDmg - cleanStats.vitalityBonusDmg).toBe(24);
    expect(devilHurtStats.critPct - cleanStats.critPct).toBe(20);

    // 2. Bingo Card, Bowling Ball, Card Lasso, Twin Seed, Polar Opposites & Golden Goose run cleanly
    const advRun = {
      ...base,
      weapons: ['bingo-card', 'bowling-ball', 'card-lasso', 'twin-seed', 'polar-opposites', 'golden-goose'],
      relics: [],
    };
    const aStart = startLabFloor(advRun);
    expect(aStart.fight.goldenEggSlot).not.toBeNull();
    let r = aStart.run;
    let f = { ...aStart.fight, foeHp: 9999, foeMaxHp: 9999 };
    for (let i = 0; i < 5; i++) {
      const sets = allSets(f.board, f.activeAttributes);
      const res = resolveLabMatch(r, f, sets[0]);
      expect(res.valid).toBe(true);
      r = res.run;
      f = res.fight;
    }
    expect((f.bingoStampedSlots?.length ?? 0) + (f.bingoCount ?? 0)).toBeGreaterThan(0);

    // 3. Economy & Curse Relics: Piggy Bank, Bargain Coupon, Shop Mirror, Abyssal Hook, Dread Banner, Master's Anvil
    const piggyRun = { ...base, coins: 100, relics: ['piggy-bank'] };
    const pFloor = startLabFloor(piggyRun);
    expect(pFloor.run.coins).toBe(120); // +20% interest!

    const dreadRun = { ...base, relics: ['dread-banner'] };
    const dreadFloor = startLabFloor(dreadRun);
    expect(dreadFloor.fight.foeMaxHp).toBeGreaterThan(startLabFloor(base).fight.foeMaxHp);
    expect(dreadFloor.fight.hiddenChestSlot).not.toBeNull(); // 100% chest!

    const couponShop = generateLabShop({ ...base, floor: 3, coins: 200, relics: ['coupon-clip'] }, 0).run;
    const plainShop = generateLabShop({ ...base, floor: 3, coins: 200, relics: [] }, 0).run;
    expect(couponShop.shop!.rerollCost).toBeLessThan(plainShop.shop!.rerollCost);

    // Abyssal Hook discounts locked offer & boosts Proc DMG + Luck on buy!
    const hookBase = generateLabShop({ ...base, floor: 3, coins: 200, relics: ['cursed-hook'] }, 0).run;
    const prePrice = hookBase.shop!.offers[0].price;
    const hookedLock = toggleLabShopLock(hookBase, 0);
    expect(hookedLock.shop!.offers[0].price).toBeLessThan(prePrice);
    const hookedBought = buyLabShopOffer(hookedLock, 0);
    expect(hookedBought.attrs.bonusChainPct).toBe(8);
    expect(hookedBought.attrs.luck).toBe(hookBase.attrs.luck + 8);

    // Shop Mirror (duplicator-mirror) duplicates the next Shop Relic bought for free!
    const mirrorShopBase = generateLabShop({ ...base, floor: 3, coins: 300, relics: [] }, 0).run;
    const mirrorShop = {
      ...mirrorShopBase,
      shop: {
        ...mirrorShopBase.shop!,
        offers: [
          { id: 'm1', kind: 'relic' as const, itemId: 'duplicator-mirror', rarity: 3 as const, price: 20, sold: false },
          { id: 'm2', kind: 'relic' as const, itemId: 'lucky-clover', rarity: 1 as const, price: 12, sold: false },
        ],
      },
    };
    const boughtMirror = buyLabShopOffer(mirrorShop, 0);
    expect(boughtMirror.attrs.nextRelicDuplicate).toBe(1);
    const boughtDuped = buyLabShopOffer(boughtMirror, 1);
    expect(boughtDuped.attrs.nextRelicDuplicate).toBe(0);
    expect(boughtDuped.relics.filter(id => id === 'lucky-clover')).toHaveLength(2);

    // Master's Anvil auto-evolves 1 random unevolved weapon on entering the Shop!
    const anvilRun = { ...base, weapons: ['link-stone', 'blast-powder'], evolvedWeapons: [], relics: ['master-anvil'] };
    const anvilFight = startLabFloor(anvilRun);
    const anvilShop = advanceAfterLabFloorWin(anvilFight.run, { ...anvilFight.fight, foeHp: 0, status: 'won' });
    expect(anvilShop.evolvedWeapons).toHaveLength(1);

    // Pattern <-> Morph Shop Synergy Callout pairing!
    const synRun = { ...base, relics: ['amber-hearth'] };
    expect(computeShopSynergyCallout(synRun, 'relic', 'solar-wash')).toContain('AMBER HEARTH');
  });
});
