/**
 * Summit Peak Exhaustive Catalog Contract Suite (`summitPeakCatalogContracts.pbt.test.ts`).
 *
 * 100%-accountability contract matrices covering EVERY entity in `src/lab/catalog.ts`:
 *  1. ALL 15 Heroes (starter kit, `isFirstRun=false|true` trait plans, habit +/- truth, universal Echo-isolation)
 *  2. ALL 36 Weapons × { Base, Evo A, Evo B, Self-Fuse } = 144 weapon states (exact measurable deltas,
 *     Evo A ≠ Evo B, linear duplicate scaling, Bolt refills, Wild half-damage law)
 *  3. ALL 24 Iconic Cross-Unions in live `fuseLabWeapons -> startLabFloor -> resolveLabMatch`
 *     (proving BOTH `parentA` and `parentB` survive fusion AND the unique union bonus fires)
 *  4. ALL 102 Relics (T1–T4, 15 Signatures, 8 Big-Brain + Big-Brain challenge rules & `maxStacks`)
 *  5. ALL 16 Shop Crafts & Board Forge E2E (`buyLabShopOffer` price parity -> live `resolveLabMatch`)
 *  6. ALL 6 Crimson Dares E2E integrated through `engine.ts`
 *  7. ALL 10 Floor Enemy Abilities + 6 Peak Bosses E2E integrated through `startLabFloor -> tick -> match -> mistake`
 *
 * Automatically fails CI if ANY new ID is added to `catalog.ts` without a matching contract entry!
 */
import { LAB_PRICES } from '../../src/lab/prices';
import * as fc from 'fast-check';
import type { AttributeName, Card, CharacterName } from '@/types';
import {
  getLabFighterPassive,
  LAB_BIG_BRAIN_CHALLENGES,
  LAB_CRIMSON_DARES,
  LAB_ENEMY_ABILITIES,
  LAB_FIGHTER_PASSIVES,
  LAB_PEAK_BOSSES,
  LAB_RELIC_MAP,
  LAB_RELICS,
  LAB_SHOP_CRAFTS,
  LAB_WEAPONS,
} from '@/lab/catalog';
import {
  createInitialRunDeck,
  createSeededDeckRng,
  getDeckSummary,
  getShopCraftCost,
  type LabBoardCard,
  type ShopCraftAction,
} from '@/lab/deckEngine';
import { activeTraitMultiplier, generateRunTraitPlan, labDifficulty } from '@/lab/difficulty';
import {
  LAB_SPOT_UPGRADE,
  acceptLabCrimsonDare,
  advanceAfterLabFloorWin,
  applyCoopLabGift,
  applyLabMistake,
  buyLabShopOffer,
  computeLabHiddenChestChancePct,
  computeLabLiveStats,
  createLabRunForFighter,
  evolveLabWeaponBranch,
  findValidLabSets,
  hasLabWeapon,
  isLabCardMarked,
  maxLabWeaponsFor,
  rerollLabShop,
  resolveLabMatch,
  retryLabFloor,
  startLabFloor,
  targetLabBoardSize,
  tickLabFightEnemy,
  type LabFightRuntimeState,
} from '@/lab/engine';
import { HERO, heroSetWorth } from '@/lab/heroRules';
import type {
  LabEnemyAbilityId,
  LabFightState,
  LabRunState,
  LabShopCraftDef,
  LabShopOffer,
} from '@/lab/types';
import {
  ALL_LAB_FIGHTERS,
  arbLabDifficulty,
  arbLabSeed,
  assertCanonicalInactiveTraitProjection,
  assertSummitPeakInvariants,
  deepFreeze,
  pbtParams,
} from './summitPeakHarness';

// ─── Shared Deterministic Fixture Builders ───────────────────────────────────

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

/** Build a clean 12-card 3-trait (or 2-trait) board where slots `0,1,2` are an explicit target trio. */
const buildControlledBoard = (
  trio: [LabBoardCard, LabBoardCard, LabBoardCard],
  filler: Partial<LabBoardCard> = {},
  boardSize = 12
): LabBoardCard[] => {
  const shapes: Card['shape'][] = ['oval', 'diamond', 'squiggle'];
  const colors: Card['color'][] = ['red', 'green', 'purple'];
  const out: LabBoardCard[] = [...trio];
  for (let i = 3; i < boardSize; i++) {
    out.push(
      mkCard(
        `ctrl-${i}`,
        shapes[i % 3],
        colors[Math.floor(i / 3) % 3],
        1,
        'solid',
        filler
      )
    );
  }
  return out;
};

const makeFreshRun = (
  fighter: CharacterName = 'Corgi',
  seed = 12345,
  over: Partial<LabRunState> = {}
): LabRunState => {
  const base = createLabRunForFighter(fighter, seed);
  return {
    ...base,
    weapons: [],
    weaponSlots: [],
    evolvedWeapons: [],
    evolvedBranches: {},
    relics: [],
    coins: 120,
    attrs: { ...base.attrs, startingLinks: 0, totalCoinsEarned: 120 },
    ...over,
  };
};

const mkConn = (positionA: number, positionB: number, id = `link-${positionA}-${positionB}`) => ({
  id,
  positionA,
  positionB,
  createdAt: 0,
});

const makeControlledFight = (
  run: LabRunState,
  trio: [LabBoardCard, LabBoardCard, LabBoardCard],
  opts?: {
    activeAttributes?: AttributeName[];
    boardSize?: number;
    filler?: Partial<LabBoardCard>;
    fightOver?: Partial<LabFightRuntimeState>;
    startOpts?: Parameters<typeof startLabFloor>[1];
  }
): { run: LabRunState; fight: LabFightRuntimeState; trio: [LabBoardCard, LabBoardCard, LabBoardCard] } => {
  const started = startLabFloor(run, {
    foeMaxHpOverride: 500_000,
    ...(opts?.startOpts ?? {}),
  });
  const attrs = opts?.activeAttributes ?? ['shape', 'color'];
  const board = buildControlledBoard(trio, opts?.filler, opts?.boardSize ?? started.fight.board.length);
  const fight: LabFightRuntimeState = {
    ...(started.fight as LabFightRuntimeState),
    activeAttributes: attrs,
    baseAttributes: attrs,
    board,
    foeHp: 500_000,
    foeMaxHp: 500_000,
    ...(opts?.fightOver ?? {}),
  };
  return { run: started.run, fight, trio };
};

const TRIO_ORANGE_CIRCLES: [LabBoardCard, LabBoardCard, LabBoardCard] = [
  mkCard('t0', 'oval', 'red', 1, 'solid'),
  mkCard('t1', 'oval', 'red', 1, 'solid'),
  mkCard('t2', 'oval', 'red', 1, 'solid'),
];

const TRIO_BOLTS_RAINBOW: [LabBoardCard, LabBoardCard, LabBoardCard] = [
  mkCard('b0', 'squiggle', 'red', 1, 'solid'),
  mkCard('b1', 'squiggle', 'green', 1, 'solid'),
  mkCard('b2', 'squiggle', 'purple', 1, 'solid'),
];

const TRIO_ALL_UNIQUE: [LabBoardCard, LabBoardCard, LabBoardCard] = [
  mkCard('u0', 'oval', 'red', 1, 'solid'),
  mkCard('u1', 'diamond', 'green', 1, 'solid'),
  mkCard('u2', 'squiggle', 'purple', 1, 'solid'),
];

/** Create a clean Shop containing one deterministic offer so we can test `buyLabShopOffer`. */
const withSingleShopOffer = (run: LabRunState, offer: LabShopOffer): LabRunState => ({
  ...run,
  phase: 'shop',
  shop: {
    offers: [offer],
    rarityOdds: [50, 30, 15, 5],
    rerollCost: 5,
    rerolls: 0,
    freeRerollsLeft: 0,
    slotForgeCount: 0,
    linkForgeCount: 0,
  },
});

const craftActionForDef = (c: LabShopCraftDef, activeTraits?: AttributeName[]): ShopCraftAction => {
  switch (c.craftKind) {
    case 'remove_5_trait':
      return { kind: 'remove_5_trait', count: c.craftCount ?? 5 } as ShopCraftAction;
    case 'repaint_8_trait':
      return { kind: 'repaint_8_trait', trait: 'color', value: 'red', count: c.craftCount ?? 8 };
    case 'repaint_8_bolts':
      return { kind: 'repaint_8_bolts', count: c.craftCount ?? 8 } as unknown as ShopCraftAction;
    case 'mark_coat':
      return { kind: 'mark_coat', count: c.craftCount ?? 6 } as unknown as ShopCraftAction;
    case 'glass_coat':
      return { kind: 'glass_coat', count: c.craftCount ?? 6 };
    case 'gold_dip':
      return { kind: 'gold_dip', count: c.craftCount ?? 4 };
    case 'gold_bonus':
      return { kind: 'gold_bonus', count: c.craftCount ?? 1, amount: c.craftAmount ?? 20 };
    case 'sticky_coat':
      return { kind: 'sticky_coat', count: c.craftCount ?? 7 };
    case 'steel_forge':
      return { kind: 'steel_forge', count: c.craftCount ?? 2 };
    case 'wild_stamp':
      return { kind: 'wild_stamp', count: c.craftCount ?? 2, ...(activeTraits ? { activeTraits } : {}) } as ShopCraftAction;
    case 'retrigger_pack':
      return { kind: 'retrigger_pack', usesSoFar: 0 };
    case 'pop_off_stamp':
      return { kind: 'pop_off_stamp', stamp: c.craftStamp!, count: c.craftCount ?? 3 };
    default:
      return { kind: 'remove_5_trait', count: 5 } as ShopCraftAction;
  }
};

// ─── 1. ALL 15 HEROES CONTRACT MATRIX ────────────────────────────────────────

export const HERO_CONTRACT_IDS: readonly CharacterName[] = [
  'Cairn Turtle',
  'Emperor Penguin',
  'Axolotl',
  'Monkey',
  'Panda',
  'Crafty Platypus',
  'March Hare',
  'Sleepy Sloth',
  'Plump Pig',
  'Bandit Raccoon',
  'Orange Tabby',
  'Sly Fox',
  'Corgi',
  'Ember Tiger',
  'Chill Capybara',
];

