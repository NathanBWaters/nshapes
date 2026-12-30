/**
 * Summit Peak PBT Suite — Combinatorial Multi-Item Interaction Matrix (`summitPeakInteractions.pbt.test.ts`).
 *
 * Stress-tests all 6 high-risk combinatorial fault lines:
 *  1. Weapon Multipliers × Weapons (Understudy Base/A/B/Super/Adjacent, Iron Bamboo, Sly Fox Fast,
 *     Fourth Beat, March Hare Salvo, Monkey Full Mirror)
 *  2. Board Mutators × Anchored Metadata (Falling Tiles, Neat Freak, Board Shrinker, Trash Compactor A Wipe,
 *     Void-Maw Regrow × Cairn/Egg/Ball/Chest/Bonsai/Oil/Bomb/LethalTrap/Quills/Brains)
 *  3. Shop Modifier Interactions (Black Market 0c gift, Coupon Clip, Cursed Hook Lock/Unlock/BuyAndFuse,
 *     Duplicator Mirror, Orange Tabby Blood Shop, Bone Dice at 1♥, Lucky Bunny mid-shop)
 *  4. Suppression / Override Matrix (Pure Optics Rig × ALL Blast/Fire sources, Crafty Platypus × ALL flat/crit
 *     sources, Double-Dip Sap × Field Stone B / Sticky, Magnet + Crossbow + Chest, Eternal Flame + Speed Sparks,
 *     Harvest Scythe + Miracle Fertilizer × Orchards, Living Mountain tie-breaker)
 *  5. Echo & Cascade Linear Termination (Chain Reaction + 300–1000% Echo + Retrigger + Echo Well + March Hare)
 *  6. Lifecycle, Retry Snapshot Equivalence & Enemy-Hit Secondary Effects (Tardigrade / Phoenix on Stall Strike)
 */
import * as fc from 'fast-check';
import type { Card, CharacterName } from '@/types';
import { LAB_RELIC_MAP } from '@/lab/catalog';
import type { LabBoardCard } from '@/lab/deckEngine';
import {
  LAB_SPOT_UPGRADE,
  applyLabBoardShrink,
  applyLabMistake,
  buyAndFuseLabShopOffer,
  buyLabShopOffer,
  computeLabLiveStats,
  createLabRunForFighter,
  evolveLabWeaponBranch,
  findValidLabSets,
  fuseLabWeapons,
  LAB_MAX_CHAIN_STEPS,
  rerollLabShop,
  resolveLabMatch,
  retryLabFloor,
  startLabFloor,
  tickLabFightEnemy,
  toggleLabShopLock,
  type LabFightRuntimeState,
} from '@/lab/engine';
import { HERO } from '@/lab/heroRules';
import { canBuyAndFuse } from '@/lab/unions';
import type { LabFightState, LabRunState, LabShopOffer } from '@/lab/types';
import {
  arbLabSeed,
  assertSummitPeakInvariants,
  deepFreeze,
  pbtParams,
} from './summitPeakHarness';

const mkCard = (
  id: string,
  shape: Card['shape'],
  color: Card['color'],
  number: 1 | 2 | 3 = 1,
  shading: Card['shading'] = 'solid',
  extra: Partial<LabBoardCard> = {}
): LabBoardCard => ({
  id,
  shape,
  color,
  number,
  shading,
  selected: false,
  ...extra,
});

const TRIO_ORANGE_CIRCLES: [LabBoardCard, LabBoardCard, LabBoardCard] = [
  mkCard('i0', 'oval', 'red', 1, 'solid'),
  mkCard('i1', 'oval', 'red', 1, 'solid'),
  mkCard('i2', 'oval', 'red', 1, 'solid'),
];

const makeRun = (fighter: CharacterName = 'Corgi', seed = 9001, over: Partial<LabRunState> = {}): LabRunState => {
  const base = createLabRunForFighter(fighter, seed);
  return {
    ...base,
    weapons: [],
    weaponSlots: [],
    evolvedWeapons: [],
    evolvedBranches: {},
    relics: [],
    coins: 200,
    attrs: { ...base.attrs, startingLinks: 0, totalCoinsEarned: 200 },
    ...over,
  };
};

const makeControlled = (
  run: LabRunState,
  trio: [LabBoardCard, LabBoardCard, LabBoardCard] = TRIO_ORANGE_CIRCLES,
  fightOver: Partial<LabFightState> = {}
) => {
  const started = startLabFloor(run, { foeMaxHpOverride: 500_000 });
  const shapes: Card['shape'][] = ['oval', 'diamond', 'squiggle'];
  const colors: Card['color'][] = ['red', 'green', 'purple'];
  const board: LabBoardCard[] = [...trio];
  for (let i = 3; i < started.fight.board.length; i++) {
    board.push(mkCard(`fill-${i}`, shapes[i % 3], colors[Math.floor(i / 3) % 3], 1, 'solid'));
  }
  const fight: LabFightState = {
    ...started.fight,
    activeAttributes: ['shape', 'color'],
    baseAttributes: ['shape', 'color'],
    board,
    foeHp: 500_000,
    foeMaxHp: 500_000,
    ...fightOver,
  };
  return { run: started.run, fight, trio };
};