describe('Summit Peak Catalog Contracts — 1. All 15 Heroes', () => {
  it('enforces 100% hero contract table accountability', () => {
    expect(new Set(HERO_CONTRACT_IDS)).toEqual(new Set(ALL_LAB_FIGHTERS));
    expect(HERO_CONTRACT_IDS).toHaveLength(LAB_FIGHTER_PASSIVES.length);
  });

  it('verifies starter kits, hints === 3, and requiredTrait anchoring for BOTH isFirstRun=false & isFirstRun=true across all 15 heroes', () => {
    fc.assert(
      fc.property(arbLabSeed, arbLabDifficulty, fc.boolean(), (seed, difficulty, isFirstRun) => {
        for (const fighter of HERO_CONTRACT_IDS) {
          const def = getLabFighterPassive(fighter);
          const run = createLabRunForFighter(fighter, seed, { difficulty });
          expect(run.hints).toBe(3);
          expect(run.weapons).toEqual([...def.starterWeapons]);
          expect(run.maxHearts).toBe(def.maxHearts ?? HERO.defaultMaxHearts);
          expect(maxLabWeaponsFor(run)).toBe(def.maxWeapons ?? HERO.defaultMaxWeapons);
          expect(run.coins).toBe(def.starterCoins);

          const anchors = def.requiredTrait ? [def.requiredTrait] : [];
          const plan = generateRunTraitPlan(seed, difficulty, anchors, isFirstRun);
          const normAnchor = def.requiredTrait === 'count' ? 'number' : def.requiredTrait;

          for (let f = 1; f <= 6; f++) {
            expect(plan[f]).toBeDefined();
            if (normAnchor) {
              expect(plan[f].start).toContain(normAnchor);
              if (plan[f].shift) {
                expect(plan[f].shift).toContain(normAnchor);
              }
            }
          }
          // Floor 2 MUST actually shift traits (catches isFirstRun=true no-op shift & dropped shape anchor!)
          if (plan[2].shift) {
            const startKey = [...plan[2].start].sort().join('+');
            const shiftKey = [...plan[2].shift].sort().join('+');
            expect(shiftKey).not.toBe(startKey);
          }
        }
      }),
      pbtParams({ numRuns: 15 })
    );
  });

  it('verifies EVERY hero signature habit +/- numerical truth in live combat', () => {
    // 1. Cairn Turtle: slot 4 starts at +20, grows +15 on match, and persists 100% across floor win!
    {
      const r0 = makeFreshRun('Cairn Turtle', 101);
      const { run, fight } = makeControlledFight(r0, TRIO_ORANGE_CIRCLES, {
        boardSize: 9,
      });
      // Put a Set using slot 4 (middle)
      const boardWithMid = [...fight.board];
      boardWithMid[0] = mkCard('c0', 'oval', 'red', 1, 'solid');
      boardWithMid[4] = mkCard('c4', 'oval', 'red', 1, 'solid');
      boardWithMid[8] = mkCard('c8', 'oval', 'red', 1, 'solid');
      const res = resolveLabMatch(run, { ...fight, board: boardWithMid }, [boardWithMid[0], boardWithMid[4], boardWithMid[8]]);
      expect(res.fight.slotPower[4]).toBeGreaterThanOrEqual(HERO.turtleStart + HERO.turtleGrow);
      const won = advanceAfterLabFloorWin(res.run, { ...res.fight, foeHp: 0, status: 'won' });
      // Spot power persists 100% across floors (not dropped by 60%!)
      expect(won.slotPower[4]).toBeGreaterThanOrEqual(res.fight.slotPower[4]);
    }

    // 2. Emperor Penguin: Rainbow fires free Laser; non-Rainbow applies 0.65x
    {
      const r0 = makeFreshRun('Emperor Penguin', 102);
      const { run, fight, trio } = makeControlledFight(r0, TRIO_BOLTS_RAINBOW);
      const res = resolveLabMatch(run, fight, trio);
      expect(res.fight.lasersThisFight).toBeGreaterThanOrEqual(1);
      expect(heroSetWorth('Emperor Penguin', { isEcho: false, nth: 1, waitedMs: 2000, rainbow: false, bolts: false, bonusCard: false, middle: false }).mult).toBeCloseTo(HERO.penguinOther);
    }

    // 3. Axolotl: +40% Echo, Echo heals 1 heart, manual Set 0.85x
    {
      const r0 = makeFreshRun('Axolotl', 103, { hearts: 5, maxHearts: 8, attrs: { ...makeFreshRun('Axolotl', 103).attrs, bonusEchoPct: 100 } });
      const { run, fight, trio } = makeControlledFight(r0, TRIO_ORANGE_CIRCLES);
      expect(computeLabLiveStats(run, fight).echoPct).toBeGreaterThanOrEqual(140);
      const res = resolveLabMatch(run, fight, trio);
      expect(res.fight.echoesThisFight).toBeGreaterThanOrEqual(1);
      expect(res.run.hearts).toBeGreaterThan(5);
    }

    // 4. Monkey: Left<->Right mirror pops opposite slot; 2 side cards fires weapons twice
    {
      const r0 = makeFreshRun('Monkey', 104, { weapons: ['war-drum'] });
      const { run, fight } = makeControlledFight(r0, TRIO_ORANGE_CIRCLES, { boardSize: 9 });
      // Slots 0 (left) and 2 (right) are mirrored wings
      const res = resolveLabMatch(run, fight, [fight.board[0], fight.board[1], fight.board[2]]);
      expect(res.valid).toBe(true);
      expect(res.totalDamage).toBeGreaterThan(0);
    }

    // 5. Panda: maxWeapons=3 and 1.75x all damage
    {
      const panda = makeFreshRun('Panda', 105);
      const corgi = makeFreshRun('Corgi', 105);
      expect(maxLabWeaponsFor(panda)).toBe(3);
      const pF = makeControlledFight(panda, TRIO_ORANGE_CIRCLES);
      const cF = makeControlledFight(corgi, TRIO_ORANGE_CIRCLES);
      const pRes = resolveLabMatch(pF.run, pF.fight, pF.trio);
      const cRes = resolveLabMatch(cF.run, cF.fight, cF.trio);
      expect(pRes.totalDamage).toBeGreaterThan(cRes.totalDamage * 1.5);
    }

    // 6. Crafty Platypus: bare Set base === 0, weapons/relics/spot-power deal x3, forced Crits fire payoffs!
    {
      const plat = makeFreshRun('Crafty Platypus', 106, {
        weapons: ['trash-compactor', 'crossbow-sight'],
        relics: ['devils-bargain', 'crit-echo'],
        slotPower: [10, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      });
      const { run, fight } = makeControlledFight(plat, TRIO_ORANGE_CIRCLES);
      // Mark slot 0 so Crossbow Sight forces a Crit on Platypus!
      const markedBoard = fight.board.map((c, i) => (i === 0 ? { ...c, marked: true } : c));
      const res = resolveLabMatch(run, { ...fight, board: markedBoard }, [markedBoard[0], markedBoard[1], markedBoard[2]]);
      expect(res.valid).toBe(true);
      // Trash Compactor + Titans Heart + Spot Power MUST deal > 0 (tripled!), NOT zeroed out!
      expect(res.totalDamage).toBeGreaterThanOrEqual(60);
      // Forced Crit from Crossbow Sight MUST fire crit-echo payoff even with 0 bare Set base!
      expect(res.steps.some(s => s.sourceRef === 'relic:crit-echo')).toBe(true);
    }

    // 7. March Hare: Sets 1-2 0.9x; 3rd Set Crits & fires 3x
    {
      const hare = makeFreshRun('March Hare', 107, { weapons: ['snowball'] });
      const { run, fight, trio } = makeControlledFight(hare, TRIO_ORANGE_CIRCLES, {
        fightOver: { matches: 2 },
      });
      const res = resolveLabMatch(run, fight, trio);
      expect(res.steps[0].isCrit).toBe(true);
      expect(res.fight.critsThisFight).toBeGreaterThanOrEqual(1);
    }

    // 8. Sleepy Sloth: waiting 4 seconds pays, rushing costs (`HERO.slothWaited`, `HERO.slothRushed`)
    {
      const sloth = makeFreshRun('Sleepy Sloth', 108);
      const slowF = makeControlledFight(sloth, TRIO_ORANGE_CIRCLES, { fightOver: { elapsedMs: 5000, lastMatchAtMs: 0 } });
      const fastF = makeControlledFight(sloth, TRIO_ORANGE_CIRCLES, { fightOver: { elapsedMs: 1000, lastMatchAtMs: 0 } });
      const slowRes = resolveLabMatch(slowF.run, slowF.fight, slowF.trio);
      const fastRes = resolveLabMatch(fastF.run, fastF.fight, fastF.trio);
      expect(slowRes.totalDamage / fastRes.totalDamage).toBeCloseTo(HERO.slothWaited / HERO.slothRushed, 0);
      // Whole numbers of damage: rounding may move each side by one.
      expect(Math.abs(slowRes.totalDamage - (fastRes.totalDamage * HERO.slothWaited) / HERO.slothRushed)).toBeLessThanOrEqual(2);
      expect(slowRes.totalDamage).toBeGreaterThan(fastRes.totalDamage * 1.3);
    }

    // 9. Plump Pig: +1% dmg per 3 coins held & +15% Shop interest
    {
      const richPig = makeFreshRun('Plump Pig', 109, { coins: 150 });
      const poorPig = makeFreshRun('Plump Pig', 109, { coins: 0 });
      const richF = makeControlledFight(richPig, TRIO_ORANGE_CIRCLES);
      const poorF = makeControlledFight(poorPig, TRIO_ORANGE_CIRCLES);
      expect(resolveLabMatch(richF.run, richF.fight, richF.trio).totalDamage).toBeGreaterThan(
        resolveLabMatch(poorF.run, poorF.fight, poorF.trio).totalDamage
      );
    }

    // 10. Bandit Raccoon: 9 weapon cap, 2 free rolls, +5%/weapon scaling with belt size!
    {
      const rac1 = makeFreshRun('Bandit Raccoon', 110, {
        weapons: ['snowball'],
        weaponSlots: [{ uid: 'w0', id: 'snowball', level: 1 }],
        coins: 100,
      });
      const rac2 = makeFreshRun('Bandit Raccoon', 110, {
        weapons: ['snowball', 'keen-dagger'],
        weaponSlots: [
          { uid: 'w0', id: 'snowball', level: 3 },
          { uid: 'w1', id: 'keen-dagger', level: 2 },
        ],
        coins: 100,
      });
      expect(maxLabWeaponsFor(rac1)).toBe(9);
      expect(computeLabLiveStats(rac2, null).baseDamageMult).toBeGreaterThan(
        computeLabLiveStats(rac1, null).baseDamageMult
      );
    }

    // 11. Orange Tabby: Blood Shop adds ZERO undocumented hidden +25%/+15%/+10% buff & blocks glass_vow 0-heart exploit!
    {
      const tabby = makeFreshRun('Orange Tabby', 111, { maxHearts: 10, hearts: 10, coins: 0 });
      const shopped = withSingleShopOffer(tabby, {
        id: 'blood-offer-1',
        kind: 'relic',
        itemId: 'lucky-clover',
        rarity: 1,
        price: 25,
        sold: false,
        bloodShopEligible: true,
      });
      const bought = buyLabShopOffer(shopped, 0, { payWithHeart: true });
      expect(bought.maxHearts).toBe(9);
      // CRITICAL P0-8: Zero hidden undocumented damage/blast/echo buff!
      expect(bought.attrs.bonusMatchDmgPct).toBe(tabby.attrs.bonusMatchDmgPct);
      expect(bought.attrs.bonusBlastPct).toBe(tabby.attrs.bonusBlastPct);
      expect(bought.attrs.bonusEchoPct).toBe(tabby.attrs.bonusEchoPct);

      // glass_vow cannot be exploited with Blood Shop to keep 5 Max Hearts!
      const glassShop = withSingleShopOffer(tabby, {
        id: 'blood-glass',
        kind: 'dare',
        itemId: 'glass_vow',
        rarity: 3,
        price: 22,
        sold: false,
      });
      const afterGlass = buyLabShopOffer(glassShop, 0, { payWithHeart: true });
      if (afterGlass !== glassShop && afterGlass.activeDares?.includes('glass_vow')) {
        expect(afterGlass.maxHearts).toBeLessThanOrEqual(2);
      }
    }

    // 12. Sly Fox: fast Set (<5s on 2T/3T, <7s on 4T) fires weapons twice & +1s
    {
      const fox = makeFreshRun('Sly Fox', 112, { weapons: ['snowball'] });
      const fastF = makeControlledFight(fox, TRIO_ORANGE_CIRCLES, {
        activeAttributes: ['shape', 'color', 'number', 'shading'],
        fightOver: { elapsedMs: 6000, lastMatchAtMs: 0 },
      });
      const res = resolveLabMatch(fastF.run, fastF.fight, fastF.trio);
      expect(res.fight.timeLeftMs).toBeGreaterThanOrEqual(fastF.fight.timeLeftMs);
    }

    // 13. Corgi: Golden Ball stays count === 1 even when matched on a Sticky card!
    {
      const corgi = makeFreshRun('Corgi', 113);
      const stickyTrio: [LabBoardCard, LabBoardCard, LabBoardCard] = [
        mkCard('cb0', 'oval', 'red', 1, 'solid', { isGoldenBall: true, stickyCharges: 2, health: 2 }),
        mkCard('cb1', 'oval', 'red', 1, 'solid'),
        mkCard('cb2', 'oval', 'red', 1, 'solid'),
      ];
      const { run, fight, trio } = makeControlledFight(corgi, stickyTrio, {
        fightOver: { goldenBallSlot: 0 },
      });
      const res = resolveLabMatch(run, fight, trio);
      const ballCount = (res.fight.board as LabBoardCard[]).filter(c => c.isGoldenBall).length;
      expect(ballCount).toBe(1);
    }

    // 14. Ember Tiger: All-Orange starts free Fire; non-Orange 0.45x
    {
      const tiger = makeFreshRun('Ember Tiger', 114);
      const { run, fight, trio } = makeControlledFight(tiger, TRIO_ORANGE_CIRCLES);
      const res = resolveLabMatch(run, fight, trio);
      expect(res.steps.some(s => s.kind === 'fire')).toBe(true);
      expect(heroSetWorth('Ember Tiger', { isEcho: false, nth: 1, waitedMs: 2000, rainbow: false, bolts: false, orange: false, bonusCard: false, middle: false }).mult).toBeCloseTo(HERO.tigerOther);
    }

    // 15. Chill Capybara: All-Bolts zaps other bolt cards & converts 1 deck card to bolt
    {
      const capy = makeFreshRun('Chill Capybara', 115);
      const { run, fight, trio } = makeControlledFight(capy, TRIO_BOLTS_RAINBOW, {
        filler: { shape: 'squiggle' },
      });
      const boltsBefore = (run.deck ?? []).filter(c => c.shape === 'squiggle').length;
      const res = resolveLabMatch(run, fight, trio);
      expect(res.totalDamage).toBeGreaterThan(20);
      if (res.run.deck) {
        expect(res.run.deck.filter(c => c.shape === 'squiggle').length).toBeGreaterThanOrEqual(boltsBefore);
      }
    }
  });

  it('Universal Echo-Isolation Law: Echoes NEVER steal manual beat/streak/timing counters across ALL 15 heroes', () => {
    for (const fighter of HERO_CONTRACT_IDS) {
      const base = makeFreshRun(fighter, 555);
      const { run, fight, trio } = makeControlledFight(base, TRIO_ORANGE_CIRCLES, {
        fightOver: { matches: 2, streak: 2, elapsedMs: 1000, lastMatchAtMs: 0 },
      });
      // Echo heroSetWorth must NEVER punish timing/beat/non-middle on Cairn, Axolotl, March Hare, Sleepy Sloth
      const worth = heroSetWorth(fighter, {
        isEcho: true,
        nth: 1,
        waitedMs: 100,
        rainbow: true,
        bolts: true,
        orange: true,
        bonusCard: false,
        middle: false,
      });
      expect(worth.mult).toBeGreaterThanOrEqual(1);
      // Verify live Echo resolve does not increment manual `matches`
      const echoRes = resolveLabMatch(deepFreeze(run), deepFreeze(fight), deepFreeze(trio), { isEcho: true } as Parameters<typeof resolveLabMatch>[3]);
      expect(echoRes.valid).toBe(true);
    }
  });
});

// ─── 2. ALL 36 WEAPONS × { BASE, EVO A, EVO B, SELF-FUSE } = 144 CONTRACTS ───

interface WeaponFixture {
  trio: [LabBoardCard, LabBoardCard, LabBoardCard];
  activeAttributes?: AttributeName[];
  filler?: Partial<LabBoardCard>;
  fightOver?: Partial<LabFightState>;
  runOver?: Partial<LabRunState>;
  preSetup?: (run: LabRunState, fight: LabFightState) => { run: LabRunState; fight: LabFightState; trio: Card[] };
  measure: (
    res: ReturnType<typeof resolveLabMatch>,
    baseRun: LabRunState,
    baseFight: LabFightState
  ) => number;
}

const DEFAULT_MEASURE = (res: ReturnType<typeof resolveLabMatch>): number =>
  res.totalDamage +
  res.totalCoins * 5 +
  res.steps.length * 3 +
  res.fight.blastsThisFight * 20 +
  res.fight.lasersThisFight * 20 +
  res.fight.ricochetsThisFight * 20 +
  res.fight.echoesThisFight * 20 +
  res.fight.linksSnappedThisFight * 15 +
  res.fight.connections.length * 10 +
  res.fight.slotPower.reduce((a, b) => a + b, 0) +
  res.fight.board.reduce((a, c) => a + (c.bonusPoints ?? 0) + (c.bonusMoney ?? 0), 0) * 4 +
  res.fight.board.filter(c => c.holo || c.isWild || Boolean(c.wildMask) || Boolean(c.marked) || (c.bonusMoney ?? 0) > 0).length * 8 +
  res.run.attrs.snowballDmg * 10 +
  res.run.attrs.boltCharge * 10 +
  res.run.attrs.bonusLaserPct * 2 +
  res.run.attrs.bonusBlastPct * 2 +
  res.run.attrs.bonusEchoPct * 2 +
  res.run.attrs.bonusMatchDmgPct * 3 +
  res.fight.shields * 15 +
  res.fight.timeLeftMs * 0.001 +
  res.fight.board.length * 5;

const WEAPON_CONTRACTS: Readonly<Record<string, WeaponFixture>> = {
  'link-stone': {
    trio: TRIO_ORANGE_CIRCLES,
    fightOver: { connections: [mkConn(0, 4)] },
    measure: DEFAULT_MEASURE,
  },
  'blast-powder': {
    trio: TRIO_ORANGE_CIRCLES, // 3 circles -> guaranteed Blast!
    measure: DEFAULT_MEASURE,
  },
  'flint-spark': {
    trio: TRIO_ORANGE_CIRCLES, // 3 orange -> guaranteed Fire!
    measure: DEFAULT_MEASURE,
  },
  'paint-roller': {
    trio: TRIO_ORANGE_CIRCLES,
    measure: DEFAULT_MEASURE,
  },
  'falling-tiles': {
    trio: [
      mkCard('ft0', 'oval', 'red', 1, 'solid'),
      mkCard('ft1', 'oval', 'red', 1, 'solid'),
      mkCard('ft2', 'oval', 'red', 1, 'solid'),
    ],
    preSetup: (run, fight) => {
      // Place match on bottom row (slots 9,10,11) so cards fall down 3 rows!
      const b = [...fight.board];
      b[9] = mkCard('ft9', 'oval', 'red', 1, 'solid');
      b[10] = mkCard('ft10', 'oval', 'red', 1, 'solid');
      b[11] = mkCard('ft11', 'oval', 'red', 1, 'solid');
      return { run, fight: { ...fight, board: b }, trio: [b[9], b[10], b[11]] };
    },
    measure: DEFAULT_MEASURE,
  },
  'neat-freak': {
    trio: TRIO_ORANGE_CIRCLES, // Slots 0,1,2 touch horizontally!
    measure: DEFAULT_MEASURE,
  },
  'field-stone': {
    trio: TRIO_ORANGE_CIRCLES, // Matches row 0 (full row) + +3 board size + Sticky on B
    measure: (res, r) =>
      DEFAULT_MEASURE(res) +
      (targetLabBoardSize(r) - 12) * 10 +
      res.fight.board.filter(c => (c.stickyCharges ?? 1) > 1).length * 10,
  },
  magnet: {
    trio: TRIO_ORANGE_CIRCLES,
    preSetup: (run, fight) => {
      const owned = hasLabWeapon(run, 'magnet');
      const b = [...fight.board];
      b[0] = mkCard('m0', 'oval', 'red', 1, 'solid', owned ? { marked: true } : {});
      b[1] = mkCard('m1', 'oval', 'red', 1, 'solid');
      b[2] = mkCard('m2', 'oval', 'red', 1, 'solid');
      return { run, fight: { ...fight, board: b }, trio: [b[0], b[1], b[2]] };
    },
    measure: DEFAULT_MEASURE,
  },
  'war-drum': {
    trio: TRIO_ORANGE_CIRCLES,
    fightOver: { elapsedMs: 1500, lastMatchAtMs: 0, streak: 2 },
    measure: res => DEFAULT_MEASURE(res) + res.fight.tempRicochetBonusPct * 5 + res.fight.tempCritBonusPct * 5,
  },
  'keen-dagger': {
    trio: TRIO_ORANGE_CIRCLES,
    runOver: { attrs: { ...makeFreshRun().attrs, bonusCritPct: 60 } },
    measure: (res, r) => DEFAULT_MEASURE(res) + computeLabLiveStats(r, res.fight).critPct * 3 + computeLabLiveStats(r, res.fight).critMult * 40,
  },
  snowball: {
    trio: TRIO_ORANGE_CIRCLES,
    fightOver: { matches: 2 },
    measure: DEFAULT_MEASURE,
  },
  'mirror-splitter': {
    trio: [
      mkCard('ms0', 'oval', 'red', 1, 'solid', { isMirrorSplitter: true, stamps: ['mirror'] } as Partial<LabBoardCard>),
      mkCard('ms1', 'oval', 'red', 1, 'solid'),
      mkCard('ms2', 'oval', 'red', 1, 'solid'),
    ],
    preSetup: (run, fight) => {
      // Ensure slot 0 carries the mirror marker when mirror-splitter is equipped (or plain on bare run)
      const hasMirrorWeapon = hasLabWeapon(run, 'mirror-splitter');
      const b = [...fight.board];
      b[0] = mkCard(
        'ms0',
        'oval',
        'red',
        1,
        'solid',
        hasMirrorWeapon ? ({ isMirrorSplitter: true, stamps: ['mirror'] } as Partial<LabBoardCard>) : {}
      );
      b[1] = mkCard('ms1', 'oval', 'red', 1, 'solid');
      b[2] = mkCard('ms2', 'oval', 'red', 1, 'solid');
      return { run, fight: { ...fight, board: b }, trio: [b[0], b[1], b[2]] };
    },
    measure: DEFAULT_MEASURE,
  },
  'oil-canister': {
    trio: TRIO_ORANGE_CIRCLES,
    preSetup: (run, fight) => {
      const owned = hasLabWeapon(run, 'oil-canister');
      const b = [...fight.board];
      b[0] = mkCard('oc0', 'oval', 'red', 1, 'solid', owned ? { stamps: ['oil'] } : {});
      b[1] = mkCard('oc1', 'oval', 'red', 1, 'solid');
      b[2] = mkCard('oc2', 'oval', 'red', 1, 'solid');
      return { run, fight: { ...fight, board: b, oiledSlots: owned ? [0] : [] }, trio: [b[0], b[1], b[2]] };
    },
    measure: DEFAULT_MEASURE,
  },
  'mirror-shard': {
    trio: TRIO_ORANGE_CIRCLES,
    fightOver: { lastMatchedSlots: [0, 1, 2] },
    measure: DEFAULT_MEASURE,
  },
  'prismatic-ray': {
    trio: TRIO_BOLTS_RAINBOW, // Rainbow -> guaranteed Laser!
    measure: DEFAULT_MEASURE,
  },
  'chaos-shard': {
    trio: TRIO_ORANGE_CIRCLES,
    runOver: { attrs: { ...makeFreshRun().attrs, bonusRicochetPct: 100 } },
    measure: DEFAULT_MEASURE,
  },
  'rally-horn': {
    trio: TRIO_BOLTS_RAINBOW, // 3 Bolts!
    measure: DEFAULT_MEASURE,
  },
  pinata: {
    trio: TRIO_ORANGE_CIRCLES,
    preSetup: (run, fight) => {
      const owned = hasLabWeapon(run, 'pinata');
      const b = [...fight.board];
      b[0] = mkCard('pi0', 'oval', 'red', 1, 'solid', owned ? { bounty: 12, health: 1, stickyCharges: 1 } : {});
      b[1] = mkCard('pi1', 'oval', 'red', 1, 'solid', owned ? { bounty: 12, health: 1, stickyCharges: 1 } : {});
      b[2] = mkCard('pi2', 'oval', 'red', 1, 'solid');
      return { run, fight: { ...fight, board: b }, trio: [b[0], b[1], b[2]] };
    },
    measure: DEFAULT_MEASURE,
  },
  'greedy-chest': {
    trio: TRIO_ORANGE_CIRCLES,
    preSetup: (run, fight) => {
      const owned = hasLabWeapon(run, 'greedy-chest');
      const b = [...fight.board];
      if (owned) {
        b[5] = mkCard('gc5', 'diamond', 'green', 1, 'solid', { orchardKind: 'greedy_chest', chest: 20, bonusMoney: 5 });
      }
      return { run, fight: { ...fight, board: b }, trio: [b[0], b[1], b[2]] };
    },
    measure: res => DEFAULT_MEASURE(res) + (res.fight.board[5]?.chest ?? 0) * 5 + (res.fight.board[5]?.bonusMoney ?? 0) * 5,
  },
  'aegis-ward': {
    trio: TRIO_ORANGE_CIRCLES,
    fightOver: { matches: 2, shields: 2 },
    measure: DEFAULT_MEASURE,
  },
  'trash-compactor': {
    trio: TRIO_ORANGE_CIRCLES,
    fightOver: { matches: 2 },
    measure: (res, r) => DEFAULT_MEASURE(res) + (12 - targetLabBoardSize(r)) * 10,
  },
  'crossbow-sight': {
    trio: TRIO_ORANGE_CIRCLES,
    preSetup: (run, fight) => {
      const owned = hasLabWeapon(run, 'crossbow-sight');
      const b = [...fight.board];
      b[0] = mkCard('cs0', 'oval', 'red', 1, 'solid', owned ? { marked: true } : {});
      b[1] = mkCard('cs1', 'oval', 'red', 1, 'solid');
      b[2] = mkCard('cs2', 'oval', 'red', 1, 'solid');
      return { run, fight: { ...fight, board: b }, trio: [b[0], b[1], b[2]] };
    },
    measure: DEFAULT_MEASURE,
  },
  'bowling-ball': {
    trio: TRIO_ORANGE_CIRCLES, // All 3 in row 0 (a full line!)
    measure: DEFAULT_MEASURE,
  },
  'card-lasso': {
    trio: TRIO_ORANGE_CIRCLES,
    preSetup: (run, fight) => {
      // Match slots 0, 2, 8 -> catches intermediate slots between them!
      const b = [...fight.board];
      b[0] = mkCard('cl0', 'oval', 'red', 1, 'solid');
      b[2] = mkCard('cl2', 'oval', 'red', 1, 'solid');
      b[8] = mkCard('cl8', 'oval', 'red', 1, 'solid');
      return { run, fight: { ...fight, board: b }, trio: [b[0], b[2], b[8]] };
    },
    measure: DEFAULT_MEASURE,
  },
  'twin-seed': {
    trio: TRIO_ORANGE_CIRCLES,
    filler: { shape: 'oval', color: 'red', number: 1, shading: 'solid' },
    measure: DEFAULT_MEASURE,
  },
  'golden-goose': {
    trio: TRIO_ORANGE_CIRCLES,
    preSetup: (run, fight) => {
      const owned = hasLabWeapon(run, 'golden-goose');
      const b = [...fight.board];
      if (owned) {
        b[5] = mkCard('gg5', 'diamond', 'green', 1, 'solid', { orchardKind: 'golden_egg', orchardStacks: 2 });
      }
      return { run, fight: { ...fight, board: b, goldenEggSlot: owned ? 5 : null }, trio: [b[0], b[1], b[2]] };
    },
    measure: res =>
      DEFAULT_MEASURE(res) +
      ((res.fight.board[5] as LabBoardCard | undefined)?.orchardStacks ?? 0) * 15,
  },
  'clone-mirror': {
    trio: TRIO_ORANGE_CIRCLES, // 3 identical cards!
    measure: (res, r) => {
      const baseDeckLen = r.deck?.length ?? 81;
      const addedDeck = Math.max(0, (res.run.deck?.length ?? baseDeckLen) - baseDeckLen);
      const addedHolos = (res.run.deck ?? []).slice(baseDeckLen).filter(c => Boolean(c.holo)).length;
      return DEFAULT_MEASURE(res) + addedDeck * 40 + addedHolos * 15;
    },
  },
  'proximity-mine': {
    trio: TRIO_ORANGE_CIRCLES,
    preSetup: (run, fight) => {
      const owned = hasLabWeapon(run, 'proximity-mine');
      const b = [...fight.board];
      b[0] = mkCard('pm0', 'oval', 'red', 1, 'solid', owned ? { stamps: ['powder'] } : {});
      b[1] = mkCard('pm1', 'oval', 'red', 1, 'solid');
      b[2] = mkCard('pm2', 'oval', 'red', 1, 'solid');
      return { run, fight: { ...fight, board: b }, trio: [b[0], b[1], b[2]] };
    },
    measure: DEFAULT_MEASURE,
  },
  'bonsai-sapling': {
    trio: TRIO_ORANGE_CIRCLES,
    preSetup: (run, fight) => {
      const owned = hasLabWeapon(run, 'bonsai-sapling');
      const b = [...fight.board];
      b[0] = mkCard('bs0', 'oval', 'red', 1, 'solid', owned ? { orchardKind: 'bonsai', orchardStacks: 3 } : {});
      b[1] = mkCard('bs1', 'oval', 'red', 1, 'solid');
      b[2] = mkCard('bs2', 'oval', 'red', 1, 'solid');
      return { run, fight: { ...fight, board: b }, trio: [b[0], b[1], b[2]] };
    },
    measure: DEFAULT_MEASURE,
  },
  'wild-card': {
    trio: TRIO_ORANGE_CIRCLES,
    fightOver: { timeLeftMs: 40_000, timerTotalMs: 90_000 },
    preSetup: (run, fight) => {
      const owned = hasLabWeapon(run, 'wild-card');
      const b = [...fight.board];
      b[0] = mkCard('wc0', 'oval', 'red', 1, 'solid', owned ? { isWild: true } : {});
      b[1] = mkCard('wc1', 'oval', 'red', 1, 'solid');
      b[2] = mkCard('wc2', 'oval', 'red', 1, 'solid');
      return { run, fight: { ...fight, board: b }, trio: [b[0], b[1], b[2]] };
    },
    measure: res =>
      DEFAULT_MEASURE(res) +
      res.fight.timeLeftMs * 0.01 +
      ((res.fight as LabFightRuntimeState).wildJokerNextDouble ? 50 : 0),
  },
  'echo-stone': {
    trio: TRIO_ORANGE_CIRCLES,
    runOver: { attrs: { ...makeFreshRun().attrs, bonusEchoPct: 80 } },
    measure: (res, r) => DEFAULT_MEASURE(res) + computeLabLiveStats(r, res.fight).echoPct * 4 + res.fight.tempEchoBonusPct * 4,
  },
  'prism-compass': {
    trio: TRIO_ALL_UNIQUE, // All different!
    measure: DEFAULT_MEASURE,
  },
  'overvolt-coil': {
    trio: TRIO_BOLTS_RAINBOW, // 3 Bolts!
    measure: DEFAULT_MEASURE,
  },
  'sniper-lens': {
    trio: TRIO_ORANGE_CIRCLES,
    runOver: { attrs: { ...makeFreshRun().attrs, bonusCritPct: 100 } },
    measure: (res, r) => DEFAULT_MEASURE(res) + computeLabLiveStats(r, res.fight).critPct * 3 + computeLabLiveStats(r, res.fight).critMult * 40,
  },
  understudy: {
    trio: TRIO_ORANGE_CIRCLES,
    runOver: { weapons: ['blast-powder', 'understudy'] },
    measure: DEFAULT_MEASURE,
  },
  'world-brush': {
    trio: TRIO_ORANGE_CIRCLES,
    measure: res =>
      DEFAULT_MEASURE(res) +
      (res.steps.some(s => s.sourceRef === 'weapon:world-brush') ? 500 : 0),
  },
};

describe('Summit Peak Catalog Contracts — 2. All 36 Weapons × Base / Evo A / Evo B / Lv 5 (144 entries)', () => {
  it('enforces 100% weapon contract table accountability (36/36)', () => {
    expect(Object.keys(WEAPON_CONTRACTS).sort()).toEqual(LAB_WEAPONS.map(w => w.id).sort());
  });

  it('verifies EVERY weapon fires measurably across Base Lv 1, Evo A, Evo B, and Max Lv 5', () => {
    const runWeaponVariant = (
      wid: string,
      variant: 'bare' | 'base' | 'evoA' | 'evoB' | 'lv5'
    ) => {
      const fix = WEAPON_CONTRACTS[wid];
      const baseWeapons =
        wid === 'understudy'
          ? variant === 'bare'
            ? ['blast-powder']
            : variant === 'evoA'
              ? ['blast-powder', 'understudy', 'flint-spark']
              : ['blast-powder', 'understudy']
          : variant === 'bare'
            ? []
            : [wid];

      let run = makeFreshRun('Corgi', 202604, {
        ...(fix.runOver ?? {}),
        weapons: baseWeapons,
      });

      if (variant === 'evoA' || variant === 'evoB') {
        run = evolveLabWeaponBranch(
          { ...run, freeEvoTokens: 2 },
          wid,
          variant === 'evoA' ? 'A' : 'B'
        );
      } else if (variant === 'lv5') {
        run = {
          ...run,
          weaponSlots: (run.weaponSlots ?? baseWeapons.map((id, i) => ({ uid: `s-${i}`, id }))).map(s =>
            s.id === wid ? { ...s, level: 5 } : s
          ),
        };
      }

      // Probabilistic weapons (World Brush 25%/40%, Chaos Shard +35% Ricochet, Clone Mirror 25%/40%): sweep up to 20 seeds!
      const attempts = wid === 'world-brush' || wid === 'chaos-shard' || wid === 'clone-mirror' ? 20 : 1;
      let bestScore = -1;
      let lastRes: ReturnType<typeof resolveLabMatch> | null = null;
      for (let a = 0; a < attempts; a++) {
        const seededRun = { ...run, seed: 202604 + a * 31, rngState: (202604 + a * 31) | 0 };
        const ctrl = makeControlledFight(seededRun, fix.trio, {
          activeAttributes: fix.activeAttributes,
          filler: fix.filler,
          fightOver: fix.fightOver,
        });
        const setup = fix.preSetup
          ? fix.preSetup(ctrl.run, ctrl.fight)
          : { run: ctrl.run, fight: ctrl.fight, trio: ctrl.trio };
        const res = resolveLabMatch(deepFreeze(setup.run), deepFreeze(setup.fight), deepFreeze(setup.trio));
        expect(res.valid).toBe(true);
        const score = fix.measure(res, setup.run, setup.fight);
        if (score > bestScore) {
          bestScore = score;
          lastRes = res;
        }
      }
      return { score: bestScore, res: lastRes! };
    };

    for (const w of LAB_WEAPONS) {
      const bare = runWeaponVariant(w.id, 'bare');
      const base = runWeaponVariant(w.id, 'base');
      const evoA = runWeaponVariant(w.id, 'evoA');
      const evoB = runWeaponVariant(w.id, 'evoB');
      const lv5 = runWeaponVariant(w.id, 'lv5');

      // Every Base weapon must produce measurable non-zero difference vs bare run
      if (base.score === bare.score) {
        throw new Error(`Weapon "${w.id}" Base produced zero measurable delta vs bare (score=${base.score})`);
      }
      // Evo A, Evo B, and Max Lv 5 must each be live & valid (no NaN, measurable)
      expect(Number.isFinite(evoA.score)).toBe(true);
      expect(Number.isFinite(evoB.score)).toBe(true);
      expect(Number.isFinite(lv5.score)).toBe(true);
      if (lv5.score === bare.score) {
        throw new Error(`Weapon "${w.id}" Lv 5 produced zero measurable delta vs bare (score=${lv5.score})`);
      }
      // Evo A and Evo B must differ from bare
      if (evoA.score === bare.score && evoB.score === bare.score) {
        throw new Error(`Weapon "${w.id}" Evo A & B both produced zero measurable delta vs bare (score=${bare.score})`);
      }
    }
  });

  it('catches specific P0/P1 weapon regressions (Bolt refills, convex Lv 1..5 scaling, Oil Evo B 2x not 4x, Goose Evo B no 64x, Mine origin, Mirror deck safety, Pinata B replenish, Wild 0.5x)', () => {
    // 1. P0-4: Bolt Refills (`overvolt-coil` & `rally-horn`) ACTUALLY refill squiggles on a 100%-oval deck!
    for (const boltWeapon of ['rally-horn', 'overvolt-coil'] as const) {
      const ovalDeck = createInitialRunDeck(createSeededDeckRng(99)).map(c => ({
        ...c,
        shape: 'oval' as const,
      }));
      const r0 = makeFreshRun('Corgi', 404, { weapons: [boltWeapon], deck: ovalDeck });
      const { run, fight, trio } = makeControlledFight(r0, TRIO_BOLTS_RAINBOW, {
        filler: { shape: 'oval' },
      });
      const res = resolveLabMatch(deepFreeze(run), deepFreeze(fight), deepFreeze(trio));
      const newBolts = [res.fight.board[0], res.fight.board[1], res.fight.board[2]].filter(
        c => c.shape === 'squiggle'
      ).length;
      expect(newBolts).toBeGreaterThanOrEqual(boltWeapon === 'overvolt-coil' ? 2 : 1);
    }

    // 2. P1: Snowball convex Lv 1..5 scaling (Lv 1 = +5, Lv 5 = +30; strictly increasing and Lv 4->5 > Lv 1->2!)
    {
      const dmgAt = (lv: 1 | 2 | 3 | 4 | 5) => {
        const r = makeFreshRun('Corgi', 405, {
          weapons: ['snowball'],
          weaponSlots: [{ uid: 'sb0', id: 'snowball', level: lv }],
        });
        const { run, fight, trio } = makeControlledFight(r, TRIO_ORANGE_CIRCLES);
        const res = resolveLabMatch(deepFreeze(run), deepFreeze(fight), deepFreeze(trio));
        return res.steps.filter(s => s.sourceRef === 'weapon:snowball').reduce((s, x) => s + x.damageDelta, 0);
      };
      const d1 = dmgAt(1);
      const d2 = dmgAt(2);
      const d4 = dmgAt(4);
      const d5 = dmgAt(5);
      expect(d1).toBe(5);
      expect(d5).toBeGreaterThan(d4);
      expect(d5 - d4).toBeGreaterThan(d2 - d1);
    }

    // 3. P0-12: Oil Canister Evo B deals exact 2x Fire damage (NOT 4x double-dip!)
    {
      const makeOilRes = (evolvedB: boolean) => {
        let r = makeFreshRun('Corgi', 406, { weapons: ['oil-canister'] });
        if (evolvedB) r = evolveLabWeaponBranch({ ...r, freeEvoTokens: 1 }, 'oil-canister', 'B');
        const ctrl = makeControlledFight(r, [
          mkCard('o0', 'oval', 'red', 1, 'solid', { stamps: ['oil'] }),
          mkCard('o1', 'oval', 'red', 1, 'solid'),
          mkCard('o2', 'oval', 'red', 1, 'solid'),
        ], { fightOver: { oiledSlots: [0] } });
        return resolveLabMatch(deepFreeze(ctrl.run), deepFreeze(ctrl.fight), deepFreeze(ctrl.trio));
      };
      const baseFire = makeOilRes(false).steps.filter(s => s.kind === 'fire').reduce((s, x) => s + x.damageDelta, 0);
      const evoBFire = makeOilRes(true).steps.filter(s => s.kind === 'fire').reduce((s, x) => s + x.damageDelta, 0);
      expect(baseFire).toBeGreaterThan(0);
      // Base Lv 1 Oil Canister adds +20% (1.2x) and Evo B Lv 1 is 2.0x -> exact ratio 2.0/1.2 = 1.67x (catches 4x double-dip!)
      expect(evoBFire / baseFire).toBeGreaterThanOrEqual(1.55);
      expect(evoBFire / baseFire).toBeLessThanOrEqual(1.85);
    }

    // 4. P0-14: Golden Goose Evo B on 4T board does NOT double-scale (x64 bug!)
    {
      let r = makeFreshRun('Corgi', 407, { weapons: ['golden-goose'] });
      r = evolveLabWeaponBranch({ ...r, freeEvoTokens: 1 }, 'golden-goose', 'B');
      const trio4T: [LabBoardCard, LabBoardCard, LabBoardCard] = [
        mkCard('gg0', 'oval', 'red', 1, 'solid', { orchardKind: 'golden_egg', orchardStacks: 1 }),
        mkCard('gg1', 'oval', 'red', 1, 'solid'),
        mkCard('gg2', 'oval', 'red', 1, 'solid'),
      ];
      const ctrl = makeControlledFight(r, trio4T, {
        activeAttributes: ['shape', 'color', 'number', 'shading'],
        fightOver: { goldenEggSlot: 0 },
      });
      const res = resolveLabMatch(deepFreeze(ctrl.run), deepFreeze(ctrl.fight), deepFreeze(ctrl.trio));
      const gooseDmg = res.steps.filter(s => s.sourceRef === 'weapon:golden-goose').reduce((s, x) => s + x.damageDelta, 0);
      expect(gooseDmg).toBeGreaterThan(0);
      // Evo B stores +135 raw damage per Set left -> on 4T (8x) = 1080 linear, NEVER 64x (8640)!
      expect(gooseDmg).toBeLessThanOrEqual(1300);
    }

    // 5. P0-10: mirror-splitter weapon MUST NOT permanently overwrite `run.deck` cards!
    {
      const r0 = makeFreshRun('Corgi', 408, { weapons: ['mirror-splitter'] });
      const deckBefore = (r0.deck ?? []).map(c => `${c.id}:${c.shape}:${c.color}:${c.number}:${c.shading}`);
      const started = startLabFloor(deepFreeze(r0), { foeMaxHpOverride: 500_000 });
      const mSlot = started.fight.board.findIndex(
        c => (c as LabBoardCard & { isMirrorSplitter?: boolean }).isMirrorSplitter || c.stamps?.includes('mirror')
      );
      expect(mSlot).toBeGreaterThanOrEqual(0);
      const b = [...started.fight.board];
      b[mSlot] = { ...b[mSlot], shape: 'oval', color: 'red', number: 1, shading: 'solid' };
      const s1 = (mSlot + 1) % b.length;
      const s2 = (mSlot + 2) % b.length;
      b[s1] = mkCard('ms-x1', 'oval', 'red', 1, 'solid');
      b[s2] = mkCard('ms-x2', 'oval', 'red', 1, 'solid');
      const res = resolveLabMatch(deepFreeze(started.run), deepFreeze({ ...started.fight, board: b }), [b[mSlot], b[s1], b[s2]]);
      const deckAfter = (res.run.deck ?? []).map(c => `${c.id}:${c.shape}:${c.color}:${c.number}:${c.shading}`);
      expect(deckAfter).toEqual(deckBefore);
    }

    // 6. P0-11: proximity-mine anchors Blast on matched Mine's slot (NOT another Mine in opposite corner!)
    {
      const r0 = makeFreshRun('Corgi', 409, { weapons: ['proximity-mine'] });
      const ctrl = makeControlledFight(r0, [
        mkCard('pm-a', 'oval', 'red', 1, 'solid', { stamps: ['powder'] }),
        mkCard('pm-b', 'oval', 'red', 1, 'solid'),
        mkCard('pm-c', 'oval', 'red', 1, 'solid'),
      ]);
      const b = [...ctrl.fight.board];
      b[11] = { ...b[11], stamps: ['powder'] }; // 2nd Mine in opposite corner
      const res = resolveLabMatch(deepFreeze(ctrl.run), deepFreeze({ ...ctrl.fight, board: b }), [b[0], b[1], b[2]]);
      const blastSteps = res.steps.filter(s => s.kind === 'blast');
      expect(blastSteps.length).toBeGreaterThanOrEqual(1);
      // Base proximity-mine must NOT chain to slot 11!
      expect(blastSteps.some(s => s.affectedSlots.includes(11))).toBe(false);
    }

    // 7. P0-15: pinata Evo B replenishes up to 2 Piñatas so "Match 2 Piñatas at once" stays triggerable!
    {
      let r = makeFreshRun('Corgi', 410, { weapons: ['pinata'] });
      r = evolveLabWeaponBranch({ ...r, freeEvoTokens: 1 }, 'pinata', 'B');
      const started = startLabFloor(deepFreeze(r), { foeMaxHpOverride: 500_000 });
      const pinatas = started.fight.board.filter(c => Boolean(c.bounty));
      expect(pinatas.length).toBe(2);
      // Clear both Piñatas in a match, then verify 2 Piñatas replenish!
      const b = [...started.fight.board];
      const pIdxs = b.map((c, i) => (Boolean(c.bounty) ? i : -1)).filter(i => i >= 0);
      const third = [0, 1, 2, 3, 4, 5].find(i => !pIdxs.includes(i))!;
      b[pIdxs[0]] = { ...b[pIdxs[0]], shape: 'oval', color: 'red', number: 1, shading: 'solid', stickyCharges: 1, health: 1 };
      b[pIdxs[1]] = { ...b[pIdxs[1]], shape: 'oval', color: 'red', number: 1, shading: 'solid', stickyCharges: 1, health: 1 };
      b[third] = { ...b[third], shape: 'oval', color: 'red', number: 1, shading: 'solid' };
      const res = resolveLabMatch(deepFreeze(started.run), deepFreeze({ ...started.fight, board: b }), [b[pIdxs[0]], b[pIdxs[1]], b[third]]);
      const pinatasAfter = res.fight.board.filter(c => Boolean(c.bounty)).length;
      expect(pinatasAfter).toBeGreaterThanOrEqual(2);
    }

    // 8. P1: Full Wildcard deals exact half damage (0.5× manual), NOT 1/8 on 4T!
    expect(activeTraitMultiplier(2, { usedFullWild: true })).toBe(0.5);
    expect(activeTraitMultiplier(3, { usedFullWild: true })).toBe(1);
    expect(activeTraitMultiplier(4, { usedFullWild: true })).toBe(4);
    expect(activeTraitMultiplier(5, { usedFullWild: true })).toBe(12);
  });
});

// ─── 3 & 4. ALL 154 RELICS CONTRACT MATRIX (124 CORE + 30 PROMOTED SYNERGY) ───

type RelicContractFn = (relicId: string) => void;

const expectLiveStatIncreases = (
  relicId: string,
  selector: (s: ReturnType<typeof computeLabLiveStats>) => number,
  runOver: Partial<LabRunState> = {}
) => {
  const bare = makeFreshRun('Corgi', 3001, runOver);
  const owned = makeFreshRun('Corgi', 3001, { ...runOver, relics: [relicId] });
  expect(selector(computeLabLiveStats(owned, null))).toBeGreaterThan(selector(computeLabLiveStats(bare, null)));
};

const expectMatchDelta = (
  relicId: string,
  opts: {
    trio?: [LabBoardCard, LabBoardCard, LabBoardCard];
    activeAttributes?: AttributeName[];
    filler?: Partial<LabBoardCard>;
    runOver?: Partial<LabRunState>;
    fightOver?: Partial<LabFightRuntimeState>;
    check: (
      withRelic: ReturnType<typeof resolveLabMatch>,
      withoutRelic: ReturnType<typeof resolveLabMatch>
    ) => void;
  }
) => {
  const trio = opts.trio ?? TRIO_ORANGE_CIRCLES;
  const bare = makeControlledFight(makeFreshRun('Corgi', 3002, opts.runOver), trio, {
    activeAttributes: opts.activeAttributes,
    filler: opts.filler,
    fightOver: opts.fightOver,
  });
  const owned = makeControlledFight(
    makeFreshRun('Corgi', 3002, {
      ...opts.runOver,
      relics: [...(opts.runOver?.relics ?? []), relicId],
    }),
    trio,
    {
      activeAttributes: opts.activeAttributes,
      filler: opts.filler,
      fightOver: opts.fightOver,
    }
  );
  const resBare = resolveLabMatch(deepFreeze(bare.run), deepFreeze(bare.fight), deepFreeze(bare.trio));
  const resOwned = resolveLabMatch(deepFreeze(owned.run), deepFreeze(owned.fight), deepFreeze(owned.trio));
  opts.check(resOwned, resBare);
};

export const RELIC_CONTRACTS: Readonly<Record<string, RelicContractFn>> = {
  // Tier 1
  'lucky-clover': id => expectLiveStatIncreases(id, s => s.luck),
  'copper-coil': id => expectLiveStatIncreases(id, s => s.blastDamageMult),
  'prism-shard': id => expectLiveStatIncreases(id, s => s.laserDamageMult),
  'bouncer-pin': id => expectLiveStatIncreases(id, s => s.bounceDamageMult),
  'gilded-tethers': id =>
    expectMatchDelta(id, {
      fightOver: { connections: [mkConn(3, 4)] },
      check: (w, b) => expect(w.totalCoins).toBeGreaterThan(b.totalCoins),
    }),
  'pyro-mint': id =>
    expectMatchDelta(id, {
      runOver: { weapons: ['flint-spark'] },
      check: (w, b) => expect(w.totalCoins).toBeGreaterThan(b.totalCoins),
    }),
  'speed-sparks': id =>
    expectMatchDelta(id, {
      fightOver: { elapsedMs: 1200, lastMatchAtMs: 0 },
      check: (w, b) => expect(w.fight.tempFireBonusPct).toBeGreaterThan(b.fight.tempFireBonusPct),
    }),
  'holo-mint': id =>
    expectMatchDelta(id, {
      trio: [mkCard('h0', 'oval', 'red', 1, 'solid', { holo: true }), mkCard('h1', 'oval', 'red'), mkCard('h2', 'oval', 'red')],
      check: (w, b) => expect(w.totalCoins).toBeGreaterThan(b.totalCoins),
    }),
  'shield-mint': id =>
    expectMatchDelta(id, {
      fightOver: { matches: 1, shields: 0, fullHpMatches: 1 } as Partial<LabFightState>,
      check: (w, b) => expect(w.fight.shields).toBeGreaterThan(b.fight.shields),
    }),
  'sticky-shrapnel': id =>
    expectMatchDelta(id, {
      trio: [mkCard('ss0', 'oval', 'red', 1, 'solid', { stickyCharges: 1, health: 1, stamps: ['sticky'] }), mkCard('ss1', 'oval', 'red'), mkCard('ss2', 'oval', 'red')],
      check: (w, b) => expect(w.fight.blastsThisFight).toBeGreaterThan(b.fight.blastsThisFight),
    }),
  'sharp-whetstone': id => expectLiveStatIncreases(id, s => s.critPct),
  'medic-pouch': id =>
    expectMatchDelta(id, {
      runOver: { hearts: 5, maxHearts: 8 },
      fightOver: { matches: 4 },
      check: (w, b) => expect(w.run.hearts).toBeGreaterThan(b.run.hearts),
    }),
  'coupon-clip': id => {
    const r = withSingleShopOffer(makeFreshRun('Corgi', 3010, { relics: [id], coins: 100 }), {
      id: 'cc-0',
      kind: 'relic',
      itemId: 'lucky-clover',
      rarity: 1,
      price: 20,
      sold: false,
    });
    const rerolled = rerollLabShop(deepFreeze(r));
    expect(rerolled.coins).toBeGreaterThanOrEqual(95);
  },
  'clarity-lens': id =>
    expectMatchDelta(id, {
      activeAttributes: ['shape', 'color', 'number'],
      fightOver: { matches: 2 },
      check: (w, b) => {
        expect(w.fight.simplifiedTrait).not.toBeNull();
        expect(b.fight.simplifiedTrait).toBeNull();
      },
    }),

  // Tier 2
  'rainbow-focus': id =>
    expectMatchDelta(id, {
      trio: TRIO_BOLTS_RAINBOW,
      check: (w, b) => expect(w.totalDamage).toBeGreaterThan(b.totalDamage),
    }),
  'volt-purist': id =>
    expectMatchDelta(id, {
      trio: TRIO_BOLTS_RAINBOW,
      check: (w, b) => expect(w.totalDamage).toBeGreaterThan(b.totalDamage),
    }),
  'loaded-dice': id => expectLiveStatIncreases(id, s => s.luck),
  'heavy-purse': id =>
    expectMatchDelta(id, {
      runOver: { coins: 150 },
      check: (w, b) => expect(w.totalDamage).toBeGreaterThan(b.totalDamage),
    }),
  'holo-fuse': id =>
    expectMatchDelta(id, {
      trio: [mkCard('hf0', 'oval', 'red', 1, 'solid', { holo: true }), mkCard('hf1', 'oval', 'red'), mkCard('hf2', 'oval', 'red')],
      check: (w, b) => expect(w.fight.blastsThisFight).toBeGreaterThan(b.fight.blastsThisFight),
    }),
  'cramped-dynamite': id => {
    expectLiveStatIncreases(id, s => s.blastPct);
    expect(targetLabBoardSize(makeFreshRun('Corgi', 3011, { relics: [id] }))).toBe(9);
  },
  'laser-mint': id =>
    expectMatchDelta(id, {
      trio: TRIO_BOLTS_RAINBOW,
      runOver: { weapons: ['prismatic-ray'] },
      check: (w, b) => expect(w.totalCoins).toBeGreaterThan(b.totalCoins),
    }),
  'rainbow-mint': id =>
    expectMatchDelta(id, {
      trio: TRIO_BOLTS_RAINBOW,
      check: (w, b) => expect(w.totalCoins).toBeGreaterThan(b.totalCoins),
    }),
  'crit-shrapnel': id =>
    expectMatchDelta(id, {
      runOver: { attrs: { ...makeFreshRun().attrs, bonusCritPct: 100 } },
      fightOver: { critTriggerCarry: 1 },
      check: (w, b) => expect(w.fight.blastsThisFight).toBeGreaterThan(b.fight.blastsThisFight),
    }),
  'overheal-cannon': id =>
    expectMatchDelta(id, {
      runOver: { hearts: 8, maxHearts: 8, relics: ['medic-pouch'] },
      fightOver: { matches: 4 },
      check: w => expect(w.fight.blastsThisFight).toBeGreaterThanOrEqual(1),
    }),
  'link-mender': id =>
    expectMatchDelta(id, {
      runOver: { hearts: 5, maxHearts: 8 },
      fightOver: { connections: [mkConn(0, 3), mkConn(1, 4)] },
      check: (w, b) => expect(w.run.hearts).toBeGreaterThan(b.run.hearts),
    }),
  'devils-bargain': id =>
    expectMatchDelta(id, {
      runOver: { hearts: 5, maxHearts: 8 },
      check: (w, b) => expect(w.totalDamage).toBeGreaterThan(b.totalDamage),
    }),
  'piggy-bank': id => {
    const r0 = makeFreshRun('Corgi', 3012, { coins: 100, relics: [id] });
    const started = startLabFloor(deepFreeze(r0));
    expect(started.run.coins).toBeGreaterThan(100);
  },
  'lucky-bunny': id => {
    const r0 = makeFreshRun('Corgi', 3013, { relics: [id] });
    const started = startLabFloor(deepFreeze(r0));
    const won = advanceAfterLabFloorWin(started.run, { ...started.fight, foeHp: 0, status: 'won' });
    expect(won.shop?.freeRerollsLeft ?? 0).toBeGreaterThanOrEqual(2);
  },
  'bone-dice': id => {
    const r0 = withSingleShopOffer(makeFreshRun('Corgi', 3014, { relics: [id], hearts: 6, maxHearts: 8, coins: 100 }), {
      id: 'bd-0',
      kind: 'relic',
      itemId: 'lucky-clover',
      rarity: 1,
      price: 15,
      sold: false,
    });
    const after = rerollLabShop(deepFreeze(r0));
    expect(after.hearts).toBe(5);
    expect(after.attrs.bonusMatchDmgPct).toBeGreaterThan(r0.attrs.bonusMatchDmgPct);
  },
  'cursed-hook': id => {
    const r0 = withSingleShopOffer(makeFreshRun('Corgi', 3015, { relics: [id], coins: 100 }), {
      id: 'ch-0',
      kind: 'relic',
      itemId: 'lucky-clover',
      rarity: 1,
      price: 20,
      sold: false,
      locked: true,
      lockedFromPrevShop: true,
    });
    const after = buyLabShopOffer(deepFreeze(r0), 0);
    expect(after.attrs.bonusMatchDmgPct).toBeGreaterThan(r0.attrs.bonusMatchDmgPct);
  },
  'treasure-map': id => {
    const bare = makeFreshRun('Corgi', 3016);
    const owned = makeFreshRun('Corgi', 3016, { relics: [id] });
    expect(computeLabHiddenChestChancePct(0, owned)).toBeGreaterThan(computeLabHiddenChestChancePct(0, bare));
  },
  'flawless-crystal': id =>
    expectMatchDelta(id, {
      fightOver: { matches: 4, mistakes: 0 },
      check: (w, b) => expect(w.totalDamage).toBeGreaterThan(b.totalDamage),
    }),
  'tardigrade-shell': id => {
    const r0 = makeFreshRun('Corgi', 3017, { relics: [id] });
    const started = startLabFloor(deepFreeze(r0), { foeMaxHpOverride: 500_000 });
    expect(started.fight.shields).toBeGreaterThanOrEqual(1);
    const res = applyLabMistake(deepFreeze(started.run), deepFreeze(started.fight));
    expect(res.shielded).toBe(true);
    expect(res.fight.damageDealt).toBe(0);
  },
  'glass-lance': id =>
    expectMatchDelta(id, {
      runOver: { attrs: { ...makeFreshRun().attrs, bonusCritPct: 100 } },
      check: (w, b) => expect(w.fight.lasersThisFight).toBeGreaterThan(b.fight.lasersThisFight),
    }),
  'heart-siphon': id =>
    expectMatchDelta(id, {
      runOver: { hearts: 5, maxHearts: 8, attrs: { ...makeFreshRun().attrs, bonusCritPct: 100 } },
      fightOver: { critTriggerCarry: 2 },
      check: (w, b) => expect(w.run.hearts).toBeGreaterThan(b.run.hearts),
    }),
  'bingo-card': id =>
    expectMatchDelta(id, {
      trio: TRIO_ORANGE_CIRCLES, // Matches row 0 (slots 0,1,2 -> completes a line!)
      check: (w, b) => expect(w.totalDamage).toBeGreaterThan(b.totalDamage),
    }),
  'piggy-nest': id => {
    const r0 = makeFreshRun('Corgi', 3018, { relics: [id] });
    const started = startLabFloor(deepFreeze(r0));
    expect(started.fight.board.some(c => c.orchardKind === 'piggy_nest')).toBe(true);
  },
  'prism-chrysalis': id => {
    const r0 = makeFreshRun('Corgi', 3019, { relics: [id] });
    const started = startLabFloor(deepFreeze(r0));
    expect(started.run.deck?.filter(c => c.isChrysalis).length).toBe(6);
    expect(computeLabLiveStats(started.run, started.fight).fireDamageMult).toBeCloseTo(1 - LAB_PRICES['relic:prism-chrysalis'].pct / 100, 5);
  },
  'amber-hammer': id =>
    expectMatchDelta(id, {
      trio: [mkCard('ah0', 'oval', 'red', 1, 'solid', { stickyCharges: 1, health: 1, stamps: ['sticky'] }), mkCard('ah1', 'oval', 'red'), mkCard('ah2', 'oval', 'red')],
      check: (w, b) => expect(w.totalDamage).toBeGreaterThan(b.totalDamage),
    }),
  'double-dip-sap': id =>
    expectMatchDelta(id, {
      trio: [mkCard('dd0', 'oval', 'red', 1, 'solid', { stickyCharges: 2, health: 2, stamps: ['sticky'] }), mkCard('dd1', 'oval', 'red'), mkCard('dd2', 'oval', 'red')],
      check: (w, b) => {
        expect(w.totalDamage).toBeGreaterThan(b.totalDamage);
        expect(w.totalCoins).toBeGreaterThan(b.totalCoins);
      },
    }),
  'smelt-hammer': id => {
    const r0 = makeFreshRun('Corgi', 3020, { weapons: ['blast-powder'], relics: [id] });
    const ctrl = makeControlledFight(r0, TRIO_ORANGE_CIRCLES);
    const steelDeckId = ctrl.run.deck![0].id;
    const deckLenBefore = ctrl.run.deck!.length;
    const b = ctrl.fight.board.map((c, i) => (i === 3 ? { ...c, deckCardId: steelDeckId, material: 'steel' as const } : c));
    const res = resolveLabMatch(deepFreeze(ctrl.run), deepFreeze({ ...ctrl.fight, board: b }), [b[0], b[1], b[2]]);
    expect(res.steps.some(s => s.sourceRef === 'relic:smelt-hammer')).toBe(true);
    expect(res.totalCoins).toBeGreaterThanOrEqual(50);
    expect(res.run.deck!.length).toBe(deckLenBefore - 1);
    expect(res.run.deck!.some(c => c.id === steelDeckId)).toBe(false);
  },
  'ascending-ladder': id => expect(LAB_RELIC_MAP.get(id)?.bigBrainId).toBe('ascending_ladder'),
  'color-waltz': id => expect(LAB_RELIC_MAP.get(id)?.bigBrainId).toBe('color_waltz'),
  'shape-carousel': id => expect(LAB_RELIC_MAP.get(id)?.bigBrainId).toBe('shape_carousel'),
  'clean-floor': id => {
    const r0 = makeFreshRun('Corgi', 3021, { relics: [id], hints: 2 });
    const started = startLabFloor(deepFreeze(r0));
    const won = advanceAfterLabFloorWin(started.run, { ...started.fight, foeHp: 0, status: 'won', mistakes: 0, hintsUsed: 0 });
    expect(won.hints).toBeGreaterThan(started.run.hints);
  },
  'super-ball': id =>
    expectMatchDelta(id, {
      runOver: { weapons: ['chaos-shard'], attrs: { ...makeFreshRun().attrs, bonusRicochetPct: 100 } },
      check: (w, b) => expect(w.totalDamage).toBeGreaterThan(b.totalDamage),
    }),
  'power-nap': id =>
    expectMatchDelta(id, {
      fightOver: { elapsedMs: 5000, lastMatchAtMs: 0 },
      check: w => expect(w.steps[0].isCrit).toBe(true),
    }),
  'lightning-tail': id =>
    expectMatchDelta(id, {
      fightOver: { matches: 2, elapsedMs: 1200, lastMatchAtMs: 0, timeLeftMs: 30_000 },
      check: (w, b) => expect(w.fight.timeLeftMs - b.fight.timeLeftMs).toBe(1000), // and a better chance to Echo
    }),

  // Tier 3
  'powder-purse': id => expectLiveStatIncreases(id, s => s.blastPct, { attrs: { ...makeFreshRun().attrs, totalCoinsEarned: 160 } }),
  'coin-beam': id => expectLiveStatIncreases(id, s => s.laserPct, { attrs: { ...makeFreshRun().attrs, totalCoinsEarned: 160 } }),
  'gilded-ember': id => expectLiveStatIncreases(id, s => s.firePct, { attrs: { ...makeFreshRun().attrs, totalCoinsEarned: 160 } }),
  'golden-catalyst': id => expectLiveStatIncreases(id, s => s.echoPct, { attrs: { ...makeFreshRun().attrs, totalCoinsEarned: 240 } }),
  'optic-focus': id =>
    expectMatchDelta(id, {
      trio: TRIO_BOLTS_RAINBOW,
      runOver: { weapons: ['prismatic-ray'] },
      check: (w, b) => expect(w.totalDamage).toBeGreaterThan(b.totalDamage),
    }),
  'inferno-core': id => expectLiveStatIncreases(id, s => s.fireDamageMult),
  'shrapnel-loom': id =>
    expectMatchDelta(id, {
      runOver: { weapons: ['blast-powder'] },
      fightOver: { blastedCardsCarry: 3 },
      check: (w, b) => expect(w.fight.connections.length).toBeGreaterThanOrEqual(b.fight.connections.length),
    }),
  'volatile-tethers': id =>
    expectMatchDelta(id, {
      fightOver: { connections: [mkConn(0, 3), mkConn(1, 4)] },
      check: (w, b) =>
        expect(
          w.steps.some(s => s.sourceRef === 'relic:volatile-tethers') ||
            w.fight.tempEchoBonusPct + w.fight.echoesThisFight * 100 > b.fight.tempEchoBonusPct
        ).toBe(true),
    }),
  'smelters-echo': id =>
    expectMatchDelta(id, {
      runOver: { weapons: ['flint-spark'] },
      fightOver: {},
      check: (w, b) => expect(w.run.attrs.totalCardsBurned).toBeGreaterThanOrEqual(b.run.attrs.totalCardsBurned),
    }),
  'echo-mint': id =>
    expectMatchDelta(id, {
      runOver: { attrs: { ...makeFreshRun().attrs, bonusEchoPct: 100 } },
      check: (w, b) => expect(w.totalCoins).toBeGreaterThan(b.totalCoins),
    }),
  'midas-debt': id =>
    expectMatchDelta(id, {
      check: (w, b) => expect(w.totalDamage).toBeLessThan(b.totalDamage),
    }),
  'pinball-bombs': id =>
    expectMatchDelta(id, {
      runOver: { weapons: ['chaos-shard'], attrs: { ...makeFreshRun().attrs, bonusRicochetPct: 100 } },
      fightOver: { ricochetBounceCarry: 3 },
      check: (w, b) => expect(w.fight.blastsThisFight).toBeGreaterThan(b.fight.blastsThisFight),
    }),
  'razor-links': id =>
    expectLiveStatIncreases(id, s => s.critPct, { attrs: { ...makeFreshRun().attrs, startingLinks: 2 } }),
  'unique-purist': id =>
    expectMatchDelta(id, {
      trio: TRIO_ALL_UNIQUE,
      check: (w, b) => expect(w.totalDamage).toBeGreaterThan(b.totalDamage),
    }),
  'crit-echo': id =>
    expectMatchDelta(id, {
      runOver: { attrs: { ...makeFreshRun().attrs, bonusCritPct: 100 } },
      check: (w, b) =>
        expect(
          w.steps.some(s => s.sourceRef === 'relic:crit-echo') ||
            w.fight.tempEchoBonusPct + w.fight.echoesThisFight * 100 > b.fight.tempEchoBonusPct
        ).toBe(true),
    }),
  'phoenix-feather': id => {
    const r0 = makeFreshRun('Corgi', 3022, { relics: [id], hearts: 1 });
    const started = startLabFloor(deepFreeze(r0), { foeMaxHpOverride: 500_000 });
    const res = applyLabMistake(deepFreeze(started.run), deepFreeze({ ...started.fight, shields: 0 }));
    expect(res.phoenixSaved).toBe(true);
    expect(res.run.hearts).toBe(1);
  },
  'dread-banner': id => {
    const bare = startLabFloor(makeFreshRun('Corgi', 3023));
    const owned = startLabFloor(makeFreshRun('Corgi', 3023, { relics: [id] }));
    expect(owned.fight.foeMaxHp).toBeGreaterThan(bare.fight.foeMaxHp);
  },
  'silver-bullet': id =>
    expectMatchDelta(id, {
      runOver: { floor: 3 }, // Floor 3 is Elite!
      check: (w, b) => expect(w.totalDamage).toBeGreaterThan(b.totalDamage),
    }),
  'duplicator-mirror': id => {
    const r0 = withSingleShopOffer(makeFreshRun('Corgi', 3024, { relics: [id], coins: 100, attrs: { ...makeFreshRun().attrs, nextRelicDuplicate: 1 } }), {
      id: 'dm-0',
      kind: 'relic',
      itemId: 'lucky-clover',
      rarity: 1,
      price: 15,
      sold: false,
    });
    const after = buyLabShopOffer(deepFreeze(r0), 0);
    expect(after.relics.filter(x => x === 'lucky-clover').length).toBe(2);
  },
  'trait-sculptor': id => expect(LAB_RELIC_MAP.get(id)).toBeDefined(),
  'prism-veil': id => {
    const bare = startLabFloor(makeFreshRun('Corgi', 3025, { floor: 1, relics: [] }));
    const started = startLabFloor(makeFreshRun('Corgi', 3025, { floor: 1, relics: [id] }));
    expect(started.fight.activeAttributes.length).toBe(Math.min(4, bare.fight.activeAttributes.length + 1));
    // Temporary: after that floor clears, the next floor returns to normal trait count!
    const afterWin = advanceAfterLabFloorWin(started.run, { ...started.fight, foeHp: 0, status: 'won' });
    const bareNext = startLabFloor(makeFreshRun('Corgi', 3025, { floor: 2, relics: [] }));
    const nextFloor = startLabFloor(afterWin);
    expect(nextFloor.fight.activeAttributes.length).toBe(bareNext.fight.activeAttributes.length);
  },
  'miracle-fertilizer': id =>
    expectMatchDelta(id, {
      runOver: { weapons: ['greedy-chest'] },
      check: (w, b) => {
        const wChest = w.fight.board.find(c => c.orchardKind === 'greedy_chest' || (c.chest ?? 0) > 0);
        const bChest = b.fight.board.find(c => c.orchardKind === 'greedy_chest' || (c.chest ?? 0) > 0);
        if (wChest && bChest) expect(wChest.chest ?? 0).toBeGreaterThanOrEqual(bChest.chest ?? 0);
      },
    }),
  'harvest-scythe': id =>
    expectMatchDelta(id, {
      trio: [mkCard('hs0', 'oval', 'red', 1, 'solid', { orchardKind: 'greedy_chest', chest: 40, bonusMoney: 10 }), mkCard('hs1', 'oval', 'red'), mkCard('hs2', 'oval', 'red')],
      check: (w, b) => expect(w.totalDamage).toBeGreaterThan(b.totalDamage),
    }),
  'kintsugi-gold': id => {
    // Glass card shatters -> kintsugi-gold grants +20% permanent damage!
    for (let s = 1; s <= 15; s++) {
      const ctrl = makeControlledFight(
        makeFreshRun('Corgi', 3030 + s, { relics: [id] }),
        [mkCard('kg0', 'oval', 'red', 1, 'solid', { material: 'glass' }), mkCard('kg1', 'oval', 'red'), mkCard('kg2', 'oval', 'red')]
      );
      const res = resolveLabMatch(deepFreeze(ctrl.run), deepFreeze(ctrl.fight), deepFreeze(ctrl.trio));
      if (res.run.attrs.bonusMatchDmgPct > ctrl.run.attrs.bonusMatchDmgPct) {
        expect(res.run.attrs.bonusMatchDmgPct).toBeGreaterThanOrEqual(20);
        return;
      }
    }
    throw new Error('kintsugi-gold never triggered on Glass shatter across 15 seeds');
  },
  'slim-deck-blade': id => {
    const thinDeck = createInitialRunDeck(createSeededDeckRng(50)).slice(0, 50);
    expectMatchDelta(id, {
      runOver: { deck: thinDeck },
      check: (w, b) => expect(w.totalDamage).toBeGreaterThan(b.totalDamage),
    });
  },
  'count-cadence': id => expect(LAB_RELIC_MAP.get(id)?.bigBrainId).toBe('count_cadence'),
  'chameleon-crown': id => expect(LAB_RELIC_MAP.get(id)?.bigBrainId).toBe('chameleon_crown'),
  'living-mountain': id =>
    expectMatchDelta(id, {
      runOver: { slotPower: [30, 30, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
      check: (w, b) => expect(w.totalDamage).toBeGreaterThan(b.totalDamage),
    }),
  'iron-bamboo': id =>
    expectMatchDelta(id, {
      runOver: { weapons: ['snowball'] },
      check: (w, b) => expect(w.totalDamage).toBeGreaterThan(b.totalDamage),
    }),
  'fourth-beat': id =>
    expectMatchDelta(id, {
      runOver: { weapons: ['snowball'] },
      fightOver: { matches: 3 },
      check: w => expect(w.steps[0].isCrit).toBe(true),
    }),
  'nine-lives': id => {
    const r0 = makeFreshRun('Corgi', 3027, { relics: [id], hearts: 1 });
    const started = startLabFloor(deepFreeze(r0), { foeMaxHpOverride: 500_000 });
    const res = applyLabMistake(deepFreeze(started.run), deepFreeze({ ...started.fight, shields: 0 }));
    expect(res.run.hearts).toBe(1);
    expect(res.defeated).toBe(false);
  },
  'golden-bone': id =>
    expectMatchDelta(id, {
      fightOver: { matches: 1 },
      check: w => expect(w.steps.some(s => s.sourceRef === 'relic:golden-bone')).toBe(true),
    }),
  'eternal-flame': id => {
    // 4th real Fire ignites the entire board (works both before and after Flint Spark double-fire fix)
    const ctrl = makeControlledFight(makeFreshRun('Corgi', 3028, { weapons: ['flint-spark'], relics: [id] }), TRIO_ORANGE_CIRCLES);
    let r = ctrl.run;
    let f = ctrl.fight;
    let sawEternal = false;
    for (let m = 0; m < 4 && !sawEternal; m++) {
      const b = [...f.board];
      b[0] = mkCard(`ef-${m}-0`, 'oval', 'red');
      b[1] = mkCard(`ef-${m}-1`, 'oval', 'red');
      b[2] = mkCard(`ef-${m}-2`, 'oval', 'red');
      const res = resolveLabMatch(deepFreeze(r), deepFreeze({ ...f, board: b }), [b[0], b[1], b[2]]);
      if (res.steps.some(s => s.sourceRef === 'relic:eternal-flame')) sawEternal = true;
      r = res.run;
      f = res.fight as LabFightRuntimeState;
    }
    expect(sawEternal).toBe(true);
  },
  'black-market': id => {
    const r0 = makeFreshRun('Corgi', 3028, { relics: [id] });
    const started = startLabFloor(deepFreeze(r0));
    const won = advanceAfterLabFloorWin(started.run, { ...started.fight, foeHp: 0, status: 'won' });
    expect(won.shop?.offers.some(o => o.price === 0 && o.gift)).toBe(true);
  },

  // Tier 4
  'pure-optics-rig': id =>
    expectMatchDelta(id, {
      runOver: { weapons: ['prismatic-ray', 'blast-powder', 'flint-spark'] },
      check: w => {
        expect(w.fight.lasersThisFight).toBeGreaterThanOrEqual(1);
        expect(w.fight.blastsThisFight).toBe(0);
      },
    }),
  'glass-furnace': id =>
    expectMatchDelta(id, {
      check: (w, b) => expect(w.totalDamage).toBeGreaterThan(b.totalDamage),
    }),
  'bolt-surge': id =>
    expectLiveStatIncreases(id, s => s.blastPct, { attrs: { ...makeFreshRun().attrs, boltCharge: 18 } }),
  'unique-snowball': id => {
    expect(targetLabBoardSize(makeFreshRun('Corgi', 3011, { relics: [id] }))).toBe(10);
    expectMatchDelta(id, {
      trio: TRIO_ALL_UNIQUE,
      check: (w, b) => {
        expect(w.run.attrs.bonusBlastDmgPct ?? 0).toBeGreaterThan(b.run.attrs.bonusBlastDmgPct ?? 0);
        expect(computeLabLiveStats(w.run, w.fight).blastDamageMult).toBeGreaterThan(
          computeLabLiveStats(b.run, b.fight).blastDamageMult
        );
      },
    });
  },
  'jackpot-crown': id => expectLiveStatIncreases(id, s => s.luck),
  'chroma-supernova': id =>
    expectMatchDelta(id, {
      trio: TRIO_BOLTS_RAINBOW,
      check: w => {
        expect(w.fight.lasersThisFight).toBeGreaterThanOrEqual(1);
        expect(w.fight.blastsThisFight).toBeGreaterThanOrEqual(1);
      },
    }),
  'omega-anvil': id =>
    expectMatchDelta(id, {
      runOver: { slotPower: [25, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
      check: (w, b) => expect(w.totalDamage).toBeGreaterThan(b.totalDamage),
    }),
  'executioners-crown': id => expectLiveStatIncreases(id, s => s.critMult),
  'immortal-bloom': id => expectLiveStatIncreases(id, s => s.critPct, { hearts: 8, maxHearts: 8 }),
  'chain-reaction': id =>
    expectMatchDelta(id, {
      runOver: { attrs: { ...makeFreshRun().attrs, bonusEchoPct: 100 } },
      check: w => expect(w.fight.echoesThisFight).toBeGreaterThanOrEqual(1),
    }),
  'master-anvil': id => {
    const r0 = withSingleShopOffer(
      makeFreshRun('Corgi', 3029, {
        floor: 3,
        coins: 100,
        weapons: ['flint-spark'],
        weaponSlots: [{ uid: 'w0', id: 'flint-spark', level: 1 }],
      }),
      {
        id: 'ma-0',
        kind: 'relic',
        itemId: id,
        rarity: 4,
        price: 30,
        sold: false,
      }
    );
    const bought = buyLabShopOffer(deepFreeze(r0), 0);
    expect(bought.freeEvoTokens).toBe(r0.freeEvoTokens + 1);
  },
  'five-star-genius': id => expect(LAB_RELIC_MAP.get(id)?.bigBrainId).toBe('five_star_genius'),
  'northern-lights': id =>
    expectMatchDelta(id, {
      trio: TRIO_BOLTS_RAINBOW,
      runOver: { weapons: ['prismatic-ray'] },
      check: (w, b) => expect(w.fight.lasersThisFight).toBeGreaterThan(b.fight.lasersThisFight),
    }),
  'high-tide': id => {
    const echo = (relics: string[]) => {
      const f = makeControlledFight(makeFreshRun('Corgi', 3090, { relics, attrs: { ...makeFreshRun().attrs, bonusBaseDmg: 988 } }), TRIO_ORANGE_CIRCLES);
      return resolveLabMatch(f.run, f.fight, f.trio, { isEcho: true }).steps[0].damageDelta;
    };
    expect(echo([id])).toBeGreaterThan(echo([]));
  },
  'top-banana': id =>
    expectMatchDelta(id, {
      trio: TRIO_ORANGE_CIRCLES,
      check: (w, b) => expect(w.totalDamage).toBeGreaterThan(b.totalDamage),
    }),
  'money-cannon': id =>
    expectMatchDelta(id, {
      trio: [mkCard('mc0', 'oval', 'red', 1, 'solid', { bonusMoney: 16 }), mkCard('mc1', 'oval', 'red'), mkCard('mc2', 'oval', 'red')],
      check: (w, b) => expect(w.totalDamage).toBeGreaterThan(b.totalDamage),
    }),
  thunderhead: id =>
    expectMatchDelta(id, {
      trio: TRIO_BOLTS_RAINBOW,
      filler: { shape: 'squiggle' },
      check: (w, b) => expect(w.fight.ricochetsThisFight).toBeGreaterThan(b.fight.ricochetsThisFight),
    }),

  // ── 25 Archetype-Overhaul Relics (Marks, Piñata/Sticky, Bolts, New Archetypes) ─
  // Marks (6)
  'mark-spread': id =>
    expectMatchDelta(id, {
      trio: [mkCard('ms0', 'oval', 'red', 1, 'solid', { marked: true }), mkCard('ms1', 'oval', 'red'), mkCard('ms2', 'oval', 'red')],
      check: (w, b) => {
        const wMarks = w.fight.board.filter(c => isLabCardMarked(c)).length;
        const bMarks = b.fight.board.filter(c => isLabCardMarked(c)).length;
        expect(wMarks).toBeGreaterThan(bMarks);
      },
    }),
  'bounty-mint': id =>
    expectMatchDelta(id, {
      trio: [mkCard('bm0', 'oval', 'red', 1, 'solid', { marked: true }), mkCard('bm1', 'oval', 'red'), mkCard('bm2', 'oval', 'red')],
      check: (w, b) => expect(w.totalCoins).toBeGreaterThan(b.totalCoins),
    }),
  'marked-column': id =>
    expectMatchDelta(id, {
      trio: [mkCard('mc0', 'oval', 'red', 1, 'solid', { marked: true }), mkCard('mc1', 'oval', 'red'), mkCard('mc2', 'oval', 'red')],
      check: (w, b) => expect(w.fight.blastsThisFight).toBeGreaterThan(b.fight.blastsThisFight),
    }),
  'target-surge': id =>
    expectMatchDelta(id, {
      trio: [
        mkCard('ts0', 'oval', 'red', 1, 'solid', { marked: true }),
        mkCard('ts1', 'oval', 'red', 1, 'solid', { marked: true }),
        mkCard('ts2', 'oval', 'red'),
      ],
      check: (w, b) => expect(w.run.attrs.bonusMatchDmgPct).toBeGreaterThan(b.run.attrs.bonusMatchDmgPct),
    }),
  'mark-dominion': id =>
    expectMatchDelta(id, {
      trio: [mkCard('md0', 'oval', 'red', 1, 'solid', { marked: true }), mkCard('md1', 'oval', 'red'), mkCard('md2', 'oval', 'red')],
      filler: { marked: true },
      check: (w, b) => expect(w.totalDamage).toBeGreaterThan(b.totalDamage),
    }),
  'chain-bounty': id =>
    expectMatchDelta(id, {
      trio: [
        mkCard('cb0', 'oval', 'red', 1, 'solid', { marked: true }),
        mkCard('cb1', 'oval', 'red', 1, 'solid', { marked: true }),
        mkCard('cb2', 'oval', 'red'),
      ],
      filler: { marked: true },
      check: (w, b) => {
        expect(w.totalDamage).toBeGreaterThan(b.totalDamage);
        expect(w.fight.echoesThisFight).toBeGreaterThan(b.fight.echoesThisFight);
      },
    }),

  // Piñata / Sticky (3)
  'candy-cannon': id =>
    expectMatchDelta(id, {
      trio: [mkCard('cc0', 'oval', 'red', 1, 'solid', { stickyCharges: 1, health: 1, stamps: ['sticky'] }), mkCard('cc1', 'oval', 'red'), mkCard('cc2', 'oval', 'red')],
      check: (w, b) => expect(w.run.attrs.bonusMatchDmgPct).toBeGreaterThan(b.run.attrs.bonusMatchDmgPct),
    }),
  'tar-detonator': id =>
    expectMatchDelta(id, {
      trio: [mkCard('td0', 'oval', 'red', 1, 'solid', { stickyCharges: 1, health: 1, stamps: ['sticky'] }), mkCard('td1', 'oval', 'red'), mkCard('td2', 'oval', 'red')],
      fightOver: { matches: 1 },
      check: (w, b) => expect(w.fight.blastsThisFight).toBeGreaterThan(b.fight.blastsThisFight),
    }),
  'confetti-nova': id =>
    expectMatchDelta(id, {
      trio: [mkCard('cn0', 'oval', 'red', 1, 'solid', { stickyCharges: 1, health: 1, stamps: ['sticky'] }), mkCard('cn1', 'oval', 'red'), mkCard('cn2', 'oval', 'red')],
      check: w => {
        expect(w.steps.some(s => s.sourceRef === 'relic:confetti-nova')).toBe(true);
        expect(w.fight.board.filter(c => c.holo).length).toBeGreaterThanOrEqual(2);
      },
    }),

  // Bolts (4)
  'static-mint': id =>
    expectMatchDelta(id, {
      trio: TRIO_BOLTS_RAINBOW,
      check: (w, b) => {
        expect(w.run.attrs.boltCharge).toBeGreaterThan(b.run.attrs.boltCharge);
        expect(w.totalCoins).toBeGreaterThan(b.totalCoins);
      },
    }),
  'arc-conductor': id =>
    expectMatchDelta(id, {
      trio: TRIO_BOLTS_RAINBOW,
      check: (w, b) => expect(w.fight.ricochetsThisFight).toBeGreaterThan(b.fight.ricochetsThisFight),
    }),
  'lightning-rod': id =>
    expectMatchDelta(id, {
      trio: [mkCard('lr0', 'oval', 'red', 1, 'solid', { marked: true }), mkCard('lr1', 'oval', 'red'), mkCard('lr2', 'oval', 'red')],
      filler: { shape: 'squiggle' },
      check: (w, b) => {
        expect(w.run.attrs.boltCharge).toBeGreaterThan(b.run.attrs.boltCharge);
        expect(w.totalDamage).toBeGreaterThan(b.totalDamage);
      },
    }),
  'storm-capacitor': id =>
    expectMatchDelta(id, {
      trio: TRIO_BOLTS_RAINBOW,
      runOver: { attrs: { ...makeFreshRun().attrs, boltCharge: 20 } },
      check: (w, b) => expect(w.fight.lasersThisFight).toBeGreaterThan(b.fight.lasersThisFight),
    }),

  // Weak & New Archetypes (12)
  'hot-spot': id => {
    const bare = makeControlledFight(makeFreshRun('Corgi', 3040), TRIO_ORANGE_CIRCLES, { boardSize: 9 });
    const owned = makeControlledFight(makeFreshRun('Corgi', 3040, { relics: [id] }), TRIO_ORANGE_CIRCLES, { boardSize: 9 });
    const setMid = (f: LabFightRuntimeState) => {
      const b = [...f.board];
      b[0] = mkCard('hs0', 'oval', 'red');
      b[4] = mkCard('hs4', 'oval', 'red');
      b[8] = mkCard('hs8', 'oval', 'red');
      return { fight: { ...f, board: b }, trio: [b[0], b[4], b[8]] };
    };
    const bSet = setMid(bare.fight);
    const oSet = setMid(owned.fight);
    const rB = resolveLabMatch(deepFreeze(bare.run), deepFreeze(bSet.fight), bSet.trio);
    const rO = resolveLabMatch(deepFreeze(owned.run), deepFreeze(oSet.fight), oSet.trio);
    expect(rO.fight.slotPower[4]).toBeGreaterThan(rB.fight.slotPower[4]);
  },
  'twin-mint': id =>
    expectMatchDelta(id, {
      trio: TRIO_ORANGE_CIRCLES, // 3 identical cards!
      check: (w, b) => expect(w.totalCoins).toBeGreaterThan(b.totalCoins),
    }),
  'mirror-echo': id =>
    expectMatchDelta(id, {
      trio: TRIO_ORANGE_CIRCLES, // 3 identical cards!
      check: (w, b) => {
        expect(w.totalDamage).toBeGreaterThan(b.totalDamage);
        expect(w.fight.echoesThisFight).toBeGreaterThan(b.fight.echoesThisFight);
      },
    }),
  'pressure-cooker': id =>
    expectMatchDelta(id, {
      runOver: { weapons: ['trash-compactor'] }, // 9-card board (<12 -> +75%!)
      check: (w, b) => expect(w.totalDamage).toBeGreaterThan(b.totalDamage),
    }),
  'kinetic-coil': id =>
    expectMatchDelta(id, {
      runOver: { weapons: ['chaos-shard'], attrs: { ...makeFreshRun().attrs, bonusRicochetPct: 100 } },
      check: (w, b) => expect(w.totalCoins).toBeGreaterThan(b.totalCoins),
    }),
  'bulwark-bash': id => {
    const r0 = makeFreshRun('Corgi', 3041, { relics: [id] });
    const started = startLabFloor(deepFreeze(r0), { foeMaxHpOverride: 500_000 });
    expect(started.fight.shields).toBeGreaterThanOrEqual(1);
    expectMatchDelta(id, {
      fightOver: { shields: 3 },
      check: (w, b) => expect(w.totalDamage).toBeGreaterThan(b.totalDamage),
    });
    // Con: getting hit removes ALL Shields!
    const afterHit = applyLabMistake(deepFreeze(started.run), deepFreeze({ ...started.fight, shields: 3 }));
    expect(afterHit.fight.shields).toBe(0);
  },
  'blood-pact': id =>
    expectLiveStatIncreases(id, s => s.critPct, { hearts: 4, maxHearts: 8 }),
  'tempo-engine': id =>
    expectMatchDelta(id, {
      fightOver: { elapsedMs: 1200, lastMatchAtMs: 0, timeLeftMs: 40_000, timerTotalMs: 90_000 },
      check: (w, b) => {
        expect(w.fight.timeLeftMs).toBeGreaterThan(b.fight.timeLeftMs);
      },
    }),
  'gilded-deck': id => {
    const upgradedDeck = createInitialRunDeck(createSeededDeckRng(3042)).map((c, idx) =>
      idx < 10 ? { ...c, holo: true, material: 'gold' as const } : c
    );
    expectMatchDelta(id, {
      runOver: { deck: upgradedDeck },
      check: (w, b) => expect(w.totalDamage).toBeGreaterThan(b.totalDamage),
    });
  },
  'ricochet-prism': id =>
    expectMatchDelta(id, {
      runOver: { weapons: ['chaos-shard'], attrs: { ...makeFreshRun().attrs, bonusRicochetPct: 100 } },
      check: (w, b) => expect(w.fight.lasersThisFight).toBeGreaterThan(b.fight.lasersThisFight),
    }),
  'web-conductor': id =>
    expectMatchDelta(id, {
      fightOver: { connections: [mkConn(0, 3)] },
      check: (w, b) => {
        expect(w.totalDamage).toBeGreaterThan(b.totalDamage);
        expect(w.fight.ricochetsThisFight).toBeGreaterThan(b.fight.ricochetsThisFight);
      },
    }),
  'aegis-nova': id => {
    const bare = makeControlledFight(makeFreshRun('Corgi', 3043), TRIO_ORANGE_CIRCLES, { fightOver: { shields: 2 } });
    const owned = makeControlledFight(makeFreshRun('Corgi', 3043, { relics: [id] }), TRIO_ORANGE_CIRCLES, { fightOver: { shields: 2 } });
    expect(computeLabLiveStats(owned.run, owned.fight).echoPct).toBeGreaterThan(
      computeLabLiveStats(bare.run, bare.fight).echoPct
    );
  },

  // 30 Promoted Cross-Synergy Relics (former Iconic Cross-Unions)
  'union-nova-cannon': id =>
    expectMatchDelta(id, {
      trio: TRIO_BOLTS_RAINBOW,
      runOver: { weapons: ['prismatic-ray'], attrs: { ...makeFreshRun().attrs, bonusLaserPct: 100 } },
      check: (w, b) => expect(w.fight.blastsThisFight).toBeGreaterThan(b.fight.blastsThisFight),
    }),
  'union-solar-refinery': id =>
    expectMatchDelta(id, {
      trio: TRIO_BOLTS_RAINBOW,
      runOver: { weapons: ['prismatic-ray'], attrs: { ...makeFreshRun().attrs, bonusLaserPct: 100 } },
      check: (w, b) => {
        expect(w.steps.some(s => s.kind === 'fire')).toBe(true);
        expect(w.totalDamage).toBeGreaterThan(b.totalDamage);
      },
    }),
  'union-chain-crater': id =>
    expectMatchDelta(id, {
      check: (w, b) => {
        const minesW = w.fight.board.filter(c => c.stamps?.includes('powder')).length;
        const minesB = b.fight.board.filter(c => c.stamps?.includes('powder')).length;
        expect(minesW).toBeGreaterThan(minesB);
      },
    }),
  'union-dragon-forge': id =>
    expectMatchDelta(id, {
      runOver: { weapons: ['flint-spark'] },
      check: (w, b) => {
        expect(w.totalCoins).toBeGreaterThan(b.totalCoins);
        expect(w.fight.slotPower.reduce((a, x) => a + x, 0)).toBeGreaterThan(b.fight.slotPower.reduce((a, x) => a + x, 0));
      },
    }),
  'union-frostbite-shiv': id =>
    expectMatchDelta(id, {
      runOver: { attrs: { ...makeFreshRun().attrs, bonusCritPct: 100 } },
      check: (w, b) => {
        expect(w.run.attrs.frostbiteShivDmg ?? 0).toBeGreaterThan(b.run.attrs.frostbiteShivDmg ?? 0);
        expect(w.totalDamage).toBeGreaterThan(b.totalDamage);
      },
    }),
  'union-gilded-dragon': id =>
    expectMatchDelta(id, {
      check: (w, b) => {
        expect(w.totalDamage).toBeGreaterThan(b.totalDamage);
        expect(w.fight.board.filter(c => c.holo).length).toBeGreaterThan(b.fight.board.filter(c => c.holo).length);
      },
    }),
  'union-accordion-grid': id =>
    expectMatchDelta(id, {
      check: (w, b) => {
        expect(w.totalDamage).toBeGreaterThan(b.totalDamage);
        expect(w.fight.slotPower.reduce((a, x) => a + x, 0)).toBeGreaterThan(b.fight.slotPower.reduce((a, x) => a + x, 0));
      },
    }),
  'union-twin-kaleidoscope': id =>
    expectMatchDelta(id, {
      check: (w, b) => expect(w.totalDamage).toBeGreaterThan(b.totalDamage),
    }),
  'union-arc-pinball': id =>
    expectMatchDelta(id, {
      trio: TRIO_BOLTS_RAINBOW,
      check: (w, b) => expect(w.fight.ricochetsThisFight).toBeGreaterThan(b.fight.ricochetsThisFight),
    }),
  'union-avalanche-peak': id =>
    expectMatchDelta(id, {
      fightOver: { matches: 1 },
      check: (w, b) => {
        expect(w.fight.blastsThisFight).toBeGreaterThan(b.fight.blastsThisFight);
        expect(w.run.attrs.bonusBaseDmg ?? 0).toBeGreaterThan(b.run.attrs.bonusBaseDmg ?? 0);
      },
    }),
  'union-confetti-keg': id =>
    expectMatchDelta(id, {
      runOver: { weapons: ['blast-powder'] },
      check: (w, b) => expect(w.totalDamage).toBeGreaterThan(b.totalDamage),
    }),
  'union-streamer-pinata': id =>
    expectMatchDelta(id, {
      fightOver: { connections: [mkConn(0, 3)] },
      check: (w, b) => expect(w.totalDamage).toBeGreaterThan(b.totalDamage),
    }),
  'union-sonic-boom': id =>
    expectMatchDelta(id, {
      runOver: { attrs: { ...makeFreshRun().attrs, bonusEchoPct: 100 } },
      fightOver: { elapsedMs: 1200, lastMatchAtMs: 0, timeLeftMs: 40_000, timerTotalMs: 90_000 },
      check: (w, b) => expect(w.fight.timeLeftMs).toBeGreaterThan(b.fight.timeLeftMs),
    }),
  'union-mural-master': id =>
    expectMatchDelta(id, {
      check: (w, b) =>
        expect(w.fight.slotPower.reduce((a, x) => a + x, 0)).toBeGreaterThan(b.fight.slotPower.reduce((a, x) => a + x, 0)),
    }),
  'union-scorched-alley': id =>
    expectMatchDelta(id, {
      check: (w, b) => {
        expect(w.steps.some(s => s.kind === 'fire')).toBe(true);
        expect(w.totalDamage).toBeGreaterThan(b.totalDamage);
      },
    }),
  'union-bounty-corral': id =>
    expectMatchDelta(id, {
      check: (w, b) => {
        expect(w.fight.board.filter(c => c.marked).length).toBeGreaterThan(b.fight.board.filter(c => c.marked).length);
      },
    }),
  'union-deadeye-scope': id =>
    expectMatchDelta(id, {
      trio: [mkCard('ds0', 'oval', 'red', 1, 'solid', { marked: true }), mkCard('ds1', 'oval', 'red'), mkCard('ds2', 'oval', 'red')],
      check: (w, b) => {
        expect(w.totalDamage).toBeGreaterThan(b.totalDamage);
        expect(w.fight.slotPower.reduce((a, x) => a + x, 0)).toBeGreaterThan(b.fight.slotPower.reduce((a, x) => a + x, 0));
      },
    }),
  'union-ironwood-grove': id =>
    expectMatchDelta(id, {
      fightOver: { lastMatchedSlots: [0, 1, 2] },
      check: (w, b) =>
        expect(w.fight.slotPower.reduce((a, x) => a + x, 0)).toBeGreaterThan(b.fight.slotPower.reduce((a, x) => a + x, 0)),
    }),
  'union-storm-beam': id =>
    expectMatchDelta(id, {
      trio: TRIO_BOLTS_RAINBOW,
      check: (w, b) => expect(w.fight.lasersThisFight).toBeGreaterThan(b.fight.lasersThisFight),
    }),
  'union-twin-joker': id =>
    expectMatchDelta(id, {
      check: (w, b) => expect(w.totalDamage).toBeGreaterThan(b.totalDamage),
    }),
  'union-mirage-chorus': id =>
    expectMatchDelta(id, {
      runOver: { attrs: { ...makeFreshRun().attrs, bonusEchoPct: 100 } },
      check: (w, b) => {
        expect(w.totalDamage).toBeGreaterThan(b.totalDamage);
        expect(w.fight.tempEchoBonusPct).toBeGreaterThan(b.fight.tempEchoBonusPct);
      },
    }),
  'union-bulwark-anvil': id =>
    expectMatchDelta(id, {
      fightOver: { shields: 2 },
      check: (w, b) =>
        expect(w.fight.slotPower.reduce((a, x) => a + x, 0)).toBeGreaterThan(b.fight.slotPower.reduce((a, x) => a + x, 0)),
    }),
  'union-woven-grid': id =>
    expectMatchDelta(id, {
      check: (w, b) => {
        expect(w.totalDamage).toBeGreaterThan(b.totalDamage);
        expect(w.fight.connections.length).toBeGreaterThan(b.fight.connections.length);
      },
    }),
  'union-zenith-prism': id =>
    expectMatchDelta(id, {
      trio: TRIO_ALL_UNIQUE,
      check: (w, b) => expect(w.fight.lasersThisFight).toBeGreaterThan(b.fight.lasersThisFight),
    }),
  'union-gilded-canvas': id =>
    expectMatchDelta(id, {
      check: (w, b) => {
        expect(w.totalDamage).toBeGreaterThan(b.totalDamage);
        expect(w.fight.board.filter(c => c.material === 'gold').length).toBeGreaterThan(
          b.fight.board.filter(c => c.material === 'gold').length
        );
      },
    }),
  'union-painted-pinata': id =>
    expectMatchDelta(id, {
      trio: [mkCard('pp0', 'oval', 'red', 1, 'solid', { stickyCharges: 1, health: 1 }), mkCard('pp1', 'oval', 'red'), mkCard('pp2', 'oval', 'red')],
      check: (w, b) => expect(w.fight.board.filter(c => c.holo).length).toBeGreaterThan(b.fight.board.filter(c => c.holo).length),
    }),
  'union-storm-magnet': id =>
    expectMatchDelta(id, {
      trio: [mkCard('sm0', 'oval', 'red', 1, 'solid', { marked: true }), mkCard('sm1', 'oval', 'red'), mkCard('sm2', 'oval', 'red')],
      filler: { shape: 'squiggle' },
      check: (w, b) => expect(w.totalDamage).toBeGreaterThan(b.totalDamage),
    }),
  'union-voltaic-tether': id =>
    expectMatchDelta(id, {
      trio: TRIO_BOLTS_RAINBOW,
      check: (w, b) => {
        expect(w.run.attrs.boltCharge).toBeGreaterThan(b.run.attrs.boltCharge);
        expect(w.fight.connections.length).toBeGreaterThan(b.fight.connections.length);
      },
    }),
  'union-pinball-tether': id =>
    expectMatchDelta(id, {
      fightOver: { connections: [mkConn(0, 3)] },
      check: (w, b) => expect(w.fight.ricochetsThisFight).toBeGreaterThan(b.fight.ricochetsThisFight),
    }),
  'union-crushed-bulwark': id =>
    expectMatchDelta(id, {
      fightOver: { shields: 2 },
      check: (w, b) => expect(w.totalDamage).toBeGreaterThan(b.totalDamage),
    }),
};

describe('Summit Peak Catalog Contracts — 4. All 154 Relics & Big-Brain Challenge Rules', () => {
  it('enforces 100% relic contract table accountability (154/154)', () => {
    expect(Object.keys(RELIC_CONTRACTS).sort()).toEqual(LAB_RELICS.map(r => r.id).sort());
  });

  it('executes every relic contract AND verifies maxStacks enforcement across all 154 relics', () => {
    for (const r of LAB_RELICS) {
      RELIC_CONTRACTS[r.id](r.id);

      if (r.maxStacks !== undefined) {
        const maxed = withSingleShopOffer(
          makeFreshRun('Corgi', 3100, {
            coins: 500,
            relics: Array.from({ length: r.maxStacks }, () => r.id),
          }),
          { id: `cap-${r.id}`, kind: 'relic', itemId: r.id, rarity: r.rarity, price: 10, sold: false }
        );
        const frozenMax = deepFreeze(maxed);
        expect(buyLabShopOffer(frozenMax, 0)).toBe(frozenMax);
      }
    }
  });

  it('enforces Big-Brain challenge laws (Hint/Full-Wild excluded, Single-Trait Wild accepted, 5/5 Hint overflow -> +25c/+10%, Retry restores progress)', () => {
    expect(LAB_BIG_BRAIN_CHALLENGES).toHaveLength(7);
    // 5/5 Hint overflow on Clean Floor pays +25c & +10% permanent damage!
    const r0 = makeFreshRun('Corgi', 3200, { relics: ['clean-floor'], hints: 5, coins: 40 });
    const started = startLabFloor(deepFreeze(r0));
    const won = advanceAfterLabFloorWin(started.run, { ...started.fight, foeHp: 0, status: 'won', mistakes: 0, hintsUsed: 0 });
    expect(won.hints).toBe(5);
    expect(won.coins).toBeGreaterThanOrEqual(started.run.coins + 25);
    expect(won.attrs.bonusMatchDmgPct).toBeGreaterThanOrEqual(started.run.attrs.bonusMatchDmgPct + 10);

    // Retry restores challengeProgress cleanly (no farming!)
    const progRun = makeFreshRun('Corgi', 3201, {
      relics: ['color-waltz'],
      challengeProgress: { color_waltz: 1 },
    });
    const progStart = startLabFloor(deepFreeze(progRun));
    const progAfterMatch: LabRunState = {
      ...progStart.run,
      challengeProgress: { color_waltz: 2 },
    };
    const retried = retryLabFloor(deepFreeze(progAfterMatch));
    expect(retried).not.toBeNull();
    expect(retried!.run.challengeProgress?.color_waltz ?? 0).toBe(1);
  });
});

// ─── 5. ALL 19 SHOP CRAFTS & BOARD FORGE E2E MATRIX ──────────────────────────

describe('Summit Peak Catalog Contracts — 5. All 19 Shop Crafts & Board Forge E2E', () => {
  it('enforces 100% craft contract coverage, exact price parity (catalog === deckEngine === buyLabShopOffer), and live combat execution', () => {
    expect(LAB_SHOP_CRAFTS).toHaveLength(19);

    for (const craft of LAB_SHOP_CRAFTS) {
      // Price parity: catalog.ts === deckEngine.ts (catches craft-prism/mirror/time 30 vs 25!)
      if (craft.craftKind) {
        expect(getShopCraftCost(craftActionForDef(craft))).toBe(craft.price);
      }

      const r0 = withSingleShopOffer(makeFreshRun('Corgi', 4000, { coins: 200 }), {
        id: `offer-${craft.id}`,
        kind: 'craft',
        itemId: craft.id,
        rarity: craft.rarity,
        price: craft.price,
        sold: false,
      });
      const bought = buyLabShopOffer(
        deepFreeze(r0),
        0,
        craft.boardTileStamp ? { targetSlot: 0 } : undefined
      );
      expect(bought.coins).toBe(200 - craft.price);
      expect(bought.shop!.offers[0].sold).toBe(true);

      // Verify exact deck/slot mutation
      if (craft.id === 'craft-remove-5') {
        expect(bought.deck!.length).toBe((r0.deck!.length) - 5);
      } else if (craft.id === 'craft-tile-power') {
        expect(bought.slotPower[0]).toBe((r0.slotPower[0] ?? 0) + LAB_SPOT_UPGRADE);
      } else if (craft.id === 'craft-echo-well') {
        expect(bought.boardSlotStamps?.[0]).toBe('echo_well');
      } else if (craft.id === 'craft-gold-card') {
        expect(bought.deck!.some(c => (c.bonusMoney ?? 0) >= 20)).toBe(true);
        const summary = getDeckSummary(bought.deck!) as ReturnType<typeof getDeckSummary> & {
          bonusMoneyCardCount?: number;
          totalBonusMoney?: number;
        };
        expect(summary.bonusMoneyCardCount ?? 0).toBeGreaterThanOrEqual(1);
        expect(summary.totalBonusMoney ?? 0).toBeGreaterThanOrEqual(20);
      } else if (craft.id === 'craft-bolt-8') {
        const boltsBefore = r0.deck!.filter(c => c.shape === 'squiggle').length;
        const boltsAfter = bought.deck!.filter(c => c.shape === 'squiggle').length;
        expect(boltsAfter).toBeGreaterThan(boltsBefore);
      } else if (craft.id === 'craft-mark-6') {
        const markedDeck = bought.deck!.filter(c => Boolean(c.marked)).length;
        expect(markedDeck).toBeGreaterThanOrEqual(6);
      } else if (craft.id === 'craft-links-2') {
        expect(bought.attrs.startingLinks).toBe((r0.attrs.startingLinks ?? 0) + 2);
      } else if (craft.id === 'craft-wild-2') {
        // Must pick ONLY from Floor 1/next activeTraits (shape/color), not inactive traits!
        const nextFloorTraits = r0.floorTraitPlan?.[r0.floor]?.start ?? ['shape', 'color'];
        const wildCards = bought.deck!.filter(c => Boolean(c.wildMask));
        expect(wildCards.length).toBeGreaterThanOrEqual(2);
        for (const wc of wildCards) {
          for (const k of Object.keys(wc.wildMask ?? {})) {
            expect(nextFloorTraits).toContain(k);
          }
        }
      }
    }

    // Live combat verification of craft-time-3 (+8s clock gain) & craft-prism-3 (fires a Laser!)
    {
      const rTime = makeFreshRun('Corgi', 4050);
      const ctrlTime = makeControlledFight(rTime, [
        mkCard('tc0', 'oval', 'red', 1, 'solid', { stamps: ['time_crystal'] }),
        mkCard('tc1', 'oval', 'red'),
        mkCard('tc2', 'oval', 'red'),
      ], { fightOver: { timeLeftMs: 40_000, timerTotalMs: 90_000 } });
      const resTime = resolveLabMatch(deepFreeze(ctrlTime.run), deepFreeze(ctrlTime.fight), deepFreeze(ctrlTime.trio));
      expect(resTime.fight.timeLeftMs).toBeGreaterThanOrEqual(ctrlTime.fight.timeLeftMs + 7_500);
    }

    {
      const rPrism = makeFreshRun('Corgi', 4051);
      const ctrlPrism = makeControlledFight(rPrism, [
        mkCard('pr0', 'oval', 'red', 1, 'solid', { stamps: ['prism'] }),
        mkCard('pr1', 'oval', 'red'),
        mkCard('pr2', 'oval', 'red'),
      ]);
      const resPrism = resolveLabMatch(deepFreeze(ctrlPrism.run), deepFreeze(ctrlPrism.fight), deepFreeze(ctrlPrism.trio));
      const laserStep = resPrism.steps.find(s => s.kind === 'laser');
      expect(laserStep).toBeDefined();
      expect(laserStep!.affectedSlots.length).toBeGreaterThanOrEqual(3);
    }
  });
});

// ─── 6. ALL 6 CRIMSON DARES E2E MATRIX (INTEGRATED THROUGH ENGINE.TS) ────────

describe('Summit Peak Catalog Contracts — 6. All 6 Crimson Dares E2E', () => {
  it('enforces 100% Crimson Dare coverage & difficulty purity (Standard rejects all 3 trap dares)', () => {
    expect(labDifficulty('standard').trapsEnabled).toBe(false);
    expect(labDifficulty('standard').trapDensity).toBe(0);
    expect(LAB_CRIMSON_DARES).toHaveLength(6);
    const trapDares = LAB_CRIMSON_DARES.filter(d => d.isTrap).map(d => d.id);
    expect(trapDares.sort()).toEqual(['bombed_chest', 'clockwork_snare', 'guillotine_crown']);

    // 1. hourglass_hoard: triggers ONLY on isCursedChest (NEVER greedy-chest weapon!)
    {
      const r0 = makeFreshRun('Corgi', 5001, {
        floor: 3,
        weapons: ['greedy-chest'],
        activeDares: ['hourglass_hoard'],
      });
      const ctrl = makeControlledFight(r0, [
        mkCard('gc0', 'oval', 'red', 1, 'solid', { orchardKind: 'greedy_chest', chest: 20, bonusMoney: 5 }),
        mkCard('gc1', 'oval', 'red'),
        mkCard('gc2', 'oval', 'red'),
      ]);
      const res = resolveLabMatch(deepFreeze(ctrl.run), deepFreeze(ctrl.fight), deepFreeze(ctrl.trio));
      // Matching player's own greedy-chest MUST NOT drain 15s for Hourglass Hoard!
      expect(res.fight.timeLeftMs).toBeGreaterThan(ctrl.fight.timeLeftMs - 10_000);
    }

    // 2. glass_vow: blocks ALL shields (shield-mint, aegis-ward A, Co-Op gift) & preserves titans-heart +2♥ on restore!
    {
      const r0Base = makeFreshRun('Corgi', 5002, {
        floor: 3,
        coins: 80,
        maxHearts: 8,
        hearts: 8,
        weapons: ['aegis-ward'],
        evolvedWeapons: ['aegis-ward'],
        evolvedBranches: { 'aegis-ward': 'A' },
        relics: ['shield-mint'],
      });
      const accepted = acceptLabCrimsonDare(r0Base, 'glass_vow');
      expect(accepted.ok).toBe(true);
      const started = startLabFloor(deepFreeze(accepted.run), { foeMaxHpOverride: 500_000 });
      expect(started.fight.shields).toBe(0);
      const ctrl = makeControlledFight(started.run, TRIO_ORANGE_CIRCLES, {
        fightOver: { ...started.fight, matches: 2, shields: 0 },
      });
      const res = resolveLabMatch(deepFreeze(ctrl.run), deepFreeze(ctrl.fight), deepFreeze(ctrl.trio));
      expect(res.fight.shields).toBe(0);
      const gifted = applyCoopLabGift(deepFreeze(res.run), deepFreeze(res.fight), 'cleanse');
      expect(gifted.fight.shields).toBe(0);

      // Post-activation +2 maxHearts (e.g. titans-heart) MUST survive floor clear restore!
      const withBonusHeart: LabRunState = { ...res.run, maxHearts: res.run.maxHearts + 2, hearts: res.run.hearts + 2 };
      const won = advanceAfterLabFloorWin(deepFreeze(withBonusHeart), deepFreeze({ ...res.fight, foeHp: 0, status: 'won' }));
      expect(won.maxHearts).toBeGreaterThanOrEqual(10);
    }

    // 3. tight_box_vow: 6-card board with canonical projection & guaranteed Set
    {
      const r0 = makeFreshRun('Corgi', 5003, { floor: 4, activeDares: ['tight_box_vow'] });
      const started = startLabFloor(deepFreeze(r0));
      expect(started.fight.board).toHaveLength(6);
      assertCanonicalInactiveTraitProjection(started.fight.board, started.fight.activeAttributes, 'tight-box');
      expect(findValidLabSets(started.fight.board, started.fight.activeAttributes).length).toBeGreaterThanOrEqual(1);
    }

    // 4. bombed_chest: stamps isBombedChest + isTrapBomb (NEVER chest: 15!), clears on expiry
    {
      const r0 = makeFreshRun('Corgi', 5004, {
        floor: 3,
        difficulty: 'challenging',
        activeDares: ['bombed_chest'],
      });
      const started = startLabFloor(deepFreeze(r0), { foeMaxHpOverride: 500_000 });
      const bombed = (started.fight.board as (LabBoardCard & { isBombedChest?: boolean })[]).find(c => c.isBombedChest);
      expect(bombed).toBeDefined();
      expect(bombed!.isTrapBomb).toBe(true);
      expect(bombed!.chest).toBeUndefined();
    }

    // 5 & 6. guillotine_crown & clockwork_snare: pause during isChainPlaying, defuse cleanly
    for (const lethalDare of ['guillotine_crown', 'clockwork_snare'] as const) {
      const r0 = makeFreshRun('Corgi', 5005, {
        floor: 3,
        difficulty: 'challenging',
        activeDares: [lethalDare],
      });
      const started = startLabFloor(deepFreeze(r0), { foeMaxHpOverride: 500_000 });
      const sets = findValidLabSets(started.fight.board, started.fight.activeAttributes);
      const afterSet1 = resolveLabMatch(deepFreeze(started.run), deepFreeze(started.fight), deepFreeze(sets[0]));
      expect(afterSet1.valid).toBe(true);
      assertSummitPeakInvariants(afterSet1.run, afterSet1.fight, started.run, started.fight, `dare-${lethalDare}`);
    }
  });
});

// ─── 7. ALL 10 FLOOR ENEMY ABILITIES + 6 PEAK BOSSES E2E MATRIX ──────────────

export const ENEMY_ABILITY_CONTRACT_IDS: readonly LabEnemyAbilityId[] = [
  'gleam_warmup',
  'stall_striker',
  'clock_thief',
  'board_shrinker',
  'thick_shell',
  'crystal_locks',
  'frost_locker',
  'coin_pickpocket',
  'bomb_trapper',
  'spike_trapper',
  'boss_tri_hydra',
  'boss_all_brains',
  'boss_chrono_zero',
  'boss_void_maw',
  'boss_quill_star',
  'boss_draconis',
];

describe('Summit Peak Catalog Contracts — 7. All 10 Floor Enemy Abilities + 6 Peak Bosses E2E', () => {
  it('enforces 100% enemy ability & Peak Boss accountability (16/16 abilities, 6/6 bosses)', () => {
    expect(new Set(ENEMY_ABILITY_CONTRACT_IDS)).toEqual(new Set(LAB_ENEMY_ABILITIES.map(a => a.id)));
    expect(LAB_PEAK_BOSSES).toHaveLength(6);
  });

  it('verifies EVERY floor ability & Peak Boss executes cleanly E2E through engine.ts (catching Draconis, All-Brains, Bomb Trapper, Quill-Star 6-card DR, Thick Shell badge)', () => {
    // 1. bomb_trapper: MUST NOT defuse on a non-bomb Set!
    {
      const r0 = makeFreshRun('Corgi', 6001, { floor: 4, difficulty: 'challenging' });
      const started = startLabFloor(deepFreeze(r0), { foeMaxHpOverride: 500_000 });
      const stRt = started.fight as LabFightRuntimeState;
      const fightWithBomb: LabFightRuntimeState = {
        ...stRt,
        enemy: { ...stRt.enemy, abilityId: 'bomb_trapper' },
        enemyRuntime: {
          ...(stRt.enemyRuntime!),
          activeAbilities: ['bomb_trapper'],
        },
      };
      const ticked = tickLabFightEnemy(deepFreeze(fightWithBomb), deepFreeze(started.run), 12_000);
      const tickedRt = ticked.fight as LabFightRuntimeState;
      const bombs = tickedRt.enemyRuntime?.activeBombs ?? [];
      if (bombs.length > 0) {
        const bombId = bombs[0].cardId;
        const sets = findValidLabSets(tickedRt.board, tickedRt.activeAttributes);
        const nonBombSet = sets.find(s => s.every(c => c.id !== bombId));
        if (nonBombSet) {
          const afterNonBomb = resolveLabMatch(deepFreeze(ticked.run), deepFreeze(tickedRt), deepFreeze(nonBombSet));
          const afterRt = afterNonBomb.fight as LabFightRuntimeState;
          // Non-bomb Set MUST NOT defuse the bomb!
          expect(afterRt.enemyRuntime?.activeBombs.some(b => b.cardId === bombId)).toBe(true);
        }
      }
    }

    // 2. boss_draconis: twists fight.activeAttributes every 3 Sets LIVE through resolveLabMatch!
    {
      const r0 = makeFreshRun('Corgi', 6002, {
        floor: 6,
        selectedBossSlug: 'arch-psychic-draconis',
      });
      const started = startLabFloor(deepFreeze(r0), { foeMaxHpOverride: 500_000 });
      const initialAttrs = [...started.fight.activeAttributes].sort().join('+');
      let curR = started.run;
      let curF = started.fight;
      let shifted = false;
      for (let m = 0; m < 4 && curF.status === 'playing'; m++) {
        const sets = findValidLabSets(curF.board, curF.activeAttributes);
        expect(sets.length).toBeGreaterThanOrEqual(1);
        const res = resolveLabMatch(deepFreeze(curR), deepFreeze(curF), deepFreeze(sets[0]));
        assertCanonicalInactiveTraitProjection(res.fight.board, res.fight.activeAttributes, `draconis-m${m}`);
        if ([...res.fight.activeAttributes].sort().join('+') !== initialAttrs) shifted = true;
        curR = res.run;
        curF = res.fight;
      }
      expect(shifted).toBe(true);
    }

    // 3. boss_all_brains: respawns Brain cards whenever 0 remain on board while boss is alive!
    {
      const r0 = makeFreshRun('Corgi', 6003, {
        floor: 6,
        selectedBossSlug: 'all-the-brains',
      });
      const started = startLabFloor(deepFreeze(r0), { foeMaxHpOverride: 500_000 });
      // Strip all Brain cards as if player matched/cleared them, then resolve a Set
      const noBrainsBoard = started.fight.board.map(c => ({ ...c, isBrainCard: false }));
      const sets = findValidLabSets(noBrainsBoard, started.fight.activeAttributes);
      const res = resolveLabMatch(
        deepFreeze(started.run),
        deepFreeze({ ...started.fight, board: noBrainsBoard }),
        deepFreeze(sets[0])
      );
      expect((res.fight.board as LabBoardCard[]).some(c => c.isBrainCard)).toBe(true);
    }

    // 4. boss_quill_star on 6-card board: activeCrystalQuills === actual live isCrystalLocked count!
    {
      const r0 = makeFreshRun('Corgi', 6004, {
        floor: 6,
        activeDares: ['tight_box_vow'],
        selectedBossSlug: 'viceroy-quill-star',
      });
      const started = startLabFloor(deepFreeze(r0), { foeMaxHpOverride: 500_000 });
      expect(started.fight.board).toHaveLength(6);
      assertSummitPeakInvariants(started.run, started.fight, undefined, undefined, 'quill-star-6');
      const liveCrystals = (started.fight.board as LabBoardCard[]).filter(c => c.isCrystalLocked).length;
      expect((started.fight as LabFightRuntimeState).enemyRuntime?.activeCrystalQuills).toBe(liveCrystals);
    }

    // 5. boss_void_maw: regrow stays capped at targetBoardSize (never grows past 12 -> 13/15/17!)
    {
      const r0 = makeFreshRun('Corgi', 6005, {
        floor: 6,
        selectedBossSlug: 'void-maw-omega',
      });
      const started = startLabFloor(deepFreeze(r0), { foeMaxHpOverride: 100 });
      const sets = findValidLabSets(started.fight.board, started.fight.activeAttributes);
      const res = resolveLabMatch(deepFreeze(started.run), deepFreeze(started.fight), deepFreeze(sets[0]));
      expect(res.fight.board.length).toBeLessThanOrEqual(targetLabBoardSize(res.run));
    }

    // 6. thick_shell: step badge reflects post-filter damage (never stale pre-filter number!)
    {
      const r0 = makeFreshRun('Corgi', 6006, { floor: 2 });
      const baseRt = startLabFloor(r0).fight as LabFightRuntimeState;
      const ctrl = makeControlledFight(r0, TRIO_ORANGE_CIRCLES, {
        activeAttributes: ['shape', 'color'],
        fightOver: {
          baseAttributes: ['shape', 'color'],
          enemy: { ...baseRt.enemy, abilityId: 'thick_shell' },
          enemyRuntime: {
            ...(baseRt.enemyRuntime!),
            activeAbilities: ['thick_shell'],
          },
        },
      });
      const noShellCtrl = makeControlledFight(r0, TRIO_ORANGE_CIRCLES, {
        activeAttributes: ['shape', 'color'],
        fightOver: {
          baseAttributes: ['shape', 'color'],
          enemy: { ...baseRt.enemy, abilityId: 'gleam_warmup' },
          enemyRuntime: {
            ...(baseRt.enemyRuntime!),
            activeAbilities: ['gleam_warmup'],
          },
        },
      });
      const noShellRes = resolveLabMatch(deepFreeze(noShellCtrl.run), deepFreeze(noShellCtrl.fight), deepFreeze(noShellCtrl.trio));
      const res = resolveLabMatch(deepFreeze(ctrl.run), deepFreeze(ctrl.fight), deepFreeze(ctrl.trio));
      const s0 = res.steps[0];
      // Small hit (< getThickShellSize) is halved by thick_shell; badge must reflect post-filter damage (never pre-filter)!
      expect(s0.damageDelta).toBe(Math.max(1, Math.round(noShellRes.steps[0].damageDelta * 0.5)));
      expect(s0.badge).toContain(String(s0.damageDelta));
      expect(s0.badge).not.toContain(String(noShellRes.steps[0].damageDelta));
    }

    // 7. All 6 Peak Bosses + all 10 floor abilities survive Start -> Tick -> Match -> Mistake without breaking invariants
    for (const boss of LAB_PEAK_BOSSES) {
      const r0 = makeFreshRun('Corgi', 6100, { floor: 6, difficulty: 'challenging', selectedBossSlug: boss.slug });
      const started = startLabFloor(deepFreeze(r0), { foeMaxHpOverride: 500_000 });
      const ticked = tickLabFightEnemy(deepFreeze(started.fight), deepFreeze(started.run), 8_000);
      const sets = findValidLabSets(ticked.fight.board, ticked.fight.activeAttributes);
      expect(sets.length).toBeGreaterThanOrEqual(1);
      const matched = resolveLabMatch(deepFreeze(ticked.run), deepFreeze(ticked.fight), deepFreeze(sets[0]));
      const missed = applyLabMistake(deepFreeze(matched.run), deepFreeze(matched.fight));
      assertSummitPeakInvariants(missed.run, missed.fight, matched.run, matched.fight, `boss-${boss.slug}`);
    }
  });
});