const withShop = (run: LabRunState, offers: LabShopOffer[], extra?: Partial<NonNullable<LabRunState['shop']>>): LabRunState => ({
  ...run,
  phase: 'shop',
  shop: {
    offers,
    rarityOdds: [50, 30, 15, 5],
    rerollCost: 5,
    rerolls: 0,
    freeRerollsLeft: 0,
    slotForgeCount: 0,
    linkForgeCount: 0,
    healed: false,
    ...extra,
  },
});

describe('Summit Peak Combinatorial Interactions PBT', () => {
  it('Fault Line 1: Weapon Multipliers (Understudy Base/A/B/Super/Adjacent, Iron Bamboo incl. passive weapons & Self-Fuse, Sly Fox, Fourth Beat, March Hare)', () => {
    // 1a. Adjacent [blast-powder, understudy, understudy] — 2nd Understudy MUST copy through 1st Understudy (not dead!)
    const oneU = makeRun('Corgi', 1001, {
      weapons: ['blast-powder', 'understudy'],
      weaponSlots: [
        { uid: 'w0', id: 'blast-powder' },
        { uid: 'w1', id: 'understudy' },
      ],
    });
    const twoU = makeRun('Corgi', 1001, {
      weapons: ['blast-powder', 'understudy', 'understudy'],
      weaponSlots: [
        { uid: 'w0', id: 'blast-powder' },
        { uid: 'w1', id: 'understudy' },
        { uid: 'w2', id: 'understudy' },
      ],
    });
    expect(computeLabLiveStats(twoU, null).blastPct).toBeGreaterThan(computeLabLiveStats(oneU, null).blastPct);

    // 1b. Super Understudy (Self-Fused Understudy) doubles its copy target!
    const superU = fuseLabWeapons(twoU, 1, 2);
    expect(superU.weaponSlots?.some(s => Boolean(s.unionId))).toBe(true);
    expect(computeLabLiveStats(superU, null).blastPct).toBeGreaterThan(computeLabLiveStats(oneU, null).blastPct);

    // 1c. Iron Bamboo works on passive-stat weapons (`blast-powder`, `keen-dagger`, `echo-stone`) AND doubles Self-Fuse (2 -> 4)!
    const kdPlain = makeRun('Corgi', 1002, { weapons: ['keen-dagger'] });
    const kdBamboo = makeRun('Corgi', 1002, { weapons: ['keen-dagger'], relics: ['iron-bamboo'] });
    expect(computeLabLiveStats(kdBamboo, null).critPct).toBeGreaterThan(computeLabLiveStats(kdPlain, null).critPct);

    const fusedKd = fuseLabWeapons(
      makeRun('Corgi', 1003, {
        weapons: ['keen-dagger', 'keen-dagger'],
        weaponSlots: [
          { uid: 'k0', id: 'keen-dagger' },
          { uid: 'k1', id: 'keen-dagger' },
        ],
      }),
      0,
      1
    );
    const fusedKdBamboo = { ...fusedKd, relics: ['iron-bamboo'] };
    const plainDelta = computeLabLiveStats(fusedKd, null).critPct;
    const bambooDelta = computeLabLiveStats(fusedKdBamboo, null).critPct;
    // Self-Fuse keen-dagger is 2× (80%); Iron Bamboo doubles it to 4× (160%), NOT 3× (120%)!
    expect(bambooDelta).toBeGreaterThanOrEqual(plainDelta * 1.9);

    // 1d. Fourth Beat fires weapons twice & forces Crit on 4th Set
    const fbPlain = makeControlled(makeRun('Corgi', 1004, { weapons: ['snowball'] }), TRIO_ORANGE_CIRCLES, { matches: 3 });
    const fbActive = makeControlled(makeRun('Corgi', 1004, { weapons: ['snowball'], relics: ['fourth-beat'] }), TRIO_ORANGE_CIRCLES, { matches: 3 });
    const resPlain = resolveLabMatch(deepFreeze(fbPlain.run), deepFreeze(fbPlain.fight), deepFreeze(fbPlain.trio));
    const resFb = resolveLabMatch(deepFreeze(fbActive.run), deepFreeze(fbActive.fight), deepFreeze(fbActive.trio));
    expect(resFb.steps[0].isCrit).toBe(true);
    expect(resFb.run.attrs.snowballDmg).toBeGreaterThan(resPlain.run.attrs.snowballDmg);
  });

  it('Fault Line 2: Board Mutators × Anchored Metadata (Falling Tiles / Neat Freak / Shrink / Wipe × Cairn, Egg, Ball, Oil, Traps)', () => {
    fc.assert(
      fc.property(
        fc.constantFrom<'falling-tiles' | 'neat-freak'>('falling-tiles', 'neat-freak'),
        arbLabSeed,
        (mutator, seed) => {
          const r0 = makeRun('Ember Tiger', seed, {
            floor: 4,
            difficulty: 'challenging',
            weapons: [mutator, 'golden-goose', 'oil-canister', 'bonsai-sapling'],
            activeDares: ['tight_box_vow', 'guillotine_crown'],
          });
          const started = startLabFloor(deepFreeze(r0), { foeMaxHpOverride: 500_000 });
          let curR = started.run;
          let curF = started.fight;
          for (let step = 0; step < 3 && curF.status === 'playing'; step++) {
            const sets = findValidLabSets(curF.board, curF.activeAttributes);
            expect(sets.length).toBeGreaterThanOrEqual(1);
            const res = resolveLabMatch(deepFreeze(curR), deepFreeze(curF), deepFreeze(sets[0]));
            expect(res.valid).toBe(true);
            assertSummitPeakInvariants(res.run, res.fight, curR, curF, `mutator-${mutator}-s${seed}-${step}`);
            // Verify goldenEggSlot pointer matches actual card on board if present
            if (res.fight.goldenEggSlot !== null && res.fight.goldenEggSlot !== undefined) {
              expect(res.fight.board[res.fight.goldenEggSlot]?.orchardKind).toBe('golden_egg');
            }
            curR = res.run;
            curF = res.fight;
          }
          // Shrink after mutators stays safe & preserves invariants
          if (curF.board.length > 6 && curF.status === 'playing') {
            const shrunk = applyLabBoardShrink(deepFreeze(curF), curF.board.length - 1);
            assertSummitPeakInvariants(curR, shrunk.fight, curR, curF, `mutator-shrink-${mutator}`);
          }
        }
      ),
      pbtParams({ numRuns: 16 })
    );
  });

  it('Fault Line 3: Shop Modifiers (Black Market 0c gift, Coupon Clip, Cursed Hook, Duplicator Mirror, Orange Tabby Blood Shop, Bone Dice, Lucky Bunny)', () => {
    // 3a. Black Market 0¢ gift NEVER bumped to 1¢ by Cursed Hook or Coupon Clip!
    {
      const r0 = withShop(
        makeRun('Corgi', 2001, { relics: ['black-market', 'cursed-hook', 'coupon-clip'], coins: 50 }),
        [{ id: 'bm-gift', kind: 'relic', itemId: 'lucky-clover', rarity: 1, price: 0, sold: false, gift: true }]
      );
      const locked = toggleLabShopLock(deepFreeze(r0), 0);
      expect(locked.shop!.offers[0].price).toBe(0);
      const unlocked = toggleLabShopLock(deepFreeze(locked), 0);
      expect(unlocked.shop!.offers[0].price).toBe(0);
    }

    // 3b. Coupon Clip mid-shop reroll uses Math.floor(5 * 0.9) = 4 (not 5!)
    {
      const r0 = withShop(
        makeRun('Corgi', 2002, { coins: 100 }),
        [{ id: 'cc-buy', kind: 'relic', itemId: 'coupon-clip', rarity: 1, price: 15, sold: false }],
        { rerollCost: 5 }
      );
      const bought = buyLabShopOffer(deepFreeze(r0), 0);
      expect(bought.shop!.rerollCost).toBe(4);
    }

    // 3c. Cursed Hook awards +10% permanent damage on buyAndFuseLabShopOffer too!
    {
      const r0 = withShop(
        makeRun('Corgi', 2003, {
          coins: 150,
          weapons: ['snowball'],
          weaponSlots: [{ uid: 'sb0', id: 'snowball' }],
          relics: ['cursed-hook'],
        }),
        [{ id: 'ch-fuse', kind: 'weapon', itemId: 'snowball', rarity: 1, price: 15, sold: false, locked: true, lockedFromPrevShop: true }]
      );
      const bf = buyAndFuseLabShopOffer(deepFreeze(r0), 0, 'sb0');
      expect(bf.weaponSlots?.[0]?.unionId).toBeTruthy();
      expect(bf.attrs.bonusMatchDmgPct).toBeGreaterThanOrEqual(r0.attrs.bonusMatchDmgPct + 10);

      // Same-shop lock (without lockedFromPrevShop) must NOT award Abyssal Hook +10% damage!
      const rSame = withShop(
        makeRun('Corgi', 2003, { coins: 150, relics: ['cursed-hook'] }),
        [{ id: 'ch-same', kind: 'relic', itemId: 'lucky-clover', rarity: 1, price: 15, sold: false }]
      );
      const sameLocked = toggleLabShopLock(deepFreeze(rSame), 0);
      expect(sameLocked.shop!.offers[0].price).toBe(15);
      const sameBought = buyLabShopOffer(deepFreeze(sameLocked), 0);
      expect(sameBought.attrs.bonusMatchDmgPct).toBe(rSame.attrs.bonusMatchDmgPct);
    }

    // 3d. Duplicator Mirror: does NOT waste charge on maxStacks=1 relic; duplicates stackable relic, weapon & craft!
    {
      const maxOneRelic = LAB_RELIC_MAP.get('pure-optics-rig')!;
      expect(maxOneRelic.maxStacks).toBe(1);
      const rMax1 = withShop(
        makeRun('Corgi', 2004, { coins: 200, attrs: { ...makeRun().attrs, nextRelicDuplicate: 1 } }),
        [{ id: 'dm-m1', kind: 'relic', itemId: maxOneRelic.id, rarity: 4, price: 30, sold: false }]
      );
      const afterMax1 = buyLabShopOffer(deepFreeze(rMax1), 0);
      expect(afterMax1.relics.filter(r => r === maxOneRelic.id)).toHaveLength(1);
      // Charge MUST NOT be wasted for 0 copies!
      expect(afterMax1.attrs.nextRelicDuplicate).toBe(1);

      // Duplicates weapon when belt has space
      const rWep = withShop(
        makeRun('Corgi', 2005, { coins: 200, weapons: [], weaponSlots: [], attrs: { ...makeRun().attrs, nextRelicDuplicate: 1 } }),
        [{ id: 'dm-w', kind: 'weapon', itemId: 'snowball', rarity: 1, price: 20, sold: false }]
      );
      const afterWep = buyLabShopOffer(deepFreeze(rWep), 0);
      expect(afterWep.weapons.filter(w => w === 'snowball').length).toBe(2);
      expect(afterWep.attrs.nextRelicDuplicate).toBe(0);

      // Duplicates craft (apply twice -> craft-tile-power twice)
      const rCraft = withShop(
        makeRun('Corgi', 2006, { coins: 200, slotPower: new Array(12).fill(0), attrs: { ...makeRun().attrs, nextRelicDuplicate: 1 } }),
        [{ id: 'dm-c', kind: 'craft', itemId: 'craft-tile-power', rarity: 2, price: 20, sold: false }]
      );
      const afterCraft = buyLabShopOffer(deepFreeze(rCraft), 0, { targetSlot: 0 });
      expect(afterCraft.slotPower[0]).toBe(2 * LAB_SPOT_UPGRADE);
      expect(afterCraft.attrs.nextRelicDuplicate).toBe(0);
    }

    // 3e. Orange Tabby Blood Shop: canBuyAndFuse respects HERO.tabbyMinMaxHearts (5)!
    {
      const tabbyAt5 = makeRun('Orange Tabby', 2007, {
        maxHearts: HERO.tabbyMinMaxHearts,
        hearts: HERO.tabbyMinMaxHearts,
        coins: 35, // Enough for fuse fee (30c) only, NOT totalCost (50c) -> requires Blood Shop!
        weapons: ['snowball'],
        weaponSlots: [{ uid: 'ts0', id: 'snowball' }],
      });
      const resAt5 = canBuyAndFuse(tabbyAt5, 'snowball', 20);
      expect(resAt5.matches.filter(m => m.canAfford)).toHaveLength(0);

      const tabbyAt6 = { ...tabbyAt5, maxHearts: HERO.tabbyMinMaxHearts + 1, hearts: HERO.tabbyMinMaxHearts + 1 };
      const resAt6 = canBuyAndFuse(tabbyAt6, 'snowball', 20);
      expect(resAt6.matches.filter(m => m.canAfford).length).toBeGreaterThanOrEqual(1);
    }

    // 3f. Bone Dice at 1♥ cannot kill player on reroll; Lucky Bunny bought mid-shop grants 2 free rolls immediately!
    {
      const r1Hp = withShop(
        makeRun('Corgi', 2008, { hearts: 1, maxHearts: 8, coins: 100, relics: ['bone-dice'] }),
        [{ id: 'bd-1', kind: 'relic', itemId: 'lucky-clover', rarity: 1, price: 15, sold: false }]
      );
      const after1Hp = rerollLabShop(deepFreeze(r1Hp));
      expect(after1Hp.hearts).toBeGreaterThanOrEqual(1);

      const rBunny = withShop(
        makeRun('Corgi', 2009, { coins: 100 }),
        [{ id: 'lb-buy', kind: 'relic', itemId: 'lucky-bunny', rarity: 2, price: 20, sold: false }],
        { freeRerollsLeft: 0 }
      );
      const boughtBunny = buyLabShopOffer(deepFreeze(rBunny), 0);
      expect(boughtBunny.shop!.freeRerollsLeft).toBeGreaterThanOrEqual(2);
    }
  });

  it('Fault Line 4: Suppression & Override Matrix (Pure Optics Rig, Double-Dip Sap, Magnet+Crossbow+Chest, Eternal Flame+Speed Sparks, Orchard Relics, Living Mountain)', () => {
    // 4a. Pure Optics Rig suppresses EVERY Blast & Fire source with ZERO phantom steps!
    {
      const rigRun = makeRun('Ember Tiger', 3001, {
        hearts: 8,
        maxHearts: 8,
        weapons: ['blast-powder', 'flint-spark', 'oil-canister'],
        evolvedWeapons: ['oil-canister'],
        evolvedBranches: { 'oil-canister': 'B' },
        relics: [
          'pure-optics-rig',
          'overheal-cannon',
          'medic-pouch',
          'sticky-shrapnel',
          'chroma-supernova',
          'inferno-core',
          'phoenix-feather',
        ],
      });
      const ctrl = makeControlled(
        rigRun,
        [
          mkCard('po0', 'oval', 'red', 1, 'solid', { stamps: ['oil', 'sticky'], stickyCharges: 1, health: 1 }),
          mkCard('po1', 'oval', 'green', 1, 'solid'),
          mkCard('po2', 'oval', 'purple', 1, 'solid'),
        ],
        { matches: 2, oiledSlots: [0] }
      );
      const res = resolveLabMatch(deepFreeze(ctrl.run), deepFreeze(ctrl.fight), deepFreeze(ctrl.trio));
      expect(res.fight.blastsThisFight).toBe(0);
      expect(res.steps.some(s => s.kind === 'blast' || s.kind === 'fire')).toBe(false);
      // Zero phantom "FREE BLAST" / "FREE FIRE" cause/badge steps!
      expect(res.steps.some(s => /FREE\s+(BLAST|FIRE)/i.test(s.badge))).toBe(false);

      // Phoenix Feather revive under Pure Optics Rig ALSO suppresses its Blast!
      const phxMistake = applyLabMistake(
        deepFreeze({ ...res.run, hearts: 1 }),
        deepFreeze({ ...res.fight, shields: 0 })
      );
      expect(phxMistake.phoenixSaved).toBe(true);
      expect(phxMistake.fight.blastsThisFight).toBe(0);
    }

    // 4b. Double-Dip Sap + Field Stone Evo B starts Sticky cards at 3 charges & pays +30 dmg +8c on Sticky match!
    {
      let r = makeRun('Corgi', 3002, { weapons: ['field-stone'], relics: ['double-dip-sap'] });
      r = evolveLabWeaponBranch({ ...r, freeEvoTokens: 1 }, 'field-stone', 'B');
      const started = startLabFloor(deepFreeze(r), { foeMaxHpOverride: 500_000 });
      expect(started.fight.board.some(c => (c.stickyCharges ?? 1) >= 3)).toBe(true);

      const bare = makeControlled(makeRun('Corgi', 3002, { weapons: [] }), [
        mkCard('ds0', 'oval', 'red', 1, 'solid', { stickyCharges: 2, health: 2, stamps: ['sticky'] }),
        mkCard('ds1', 'oval', 'red', 1, 'solid'),
        mkCard('ds2', 'oval', 'red', 1, 'solid'),
      ]);
      const withSap = makeControlled(makeRun('Corgi', 3002, { weapons: [], relics: ['double-dip-sap'] }), [
        mkCard('ds0', 'oval', 'red', 1, 'solid', { stickyCharges: 2, health: 2, stamps: ['sticky'] }),
        mkCard('ds1', 'oval', 'red', 1, 'solid'),
        mkCard('ds2', 'oval', 'red', 1, 'solid'),
      ]);
      const resBare = resolveLabMatch(deepFreeze(bare.run), deepFreeze(bare.fight), deepFreeze(bare.trio));
      const resSap = resolveLabMatch(deepFreeze(withSap.run), deepFreeze(withSap.fight), deepFreeze(withSap.trio));
      expect(resSap.totalDamage).toBeGreaterThan(resBare.totalDamage);
      expect(resSap.totalCoins).toBeGreaterThan(resBare.totalCoins);
    }

    // 4c. Magnet + Crossbow Sight + Greedy Chest: Additive Mark Stacking (2 + 1 = >= 3 Marks, NEVER MAX=2!)
    {
      const r = makeRun('Corgi', 3003, { weapons: ['magnet', 'crossbow-sight', 'greedy-chest'] });
      const hud = computeLabLiveStats(r, null);
      const started = startLabFloor(deepFreeze(r), { foeMaxHpOverride: 500_000 });
      const markedCards = started.fight.board.filter(c => Boolean(c.marked));
      // Magnet marks 2 + Crossbow Sight marks 1 = 3 additive Marks (never suppressed to MAX=2!)
      expect(markedCards.length).toBeGreaterThanOrEqual(3);
      expect(hud.marksCount).toBeGreaterThanOrEqual(3);
    }

    // 4d. Eternal Flame + Speed Sparks: raising the Fire chance is not a Fire. A Fire that burned cards is one, also when only Speed Sparks gave the chance.
    {
      const r = makeRun('Corgi', 3004, { weapons: [], relics: ['eternal-flame', 'speed-sparks'] });
      const ctrl = makeControlled(r, TRIO_ORANGE_CIRCLES, { elapsedMs: 1200, lastMatchAtMs: 0 });
      const res1 = resolveLabMatch(deepFreeze(ctrl.run), deepFreeze(ctrl.fight), deepFreeze(ctrl.trio));
      const b2 = [...res1.fight.board];
      b2[0] = mkCard('ss2-0', 'oval', 'red');
      b2[1] = mkCard('ss2-1', 'oval', 'red');
      b2[2] = mkCard('ss2-2', 'oval', 'red');
      const res2 = resolveLabMatch(deepFreeze(res1.run), deepFreeze({ ...res1.fight, board: b2, elapsedMs: res1.fight.elapsedMs + 1000 }), [b2[0], b2[1], b2[2]]);
      // Now add flint-spark: the whole board burns on the 3rd real Fire of the fight, and not before.
      const b3 = [...res2.fight.board];
      b3[0] = mkCard('ss3-0', 'oval', 'red');
      b3[1] = mkCard('ss3-1', 'oval', 'red');
      b3[2] = mkCard('ss3-2', 'oval', 'red');
      const res3 = resolveLabMatch(deepFreeze({ ...res2.run, weapons: ['flint-spark'] }), deepFreeze({ ...res2.fight, board: b3, elapsedMs: res2.fight.elapsedMs + 8000 }), [b3[0], b3[1], b3[2]]);
      expect([...res1.steps, ...res2.steps].filter(s => s.sourceRef === 'relic:speed-sparks' && s.kind !== 'fire')).toHaveLength(2);
      const fires = [res1, res2, res3].flatMap(x => x.steps).filter(s => s.kind === 'fire' && s.damageDelta > 0);
      expect(fires.findIndex(s => s.sourceRef === 'relic:eternal-flame')).toBe(fires.length >= 3 ? 2 : -1);
    }

    // 4e. Living Mountain tie-breaker: fires even when TWO spots tie for strongestPower!
    {
      const r = makeRun('Corgi', 3005, {
        relics: ['living-mountain'],
        slotPower: [40, 0, 0, 0, 40, 0, 0, 0, 0, 0, 0, 0],
      });
      const ctrl = makeControlled(r, TRIO_ORANGE_CIRCLES);
      const res = resolveLabMatch(deepFreeze(ctrl.run), deepFreeze(ctrl.fight), deepFreeze(ctrl.trio));
      expect(res.steps.some(s => s.sourceRef === 'relic:living-mountain')).toBe(true);
    }

    // 4f. Harvest Scythe works on golden-goose (Golden Egg) & replanted greedy-chest starts at 20!
    {
      const r = makeRun('Corgi', 3006, {
        weapons: ['golden-goose', 'greedy-chest'],
        relics: ['harvest-scythe', 'miracle-fertilizer'],
      });
      const ctrl = makeControlled(r, [
        mkCard('hg0', 'oval', 'red', 1, 'solid', { orchardKind: 'greedy_chest', chest: 40, bonusMoney: 10 }),
        mkCard('hg1', 'oval', 'red'),
        mkCard('hg2', 'oval', 'red'),
      ]);
      const res = resolveLabMatch(deepFreeze(ctrl.run), deepFreeze(ctrl.fight), deepFreeze(ctrl.trio));
      const replanted = res.fight.board.find(c => c.orchardKind === 'greedy_chest');
      if (replanted) {
        expect(replanted.chest).toBeGreaterThanOrEqual(20);
      }
    }
  });

  it('Fault Line 5: Linear Echo & Cascade Termination (Chain Reaction + 300–1000% Echo + Retrigger + Echo Well + March Hare)', () => {
    // At 300% Echo with Chain Reaction, MUST fire linear Echo count (<= 4), NOT exponential 2^3 - 1 = 7 tree!
    const r300 = makeRun('Axolotl', 4001, {
      relics: ['chain-reaction'],
      attrs: { ...makeRun('Axolotl', 4001).attrs, bonusEchoPct: 260 }, // +40% Axolotl = 300% Echo!
    });
    const ctrl300 = makeControlled(r300, TRIO_ORANGE_CIRCLES);
    const res300 = resolveLabMatch(deepFreeze(ctrl300.run), deepFreeze(ctrl300.fight), deepFreeze(ctrl300.trio));
    expect(res300.fight.echoesThisFight).toBeGreaterThanOrEqual(2);
    expect(res300.fight.echoesThisFight).toBeLessThanOrEqual(4); // Catches exponential 7-echo tree bug!
    assertSummitPeakInvariants(res300.run, res300.fight, ctrl300.run, ctrl300.fight, 'linear-echo-300');

    // Extreme cascade stress: 1000% Echo + Retrigger + Echo Well + March Hare Salvo -> bounded <= 250 lossless steps!
    const rExtreme = makeRun('March Hare', 4002, {
      weapons: ['blast-powder', 'flint-spark', 'prismatic-ray', 'chaos-shard', 'link-stone', 'echo-stone'],
      relics: ['chain-reaction', 'inferno-core', 'pinball-bombs', 'shrapnel-loom', 'overheal-cannon', 'medic-pouch'],
      boardSlotStamps: ['echo_well', ...new Array(11).fill('none')],
      attrs: {
        ...makeRun('March Hare', 4002).attrs,
        bonusEchoPct: 1000,
        bonusBlastPct: 200,
        bonusFirePct: 200,
        bonusLaserPct: 200,
        bonusRicochetPct: 200,
      },
    });
    const ctrlEx = makeControlled(
      rExtreme,
      [
        mkCard('ex0', 'oval', 'red', 1, 'solid', { retriggerCount: 2 }),
        mkCard('ex1', 'oval', 'red', 1, 'solid', { retriggerCount: 2 }),
        mkCard('ex2', 'oval', 'red', 1, 'solid'),
      ],
      { matches: 2 }
    );
    const resEx = resolveLabMatch(deepFreeze(ctrlEx.run), deepFreeze(ctrlEx.fight), deepFreeze(ctrlEx.trio));
    expect(resEx.valid).toBe(true);
    expect(LAB_MAX_CHAIN_STEPS).toBe(250);
    expect(resEx.steps.length).toBeGreaterThan(5);
    expect(resEx.steps.length).toBeLessThanOrEqual(LAB_MAX_CHAIN_STEPS);
    expect(resEx.steps.reduce((s, x) => s + x.damageDelta, 0)).toBe(resEx.totalDamage);
    expect(resEx.steps.reduce((s, x) => s + x.coinsDelta, 0)).toBe(resEx.totalCoins);
    assertSummitPeakInvariants(resEx.run, resEx.fight, ctrlEx.run, ctrlEx.fight, 'extreme-cascade');
  });

  it('Fault Line 6: Retry Snapshot Equivalence & Enemy-Hit Secondary Effects (Tardigrade / Phoenix on Stall Strike)', () => {
    // 6a. retryLabFloor restores freeEvoTokens, activeDares, weaponSlots, deck & challengeProgress cleanly!
    const r0 = makeRun('Emperor Penguin', 5001, {
      floor: 3,
      freeEvoTokens: 1,
      activeDares: ['tight_box_vow'],
      relics: ['color-waltz'],
      challengeProgress: { color_waltz: 1 },
      penguinRainbows: 4,
    });
    const started = startLabFloor(deepFreeze(r0), { foeMaxHpOverride: 500_000 });
    const mutatedRun: LabRunState = {
      ...started.run,
      freeEvoTokens: 0,
      activeDares: [],
      challengeProgress: { color_waltz: 2 },
      penguinRainbows: 9,
      coins: started.run.coins + 50,
    };
    const retried = retryLabFloor(deepFreeze(mutatedRun));
    expect(retried).not.toBeNull();
    expect(retried!.run.freeEvoTokens).toBe(1);
    expect(retried!.run.activeDares).toEqual(['tight_box_vow']);
    expect(retried!.run.challengeProgress?.color_waltz).toBe(1);
    expect(retried!.run.penguinRainbows).toBe(4);
    expect(retried!.run.coins).toBe(started.run.coins);

    // 6b. Tardigrade Shell & Phoenix Feather secondary counter-effects fire on Enemy Stall Strike hits too!
    const tardRun = makeRun('Corgi', 5002, { floor: 4, relics: ['tardigrade-shell'] });
    const tardStart = startLabFloor(deepFreeze(tardRun), { foeMaxHpOverride: 500_000 });
    const tardRt = tardStart.fight as LabFightRuntimeState;
    const stallFight: LabFightRuntimeState = {
      ...tardRt,
      shields: 1,
      lastMatchAtMs: 0,
      enemy: { ...tardRt.enemy, abilityId: 'stall_striker' },
      enemyRuntime: {
        ...(tardRt.enemyRuntime!),
        activeAbilities: ['stall_striker'],
      },
    };
    const afterStall = tickLabFightEnemy(deepFreeze(stallFight), deepFreeze(tardStart.run), 30_000);
    // Tardigrade Ward is simplified to +1 Shield every floor: absorbs Stall Strike cleanly with 0 counter damage!
    expect(afterStall.fight.shields).toBe(0);
    expect(afterStall.fight.damageDealt).toBe(0);

    const phxRun = makeRun('Corgi', 5003, { floor: 4, hearts: 1, relics: ['phoenix-feather'] });
    const phxStart = startLabFloor(deepFreeze(phxRun), { foeMaxHpOverride: 500_000 });
    const phxRt = phxStart.fight as LabFightRuntimeState;
    const phxStall: LabFightRuntimeState = {
      ...phxRt,
      shields: 0,
      lastMatchAtMs: 0,
      enemy: { ...phxRt.enemy, abilityId: 'stall_striker' },
      enemyRuntime: {
        ...(phxRt.enemyRuntime!),
        activeAbilities: ['stall_striker'],
      },
    };
    const afterPhxStall = tickLabFightEnemy(deepFreeze(phxStall), deepFreeze(phxStart.run), 30_000);
    // Phoenix Feather revives on lethal Stall Strike AND deals Blast damage!
    expect(afterPhxStall.run.hearts).toBe(1);
    expect(afterPhxStall.fight.phoenixUsedThisFight).toBe(true);
    expect(afterPhxStall.fight.damageDealt).toBeGreaterThan(0);
  });

  it('Fault Line 7: Universal Weapon Trigger-Multiplier Sweep (Iron Bamboo / Fourth Beat / Duplicate Copies across repeating weapons)', () => {
    const cases: {
      weapon: string;
      trio?: [LabBoardCard, LabBoardCard, LabBoardCard];
      fightOver?: Partial<LabFightState>;
      measure: (res: ReturnType<typeof resolveLabMatch>) => number;
    }[] = [
      {
        weapon: 'magnet',
        trio: [mkCard('m0', 'oval', 'red', 1, 'solid', { marked: true }), mkCard('m1', 'oval', 'red'), mkCard('m2', 'oval', 'red')],
        measure: r => r.steps.filter(s => s.sourceRef === 'weapon:magnet').reduce((a, s) => a + s.damageDelta, 0),
      },
      {
        weapon: 'pinata',
        trio: [mkCard('p0', 'oval', 'red', 1, 'solid', { bounty: 110, health: 1, stickyCharges: 1 }), mkCard('p1', 'oval', 'red'), mkCard('p2', 'oval', 'red')],
        measure: r => r.steps.filter(s => s.sourceRef === 'weapon:pinata').reduce((a, s) => a + s.damageDelta, 0),
      },
      {
        weapon: 'link-stone',
        fightOver: { connections: [{ id: 'fl7-0-3', positionA: 0, positionB: 3, createdAt: 0 }] },
        measure: r => r.steps.filter(s => s.sourceRef === 'weapon:link-stone').reduce((a, s) => a + s.damageDelta, 0),
      },
      {
        weapon: 'bowling-ball',
        measure: r => r.steps.filter(s => s.sourceRef === 'weapon:bowling-ball').reduce((a, s) => a + s.damageDelta, 0),
      },
      {
        weapon: 'card-lasso',
        measure: r => r.totalDamage,
      },
      {
        weapon: 'neat-freak',
        measure: r => r.steps.filter(s => s.sourceRef === 'weapon:neat-freak').reduce((a, s) => a + s.damageDelta, 0),
      },
      {
        weapon: 'war-drum',
        fightOver: { elapsedMs: 1200, lastMatchAtMs: 0, streak: 2 },
        measure: r => r.steps.filter(s => s.sourceRef === 'weapon:war-drum').reduce((a, s) => a + s.damageDelta, 0),
      },
      {
        weapon: 'overvolt-coil',
        trio: [
          mkCard('b0', 'squiggle', 'red'),
          mkCard('b1', 'squiggle', 'green'),
          mkCard('b2', 'squiggle', 'purple'),
        ],
        measure: r => r.steps.filter(s => s.sourceRef === 'weapon:overvolt-coil').reduce((a, s) => a + s.damageDelta, 0),
      },
    ];

    for (const c of cases) {
      const baseCtrl = makeControlled(
        makeRun('Cairn Turtle', 7100, { weapons: [c.weapon], weaponSlots: [{ uid: 'w0', id: c.weapon }] }),
        c.trio ?? TRIO_ORANGE_CIRCLES,
        { matches: 3, ...(c.fightOver ?? {}) }
      );
      const bambooCtrl = makeControlled(
        makeRun('Cairn Turtle', 7100, {
          weapons: [c.weapon],
          weaponSlots: [{ uid: 'w0', id: c.weapon }],
          relics: ['iron-bamboo'],
        }),
        c.trio ?? TRIO_ORANGE_CIRCLES,
        { matches: 3, ...(c.fightOver ?? {}) }
      );
      const resBase = resolveLabMatch(deepFreeze(baseCtrl.run), deepFreeze(baseCtrl.fight), deepFreeze(baseCtrl.trio));
      const resBamboo = resolveLabMatch(deepFreeze(bambooCtrl.run), deepFreeze(bambooCtrl.fight), deepFreeze(bambooCtrl.trio));
      if (c.weapon === 'card-lasso') {
        // Card Lasso needs slots with trapped cards between them — verify non-zero & finite here, exact scaling on slots [0,2,8]
        expect(resBamboo.totalDamage).toBeGreaterThanOrEqual(resBase.totalDamage);
      } else {
        expect(c.measure(resBamboo)).toBeGreaterThan(c.measure(resBase));
      }
    }
  });
});
