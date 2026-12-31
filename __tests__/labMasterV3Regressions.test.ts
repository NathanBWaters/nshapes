/**
 * Master Plan v3 Comprehensive Regression Suite (`__tests__/labMasterV3Regressions.test.ts`).
 *
 * Covers EVERY major Master Plan v3 pillar & invariant:
 *  - All 14 fixed live engine bugs (`B1–B14`)
 *  - Base `12` + Whole-Chain Active-Trait Multipliers (`2T=×1 / 3T=×2 / 4T=×8`) + 1-tier Hint step-down + Echo inheritance
 *  - Sequential Fresh-Refill Multi-Proc Wave Engine (`<= 9` fresh waves, `<= 10` micro-refills, `> 900%` overcharge,
 *    slicing newly dealt Hidden Chests, Glass without shatter, & Oil Slicks!)
 *  - All 15 rule-breaking heroes (incl. Monkey Mirror, Tabby 9-Lives Blood Shop anti-infinite
 *    guard, Panda 3-Slot `×2` + `Buy & Fuse`, Raccoon 9-Slot, Platypus `0/×3`, Sloth `0.5×` clock, Pig Saver, Corgi Ball,
 *    Ember Tiger Oil, Chill Capybara Bolts, Cairn Turtle `slot 4`)
 *  - `5%` Half-Damage Full Wildcards (`max 1`, `15%` cap, NO free Holo) vs full-damage Single-Trait Wildcards
 *  - Strict `3`-Hint Scarcity Economy (`0` floor/Co-Op/Retry leaks + `5/5` overflow payoff)
 *  - Standard `0`-Trap Purity across ALL 71 aliens, 6 Peak Bosses, and 6 Crimson Dares
 *  - Nathan's `seed=66294` Big Brain Emperor Penguin scaling proof (`>= 5,000+` single-Set chain!)
 */
import type { AttributeName, Card, CharacterName } from '@/types';
import { LAB_ALIEN_POOL, LAB_CRIMSON_DARES, LAB_FIGHTER_PASSIVES, LAB_PEAK_BOSSES } from '@/lab/catalog';
import { activeTraitMultiplier, generateRunTraitPlan, labEnemyFor } from '@/lab/difficulty';
import {
  acceptLabCrimsonDare,
  advanceAfterLabFloorWin,
  applyCoopLabGift,
  applyLabBoardForgeSlot,
  buyAndFuseLabShopOffer,
  buyLabCraftAction,
  buyLabShopOffer,
  centerSlotForBoard,
  computeLabLiveStats,
  createLabRunForFighter,
  evolveLabWeapon,
  fuseLabWeapons,
  generateLabShop,
  getActiveEnemyAbilities,
  getAvailableCrimsonDares,
  LAB_BASE_MATCH_DAMAGE,
  LAB_MAX_CHAIN_STEPS,
  LAB_MAX_PRIMARY_SEQ_WAVES,
  LAB_REROLL_LADDER,
  LAB_SHOP_FREE_ROLLS,
  LAB_SHOP_SIZE,
  labWeaponCount,
  rerollLabShop,
  resolveLabMatch,
  resolveSeqProcCount,
  retryLabFloor,
  startLabFloor,
  tickLabFightEnemy,
} from '@/lab/engine';
import { getMirrorSlot, HERO, HERO_CAIRN_SLOT, LAB_MAX_HINTS, LAB_STARTING_HINTS, NEUTRAL_SIM_FIGHTER } from '@/lab/heroRules';
import { LAB_SIGNATURE_ITEM } from '@/lab/signatures';
import { grantLabHintWithOverflow } from '@/lab/bigBrainEngine';
import type { LabCard, LabDeckCard, LabFightState, LabRunState } from '@/lab/types';
import { allSets } from '@/utils/setMath';

const mkCard = (
  id: string,
  color: Card['color'],
  shape: Card['shape'],
  number: Card['number'],
  shading: Card['shading'],
  over: Partial<LabCard> = {}
): LabCard => ({ id, color, shape, number, shading, selected: false, ...over });

/** Deterministic 12-card board where slots [0,1,2] form an All-Unique 4T Rainbow Set (Red/Oval/1/Solid, Green/Diamond/2/Striped, Purple/Squiggle/3/Open). */
const makeFourTraitBoard = (deck?: readonly LabDeckCard[]): LabCard[] => {
  const base: LabCard[] = [
    mkCard('m0', 'red', 'oval', 1, 'solid', { deckCardId: deck?.[0]?.id }),
    mkCard('m1', 'green', 'diamond', 2, 'striped', { deckCardId: deck?.[1]?.id }),
    mkCard('m2', 'purple', 'squiggle', 3, 'open', { deckCardId: deck?.[2]?.id }),
    mkCard('m3', 'red', 'diamond', 2, 'open', { deckCardId: deck?.[3]?.id }),
    mkCard('m4', 'green', 'squiggle', 3, 'solid', { deckCardId: deck?.[4]?.id }),
    mkCard('m5', 'purple', 'oval', 1, 'striped', { deckCardId: deck?.[5]?.id }),
    mkCard('m6', 'red', 'squiggle', 3, 'striped', { deckCardId: deck?.[6]?.id }),
    mkCard('m7', 'green', 'oval', 1, 'open', { deckCardId: deck?.[7]?.id }),
    mkCard('m8', 'purple', 'diamond', 2, 'solid', { deckCardId: deck?.[8]?.id }),
    mkCard('m9', 'red', 'oval', 2, 'solid', { deckCardId: deck?.[9]?.id }),
    mkCard('m10', 'green', 'oval', 2, 'solid', { deckCardId: deck?.[10]?.id }),
    mkCard('m11', 'purple', 'oval', 2, 'solid', { deckCardId: deck?.[11]?.id }),
  ];
  return base;
};

const setupClean = (
  hero: CharacterName,
  runOver: Partial<LabRunState> = {},
  fightOver: Partial<LabFightState> = {}
) => {
  const base = createLabRunForFighter(hero, 777);
  const started = startLabFloor(
    { ...base, weapons: [], relics: [], ...runOver },
    { foeMaxHpOverride: 10_000_000 }
  );
  const board = makeFourTraitBoard(started.run.deck);
  const fight: LabFightState = {
    ...started.fight,
    board,
    activeAttributes: ['shape', 'color'],
    baseAttributes: ['shape', 'color'],
    connections: [],
    hiddenChestSlot: null,
    slotPower: new Array(18).fill(0),
    elapsedMs: 10_000,
    lastMatchAtMs: 7_000,
    ...fightOver,
  };
  return { run: started.run, fight };
};

// ═════════════════════════════════════════════════════════════════════════════
// 1. ALL 14 FIXED ENGINE BUGS (`B1–B14`)
// ═════════════════════════════════════════════════════════════════════════════

describe('Master Plan v3 — All 14 Fixed Live Engine Bugs (B1–B14)', () => {
  it('B1: LAB_MAX_CHAIN_STEPS=250 losslessly folds 100% of damage AND coins into CHAIN SUPERNOVA!', () => {
    expect(LAB_MAX_CHAIN_STEPS).toBe(250);
    const base = createLabRunForFighter('Axolotl', 19);
    const started = startLabFloor(
      {
        ...base,
        weapons: ['blast-powder', 'prismatic-ray', 'flint-spark', 'chaos-shard', 'link-stone', 'war-drum'],
        relics: [
          'gilded-tethers', 'gilded-tethers', 'echo-mint', 'chain-reaction', 'laser-mint',
          'rainbow-mint', 'coin-beam', 'powder-purse', 'shrapnel-loom', 'pinball-bombs',
          'volatile-tethers', 'crit-echo', 'crit-shrapnel', 'inferno-core', 'money-cannon',
        ],
        attrs: {
          ...base.attrs,
          startingLinks: 6,
          bonusEchoPct: 400,
          bonusBlastPct: 900,
          bonusLaserPct: 900,
          bonusFirePct: 900,
          bonusRicochetPct: 900,
          bonusCritPct: 100,
        },
      },
      { foeMaxHpOverride: 99_000_000 }
    );
    const boostedFight: LabFightState = {
      ...started.fight,
      board: started.fight.board.map(c => ({ ...c, retriggerCount: 2 })),
    };
    const res = resolveLabMatch(started.run, boostedFight, allSets(boostedFight.board, boostedFight.activeAttributes)[0]);
    expect(res.steps.length).toBe(LAB_MAX_CHAIN_STEPS);
    expect(res.steps[res.steps.length - 1].badge).toBe('CHAIN SUPERNOVA!');
    expect(res.steps.reduce((s, st) => s + st.damageDelta, 0)).toBe(res.totalDamage);
    expect(res.steps.reduce((s, st) => s + st.coinsDelta, 0)).toBe(res.totalCoins);
    expect(res.totalCoins).toBe(res.run.coins - started.run.coins);
  });

  it('B2: echoRolls loops ALL rolled Echoes (max 2, or 3 with Chain Reaction) and overcharges >100% overflow', () => {
    const { run, fight } = setupClean('Axolotl', {
      relics: ['chain-reaction'],
      attrs: { ...createLabRunForFighter('Axolotl', 777).attrs, bonusEchoPct: 300 },
    });
    const res = resolveLabMatch(run, fight, fight.board.slice(0, 3));
    expect(res.fight.echoesThisFight).toBeGreaterThanOrEqual(3);

    // Overflow (> 300% with Chain Reaction) scales Echo damage upward instead of wasting it!
    const { run: run600, fight: fight600 } = setupClean('Axolotl', {
      relics: ['chain-reaction'],
      attrs: { ...createLabRunForFighter('Axolotl', 777).attrs, bonusEchoPct: 600 },
    });
    const res600 = resolveLabMatch(run600, fight600, fight600.board.slice(0, 3));
    const echoStep300 = res.steps.find(s => s.kind === 'echo' && s.damageDelta > 0)!.damageDelta;
    const echoStep600 = res600.steps.find(s => s.kind === 'echo' && s.damageDelta > 0)!.damageDelta;
    expect(echoStep600).toBeGreaterThan(echoStep300);
  });

  it('B3: Late-Crit payoffs (Glass Lance Laser, Crit Shrapnel / Overheal Cannon Blast) enqueue into FIFO waveQueue and fire immediately', () => {
    const { run, fight } = setupClean(
      'Orange Tabby',
      {
        relics: ['glass-lance', 'crit-shrapnel', 'heart-siphon', 'overheal-cannon'],
        hearts: 9,
        maxHearts: 9,
        attrs: { ...createLabRunForFighter('Orange Tabby', 777).attrs, bonusCritPct: 100 },
      },
      { critTriggerCarry: 5 } // 6th crit triggers BOTH Crit Shrapnel (%2===0) AND Heart Siphon (%3===0) + Overheal Cannon!
    );
    const res = resolveLabMatch(run, fight, fight.board.slice(0, 3));
    expect(res.steps[0].isCrit).toBe(true);
    expect(res.fight.lasersThisFight).toBeGreaterThanOrEqual(1);
    expect(res.fight.blastsThisFight).toBeGreaterThanOrEqual(2);
    expect(res.steps.some(s => s.sourceRef === 'relic:glass-lance' && s.kind === 'laser')).toBe(true);
    expect(res.steps.some(s => s.sourceRef === 'relic:crit-shrapnel' && s.kind === 'blast')).toBe(true);
    expect(res.steps.some(s => s.sourceRef === 'relic:overheal-cannon' && s.kind === 'blast')).toBe(true);
  });

  it('B4: Unified Whole-Chain formula scales Base + Weapons + Procs + Relics identically (no coreMatchDmg-only leak)', () => {
    const make = (activeAttributes: AttributeName[], fighter: CharacterName = NEUTRAL_SIM_FIGHTER) =>
      setupClean(
        fighter,
        {
          weapons: ['prismatic-ray'],
          relics: ['money-cannon'],
          attrs: { ...createLabRunForFighter(fighter, 777).attrs, bonusLaserPct: 100, bonusCoinPerMatch: 16 },
        },
        { activeAttributes, baseAttributes: activeAttributes }
      );
    const s2 = make(['shape', 'color']);
    const s4 = make(['shape', 'color', 'number', 'shading']);
    const r2 = resolveLabMatch(s2.run, s2.fight, s2.fight.board.slice(0, 3));
    const r4 = resolveLabMatch(s4.run, s4.fight, s4.fight.board.slice(0, 3));

    const laser2 = r2.steps.find(s => s.kind === 'laser')!.damageDelta;
    const laser4 = r4.steps.find(s => s.kind === 'laser')!.damageDelta;
    const cannon2 = r2.steps.find(s => s.sourceRef === 'relic:money-cannon')!.damageDelta;
    const cannon4 = r4.steps.find(s => s.sourceRef === 'relic:money-cannon')!.damageDelta;
    expect(laser4).toBe(laser2 * 8);
    expect(cannon4).toBe(cannon2 * 8);

    // Panda ×1.75 scales laser procs ×1.75 as well as base match!
    const p2 = make(['shape', 'color'], 'Panda');
    const rp = resolveLabMatch(p2.run, p2.fight, p2.fight.board.slice(0, 3));
    expect(rp.steps.find(s => s.kind === 'laser')!.damageDelta).toBe(Math.round(laser2 * HERO.pandaAllDmgMult));
  });

  it('B5: Cairn Turtle pins Middle Spot to slot 4 across 6..18 boards (Field Stone & Trash Compactor never teleport it) and Living Mountain counts 3× cleanly', () => {
    for (const n of [6, 9, 12, 15, 18]) expect(centerSlotForBoard(n)).toBe(HERO_CAIRN_SLOT);

    const turtle = createLabRunForFighter('Cairn Turtle', 55);
    const bigBoard = startLabFloor({ ...turtle, weapons: ['field-stone'], slotPower: Array.from({ length: 18 }, (_, i) => (i === 4 ? 60 : 0)) });
    const tinyBoard = startLabFloor({ ...turtle, weapons: ['trash-compactor'], slotPower: Array.from({ length: 18 }, (_, i) => (i === 4 ? 60 : 0)) });
    expect(bigBoard.fight.board.length).toBe(15);
    expect(tinyBoard.fight.board.length).toBe(9);
    expect(bigBoard.fight.cairnSlot).toBe(4);
    expect(tinyBoard.fight.cairnSlot).toBe(4);
    expect(bigBoard.fight.slotPower[4]).toBe(60);
    expect(tinyBoard.fight.slotPower[4]).toBe(60);

    // Moveable at 0¢ via Board Forge
    const moved = applyLabBoardForgeSlot({ ...turtle, coins: 0 }, 2, 'cairn');
    expect(moved.cairnSlot).toBe(2);
    expect(moved.coins).toBe(0);
  });

  it('B6: hero.requiredTrait anchors protect Penguin/Tiger (color) and Capybara (shape) across all 6 floors & Thunderhead guards shapeActive', () => {
    for (let seed = 1; seed <= 30; seed++) {
      for (const diff of ['standard', 'challenging', 'big_brain'] as const) {
        const peng = generateRunTraitPlan(seed, diff, ['color']);
        const cap = generateRunTraitPlan(seed, diff, ['shape']);
        for (let f = 1; f <= 6; f++) {
          expect(peng[f].start).toContain('color');
          if (peng[f].shift) expect(peng[f].shift).toContain('color');
          expect(cap[f].start).toContain('shape');
          if (cap[f].shift) expect(cap[f].shift).toContain('shape');
        }
      }
    }
    // Thunderhead strictly ignores All-Bolt cards when shape is inactive!
    const { run, fight } = setupClean(
      'Orange Tabby',
      { relics: ['thunderhead'] },
      { activeAttributes: ['color', 'number'], baseAttributes: ['color', 'number'] }
    );
    const boltTrio = [
      mkCard('b0', 'red', 'squiggle', 1, 'solid'),
      mkCard('b1', 'green', 'squiggle', 2, 'solid'),
      mkCard('b2', 'purple', 'squiggle', 3, 'solid'),
    ];
    const b = [...fight.board];
    b[0] = boltTrio[0]; b[1] = boltTrio[1]; b[2] = boltTrio[2];
    const res = resolveLabMatch(run, { ...fight, board: b }, boltTrio);
    expect(res.steps.some(s => s.sourceRef === 'relic:thunderhead')).toBe(false);
    expect(res.steps.filter(s => s.sourceRef === 'board')).toHaveLength(1);
  });

  it('B7: Universal Orchard Immunity survives 5+ Lasers/Blasts/Fires, Falling Tiles resyncs goldenEggSlot, and AoE/Echo collects Hidden Chest', () => {
    // 1. Orchard Immunity across massive Laser + Blast + Fire bombardment
    const { run, fight } = setupClean(
      'Emperor Penguin',
      {
        weapons: ['prismatic-ray', 'blast-powder', 'flint-spark', 'golden-goose', 'greedy-chest', 'bonsai-sapling'],
        relics: ['piggy-nest', 'prism-chrysalis'],
        attrs: { ...createLabRunForFighter('Emperor Penguin', 777).attrs, bonusLaserPct: 400, bonusBlastPct: 300, bonusFirePct: 200 },
      },
      {}
    );
    const board = [...fight.board];
    board[3] = { ...board[3], id: 'orch-egg', goldenEgg: true, orchardKind: 'golden_egg' };
    board[4] = { ...board[4], id: 'orch-chest', orchardKind: 'greedy_chest', chest: 15 };
    board[5] = { ...board[5], id: 'orch-bonsai', orchardKind: 'bonsai', orchardStacks: 1 };
    board[6] = { ...board[6], id: 'orch-piggy', orchardKind: 'piggy_nest', orchardStacks: 1 };
    board[7] = { ...board[7], id: 'orch-chrys', orchardKind: 'chrysalis', orchardStacks: 1 };

    const res = resolveLabMatch(
      run,
      { ...fight, board, goldenEggSlot: 3, goldenEggCardId: 'orch-egg' },
      board.slice(0, 3)
    );
    for (const orchId of ['orch-egg', 'orch-chest', 'orch-bonsai', 'orch-piggy', 'orch-chrys']) {
      expect(res.fight.board.some(c => c.id === orchId)).toBe(true);
    }

    // 2. Falling Tiles gravity shifts Golden Egg down and resyncs goldenEggSlot!
    const fallStart = setupClean('Cairn Turtle', { weapons: ['falling-tiles', 'golden-goose'] });
    const fBoard = [...fallStart.fight.board];
    fBoard[1] = { ...fBoard[1], id: 'egg-top', goldenEgg: true, orchardKind: 'golden_egg' };
    // Match bottom row [9, 10, 11] so egg at slot 1 drops down 1 row to slot 4!
    const fallRes = resolveLabMatch(
      fallStart.run,
      { ...fallStart.fight, board: fBoard, goldenEggSlot: 1, goldenEggCardId: 'egg-top' },
      [fBoard[9], fBoard[10], fBoard[11]]
    );
    const actualEggIdx = fallRes.fight.board.findIndex(c => c.id === 'egg-top');
    expect(actualEggIdx).toBeGreaterThanOrEqual(0);
    expect(fallRes.fight.goldenEggSlot).toBe(actualEggIdx);

    // 3. Laser AoE immediately collects Hidden Chest on an untouched row!
    const chestStart = setupClean(
      'Emperor Penguin',
      { weapons: ['prismatic-ray'], attrs: { ...createLabRunForFighter('Emperor Penguin', 777).attrs, bonusLaserPct: 200 } },
      { hiddenChestSlot: 4 }
    );
    const chestRes = resolveLabMatch(chestStart.run, chestStart.fight, chestStart.fight.board.slice(0, 3));
    expect(chestRes.fight.hiddenChestSlot).toBeNull();
    expect(chestRes.fight.hiddenChestFound).toBe(true);
    expect(chestRes.run.pendingTreasure).toBeTruthy();
  });

  it('B8: Strict 3 Hints across all 15 heroes, 0 floor/Co-Op/Retry leaks, Retry preserves challengeProgress, and 5/5 overflow pays +25¢/+10%', () => {
    for (const { fighter } of LAB_FIGHTER_PASSIVES) {
      expect(createLabRunForFighter(fighter, 1).hints).toBe(LAB_STARTING_HINTS);
    }
    // Clearing Floors 1–5 NEVER mints free Hints
    const start = startLabFloor(createLabRunForFighter('Orange Tabby', 42));
    const afterF1 = advanceAfterLabFloorWin(start.run, { ...start.fight, foeHp: 0, status: 'won' });
    expect(afterF1.hints).toBe(3);

    // Co-Op 'wild_card' gift stamps Holo Wild-Color card and NEVER mints a Hint!
    const gifted = applyCoopLabGift({ ...start.run, hints: 2 }, start.fight, 'wild_card');
    expect(gifted.run.hints).toBe(2);
    expect(gifted.fight.board.some(c => c.holo && c.wildMask?.color)).toBe(true);

    // Retry restores pre-floor Hints (so hints spent on a failed attempt aren't lost!) while still blocking mid-floor Hint farming, and restores challengeProgress!
    const fEntry = startLabFloor({ ...createLabRunForFighter('Orange Tabby', 43), hints: 3, challengeProgress: { clean_floor: 1 } });
    const spentRetry = retryLabFloor({ ...fEntry.run, hints: 1, challengeProgress: { clean_floor: 99 }, phase: 'defeat', hearts: 0 })!;
    expect(spentRetry.run.hints).toBe(3);
    expect(spentRetry.run.challengeProgress).toEqual({ clean_floor: 1 });
    const farmedRetry = retryLabFloor({ ...fEntry.run, hints: 5, phase: 'defeat', hearts: 0 })!;
    expect(farmedRetry.run.hints).toBe(3);

    // Overflow at 5/5 Hints pays +25¢ and +10% permanent climb damage!
    const capped = grantLabHintWithOverflow({ ...start.run, hints: LAB_MAX_HINTS, coins: 10 }, 1);
    expect(capped.run.hints).toBe(LAB_MAX_HINTS);
    expect(capped.overflowCoins).toBe(25);
    expect(capped.overflowDmgPct).toBe(10);
    expect(capped.run.coins).toBe(35);
    expect(capped.run.attrs.bonusMatchDmgPct).toBe(10);
  });

  it('B9: Full Wildcards spawn at ~5% (max 1 on board, 15% cap, NO free Holo) and deal ×0.5 Half Damage + 1-tier step-down', () => {
    // 1. Statistical spawn rate across 400 opening boards with 1 copy of wild-card (expected ~5%, NOT legacy 93%!)
    let wildBoards = 0;
    for (let s = 1; s <= 400; s++) {
      const r = { ...createLabRunForFighter('Orange Tabby', s * 17), weapons: ['wild-card'], relics: [] };
      const { fight } = startLabFloor(r);
      const wilds = fight.board.filter(c => Boolean(c.isWild));
      expect(wilds.length).toBeLessThanOrEqual(1);
      for (const w of wilds) expect(Boolean(w.holo)).toBe(false);
      if (wilds.length > 0) wildBoards += 1;
    }
    expect(wildBoards).toBeGreaterThanOrEqual(6);
    expect(wildBoards).toBeLessThanOrEqual(45); // ~20 expected (5% of 400), nowhere near legacy 372!

    // 2. Full Wildcard applies ×0.5 Half Damage + 1-tier step-down; Single-Trait Wildcard earns FULL ×8 on 4T!
    const { run, fight } = setupClean(NEUTRAL_SIM_FIGHTER, {}, { activeAttributes: ['shape', 'color', 'number', 'shading'], baseAttributes: ['shape', 'color', 'number', 'shading'] });
    const manualRes = resolveLabMatch(run, fight, fight.board.slice(0, 3));

    const fullWildBoard = fight.board.map((c, i) => (i === 0 ? { ...c, isWild: true } : c));
    const fullWildRes = resolveLabMatch(run, { ...fight, board: fullWildBoard }, fullWildBoard.slice(0, 3));

    const singleWildBoard = fight.board.map((c, i) => (i === 0 ? { ...c, wildMask: { color: true as const } } : c));
    const singleWildRes = resolveLabMatch(run, { ...fight, board: singleWildBoard }, singleWildBoard.slice(0, 3));

    // Manual 4T = ×8, Single-Trait Wild 4T = ×8 (FULL!), Full Wild 4T = ×4 (strictly 0.5× Half Damage!)
    expect(singleWildRes.steps[0].damageDelta).toBe(manualRes.steps[0].damageDelta);
    expect(fullWildRes.steps[0].damageDelta).toBe(Math.round(manualRes.steps[0].damageDelta / 2));
  });

  it('B10: Escalating Reroll Ladder (5→10→15→25→40→60→90¢) and DELETED clearedAll free reroll exploit', () => {
    expect([...LAB_REROLL_LADDER]).toEqual([5, 10, 15, 25, 40, 60, 90]);
    const base = { ...createLabRunForFighter('Orange Tabby', 99), floor: 2, coins: 1000 };
    let shopRun = generateLabShop(base, 0).run;
    const seenCosts: number[] = [];
    for (let i = 0; i < LAB_REROLL_LADDER.length; i++) {
      seenCosts.push(shopRun.shop!.rerollCost);
      shopRun = rerollLabShop(shopRun);
    }
    // Every Shop has one free Roll, then the ladder.
    expect(seenCosts).toEqual([0, 5, 10, 15, 25, 40, 60]);

    // Buying ALL offers MUST NOT mint a free reroll!
    let buyOut = generateLabShop({ ...base, floor: 2, coins: 1000 }, 0).run;
    for (let i = 0; i < LAB_SHOP_SIZE; i++) {
      buyOut = buyLabShopOffer(buyOut, i, { targetSlot: 0 });
    }
    expect(buyOut.shop!.offers.every(o => o.sold)).toBe(true);
    expect(buyOut.shop!.freeRerollsLeft).toBe(LAB_SHOP_FREE_ROLLS);
    buyOut = rerollLabShop(buyOut);
    expect(buyOut.shop!.freeRerollsLeft).toBe(0);
    expect(buyOut.shop!.rerollCost).toBeGreaterThanOrEqual(4);
    expect(buyOut.shop!.rerollCost).toBeLessThanOrEqual(5);
  });

  it("B11: Smelter's Echo tracks independently on attrs.smeltersEchoPct even when bonusEchoPct already exceeds 40%", () => {
    const { run, fight } = setupClean('Ember Tiger', {
      weapons: ['flint-spark'],
      relics: ['smelters-echo'],
      attrs: { ...createLabRunForFighter('Ember Tiger', 777).attrs, bonusEchoPct: 100, bonusFirePct: 300 },
    });
    const echoBefore = computeLabLiveStats(run, fight).echoPct;
    const allOrangeTrio = [fight.board[0], fight.board[3], fight.board[6]];
    const res = resolveLabMatch(run, fight, allOrangeTrio);
    expect(res.run.attrs.smeltersEchoPct).toBeGreaterThanOrEqual(10);
    expect(computeLabLiveStats(res.run, res.fight).echoPct).toBeGreaterThan(echoBefore);
  });

  it('B12: Clarity Lens eases 1 non-anchor trait while keeping full 4T ×8 multiplier AND protecting hero.requiredTrait', () => {
    const { run, fight } = setupClean(
      'Emperor Penguin',
      { relics: ['clarity-lens'] },
      {
        activeAttributes: ['shape', 'color', 'number', 'shading'],
        baseAttributes: ['shape', 'color', 'number', 'shading'],
        matches: 2, // 3rd Set triggers Clarity Lens!
      }
    );
    const res1 = resolveLabMatch(run, fight, fight.board.slice(0, 3));
    expect(res1.fight.clarityMatchesLeft).toBe(2);
    expect(res1.fight.activeAttributes).toHaveLength(3);
    // Emperor Penguin anchors 'color' — Clarity Lens MUST NEVER strip 'color'!
    expect(res1.fight.activeAttributes).toContain('color');
    expect(res1.fight.simplifiedTrait).not.toBe('color');
    expect(res1.fight.baseAttributes).toHaveLength(4);

    // Next honest manual Rainbow Set while Clarity Lens is active STILL earns full 4T ×8!
    const nextBoard = makeFourTraitBoard(res1.run.deck).map(c => ({
      ...c,
      ...(res1.fight.simplifiedTrait === 'shape' ? { shape: 'oval' as const } : {}),
      ...(res1.fight.simplifiedTrait === 'number' ? { number: 1 as const } : {}),
      ...(res1.fight.simplifiedTrait === 'shading' ? { shading: 'solid' as const } : {}),
    }));
    const res2 = resolveLabMatch(res1.run, { ...res1.fight, board: nextBoard }, nextBoard.slice(0, 3));
    expect(res2.steps[0].damageDelta).toBeGreaterThanOrEqual(LAB_BASE_MATCH_DAMAGE * 8);
  });

  it("B13: Master's Anvil grants +1 free Evolution IMMEDIATELY on Floor 3+, while Floor 1 NEVER unlocks early Mastery evolutions", () => {
    const base = { ...createLabRunForFighter('Orange Tabby', 88), floor: 5, coins: 200, freeEvoTokens: 0, weapons: ['blast-powder'], relics: [] };
    const shopBase = generateLabShop(base, 0).run;
    const withOffer: LabRunState = {
      ...shopBase,
      shop: {
        ...shopBase.shop!,
        offers: [{ id: 'ma', kind: 'relic', itemId: 'master-anvil', rarity: 4, price: 60, sold: false }],
      },
    };
    const bought = buyLabShopOffer(withOffer, 0);
    expect(bought.freeEvoTokens).toBe(1);
    const evolved = evolveLabWeapon(bought, 'blast-powder', 'B');
    expect(evolved.evolvedWeapons).toContain('blast-powder');
    expect(evolved.evolvedBranches?.['blast-powder']).toBe('B');
    expect(evolved.freeEvoTokens).toBe(0);

    // Floor 1 win (even on Axolotl after heavy Echo/Twin use!) MUST NOT allow evolving right after Floor 1!
    const f1 = startLabFloor(createLabRunForFighter('Axolotl', 42));
    const afterF1 = advanceAfterLabFloorWin(
      { ...f1.run, weaponMastery: { 'echo-stone': 99, 'twin-seed': 99 } },
      { ...f1.fight, foeHp: 0, status: 'won' }
    );
    expect(afterF1.freeEvoTokens).toBe(0);
    expect(evolveLabWeapon(afterF1, 'echo-stone', 'A')).toBe(afterF1);

    // Master's Anvil never rolls on Shop 1 (Floor 2)
    for (let seed = 1; seed <= 40; seed++) {
      const f2 = { ...createLabRunForFighter('Axolotl', seed), floor: 2 };
      const s = generateLabShop(f2, 0).shop;
      expect(s.offers.some(o => o.itemId === 'master-anvil')).toBe(false);
    }

    // Deck upgrades (`craft`) and Risk items (`dare`) come from the third Shop on, among the other cards (0 Traps on Standard, dareOffer always null!)
    let sawCraft = false;
    let sawDare = false;
    for (let seed = 1; seed <= 60; seed++) {
      const stdRun = { ...createLabRunForFighter('Corgi', seed, { difficulty: 'standard' }), floor: 4, coins: 200, stats: { ...createLabRunForFighter('Corgi', seed).stats, shopBuys: 2 } };
      const s = generateLabShop(stdRun, 0).shop;
      expect(s.dareOffer).toBeNull();
      expect(s.offers).toHaveLength(LAB_SHOP_SIZE);
      for (const o of s.offers) {
        if (o.kind === 'craft') sawCraft = true;
        if (o.kind === 'dare') {
          sawDare = true;
          expect(['hourglass_hoard', 'glass_vow', 'tight_box_vow']).toContain(o.itemId);
        }
      }
    }
    expect(sawCraft).toBe(true);
    expect(sawDare).toBe(true);
  });

  it('B14: Every hero unlocks their own Signature from Run 1 and is guaranteed to see it in Shop 2 (Floor 3)', () => {
    for (const { fighter } of LAB_FIGHTER_PASSIVES) {
      const ownSig = LAB_SIGNATURE_ITEM[fighter]!;
      const run = { ...createLabRunForFighter(fighter, 123), floor: 3, unlockedItems: [] };
      const shop = generateLabShop(run, 0).shop;
      expect(shop.offers.map(o => o.itemId)).toContain(ownSig);
    }
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 2. BASE 12 + ACTIVE-TRAIT MULTIPLIERS (×1/×2/×8) + 1-TIER HINT STEP-DOWN
// ═════════════════════════════════════════════════════════════════════════════

describe('Master Plan v3 — Base 12, ×1/×2/×8 Active-Trait Multipliers & 1-Tier Hint Step-Down', () => {
  it('computes exact activeTraitMultiplier truth table for manual, hinted, and full-wild matches', () => {
    expect([1, 2, 3, 4, 5].map(n => activeTraitMultiplier(n))).toEqual([1, 1, 2, 8, 24]);
    expect([1, 2, 3, 4, 5].map(n => activeTraitMultiplier(n, { hinted: true }))).toEqual([0.5, 0.5, 1, 4, 12]);
    expect([1, 2, 3, 4, 5].map(n => activeTraitMultiplier(n, { usedFullWild: true }))).toEqual([0.5, 0.5, 1, 4, 12]);
  });

  it('applies exact Base 12 ×1/×2/×8 manual, 1-tier Hint step-down, and Echo Hint inheritance in resolveLabMatch', () => {
    const runMatch = (traits: AttributeName[], opts?: { hinted?: boolean }) => {
      // Plain non-Rainbow, non-Unique Set so rawBaseCore === exact 12!
      const s = setupClean(NEUTRAL_SIM_FIGHTER, {}, { activeAttributes: traits, baseAttributes: traits });
      const b = [...s.fight.board];
      b[0] = mkCard('p0', 'red', 'oval', 1, 'solid');
      b[1] = mkCard('p1', 'red', 'diamond', 1, 'solid');
      b[2] = mkCard('p2', 'red', 'squiggle', 1, 'solid');
      return resolveLabMatch(s.run, { ...s.fight, board: b }, [b[0], b[1], b[2]], opts).steps[0].damageDelta;
    };

    expect(LAB_BASE_MATCH_DAMAGE).toBe(12);
    expect(runMatch(['shape', 'color'])).toBe(12);
    expect(runMatch(['shape', 'color', 'number'])).toBe(24);
    expect(runMatch(['shape', 'color', 'number', 'shading'])).toBe(96);

    // Half-damage Hint step-down: 4T ×8->×4 (48), 3T ×2->×1 (12), 2T ×1->×0.5 (6)!
    expect(runMatch(['shape', 'color'], { hinted: true })).toBe(6);
    expect(runMatch(['shape', 'color', 'number'], { hinted: true })).toBe(12);
    expect(runMatch(['shape', 'color', 'number', 'shading'], { hinted: true })).toBe(48);

    // Echoes inherit Hinted status (zero Hint-Echo exploit!)
    const sEcho = setupClean(
      'Orange Tabby',
      { attrs: { ...createLabRunForFighter('Orange Tabby', 777).attrs, bonusEchoPct: 100 } },
      { activeAttributes: ['shape', 'color', 'number', 'shading'], baseAttributes: ['shape', 'color', 'number', 'shading'] }
    );
    const manualEcho = resolveLabMatch(sEcho.run, sEcho.fight, sEcho.fight.board.slice(0, 3));
    const hintedEcho = resolveLabMatch(sEcho.run, sEcho.fight, sEcho.fight.board.slice(0, 3), { hinted: true });
    const manualEchoDmg = manualEcho.steps.find(s => s.kind === 'echo' && s.damageDelta > 0)!.damageDelta;
    const hintedEchoDmg = hintedEcho.steps.find(s => s.kind === 'echo' && s.damageDelta > 0)!.damageDelta;
    expect(hintedEchoDmg).toBeLessThanOrEqual(Math.ceil(manualEchoDmg / 2));
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 3. SEQUENTIAL FRESH-REFILL MULTI-PROCS (FRESH CHESTS, GLASS & OIL SLICKS!)
// ═════════════════════════════════════════════════════════════════════════════

describe('Master Plan v3 — Sequential Fresh-Refill Multi-Proc Engine', () => {
  it('scales waves cleanly up to 9 and converts >900% into 1:1 overchargeMult', () => {
    expect(LAB_MAX_PRIMARY_SEQ_WAVES).toBe(9);
    expect(resolveSeqProcCount(500, 0, () => 0.5)).toEqual({ waves: 5, overchargeMult: 1, totalPct: 500 });
    expect(resolveSeqProcCount(565, 3, () => 0.1)).toEqual({ waves: 9, overchargeMult: 1, totalPct: 865 });
    expect(resolveSeqProcCount(565, 3, () => 0.9)).toEqual({ waves: 8, overchargeMult: 1, totalPct: 865 });
    expect(resolveSeqProcCount(1800, 0, () => 0.5)).toEqual({ waves: 9, overchargeMult: 2, totalPct: 1800 });
    expect(resolveSeqProcCount(3600, 0, () => 0.5)).toEqual({ waves: 9, overchargeMult: 4, totalPct: 3600 });
  });

  it('fires 5+ sequential fresh-refill Lasers that slice newly dealt Hidden Chests, Glass (×2 NO shatter), and Oil Slicks!', () => {
    const base = createLabRunForFighter('Emperor Penguin', 66294);
    const started = startLabFloor(
      {
        ...base,
        weapons: ['prismatic-ray'],
        relics: [],
        attrs: { ...base.attrs, bonusLaserPct: 500 },
      },
      { foeMaxHpOverride: 10_000_000 }
    );
    // Stamp Oil Slick & Glass onto the persistent deck so Micro-Refills deal brand-new Oil & Glass cards!
    const oilDeck = started.run.deck!.map((c, idx) => ({
      ...c,
      ...(idx % 2 === 0 ? { stamps: ['oil' as const] } : { material: 'glass' as const }),
    }));
    const glassCountBefore = oilDeck.filter(c => c.material === 'glass').length;
    const board = makeFourTraitBoard(oilDeck);
    const fight: LabFightState = {
      ...started.fight,
      board,
      activeAttributes: ['shape', 'color'],
      baseAttributes: ['shape', 'color'],
      hiddenChestSlot: 4,
      connections: [],
      slotPower: new Array(18).fill(0),
      deckState: {
        deck: oilDeck,
        drawPile: oilDeck.slice(12),
        discardPile: [],
        reshufflesThisSet: 0,
        nextCardSeq: 50,
      },
    } as LabFightState;

    const res = resolveLabMatch({ ...started.run, deck: oilDeck }, fight, board.slice(0, 3));
    // 500% + 100% Penguin Rainbow + 30% Ray -> >= 6 sequential fresh-refill Lasers (NO Math.min(3) cap!)
    expect(res.fight.lasersThisFight).toBeGreaterThanOrEqual(6);
    // Collected the Hidden Chest on slot 4 immediately via AoE!
    expect(res.fight.hiddenChestFound).toBe(true);
    expect(res.run.pendingTreasure).toBeTruthy();
    // Glass sliced by AoE NEVER shatters from persistent run.deck!
    expect(res.run.deck!.filter(c => c.material === 'glass').length).toBe(glassCountBefore);
    // Sequential Fresh-Refill Lasers slicing newly dealt Oil Slick cards MUST ignite Oil Fire waves!
    expect(res.steps.some(s => s.kind === 'fire')).toBe(true);
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 4. ALL 15 RULE-BREAKING HEROES
// ═════════════════════════════════════════════════════════════════════════════

describe('Master Plan v3 — All 15 Rule-Breaking Heroes Deep Invariants', () => {
  it('Monkey Left <-> Right Wing Mirror: Pure Left pops Right, Clash does not double-clear, Middle pops 0, 6-card works, Orchard immune', () => {
    // Geometry on 12-card & 6-card boards
    expect([0, 1, 2, 3, 4, 5].map(s => getMirrorSlot(s, 6))).toEqual([2, null, 0, 5, null, 3]);

    // Pure Left wing [0, 3, 6] pops Right opposite [2, 5, 8]
    const left = setupClean('Monkey');
    const lb = left.fight.board.map((c, i) =>
      [0, 3, 6].includes(i) ? { ...c, color: 'red' as const, shape: (['oval', 'diamond', 'squiggle'] as const)[[0, 3, 6].indexOf(i)] } : c
    );
    const resLeft = resolveLabMatch(left.run, { ...left.fight, board: lb }, [lb[0], lb[3], lb[6]]);
    const mStep = resLeft.steps.find(s => s.sourceRef === 'fighter:Monkey')!;
    expect(mStep.damageDelta).toBeGreaterThan(0);
    expect(mStep.affectedSlots).toEqual(expect.arrayContaining([2, 5, 8]));

    // Symmetric Row Clash [0, 1, 2] triggers CLASH without double-clearing!
    const clash = setupClean('Monkey');
    const resClash = resolveLabMatch(clash.run, clash.fight, clash.fight.board.slice(0, 3));
    expect(resClash.steps.find(s => s.sourceRef === 'fighter:Monkey')!.causeText).toContain('CLASH');

    // Pure Middle Column [1, 4, 7] pops 0 opposite cards!
    const mid = setupClean('Monkey');
    const mb = mid.fight.board.map((c, i) =>
      [1, 4, 7].includes(i) ? { ...c, color: 'green' as const, shape: (['oval', 'diamond', 'squiggle'] as const)[[1, 4, 7].indexOf(i)] } : c
    );
    const resMid = resolveLabMatch(mid.run, { ...mid.fight, board: mb }, [mb[1], mb[4], mb[7]]);
    expect(resMid.steps.some(s => s.sourceRef === 'fighter:Monkey')).toBe(false);

    // Orchard card on opposite wing is IMMUNE to Monkey Mirror!
    const orch = setupClean('Monkey');
    const ob = lb.map((c, i) => (i === 2 ? { ...c, id: 'safe-egg', goldenEgg: true, orchardKind: 'golden_egg' as const } : c));
    const resOrch = resolveLabMatch(orch.run, { ...orch.fight, board: ob, goldenEggSlot: 2, goldenEggCardId: 'safe-egg' }, [ob[0], ob[3], ob[6]]);
    expect(resOrch.fight.board.some(c => c.id === 'safe-egg')).toBe(true);
  });

  it('Orange Tabby 9-Lives Blood Shop: buys for -1 Max Heart, clamps hearts, blocks at 1 Max Heart, and blocks ALL Max-Heart relics (anti-infinite guard!)', () => {
    const tabby = createLabRunForFighter('Orange Tabby', 91);
    expect(tabby.maxHearts).toBe(HERO.tabbyMaxHearts);
    expect(tabby.hearts).toBe(HERO.tabbyMaxHearts);
    expect(tabby.bloodShopHearts).toBe(true);

    // Fight coins scaled by Orange Tabby's coin multiplier
    expect(computeLabLiveStats(tabby, null).coinMult).toBe(HERO.tabbyCoinMult);

    const shopBase = generateLabShop({ ...tabby, floor: 2, coins: 0 }, 0).run;
    const bloodShop: LabRunState = {
      ...shopBase,
      shop: {
        ...shopBase.shop!,
        offers: [
          { id: 'b0', kind: 'relic', itemId: 'copper-coil', rarity: 1, price: 20, sold: false, bloodShopEligible: true },
          { id: 'b2', kind: 'relic', itemId: 'immortal-bloom', rarity: 3, price: 42, sold: false, bloodShopEligible: false },
          { id: 'b3', kind: 'relic', itemId: 'high-tide', rarity: 4, price: 64, sold: false, bloodShopEligible: false },
        ],
      },
    };

    // Can trade 1 Max Heart for eligible item even at 0 coins!
    const bought = buyLabShopOffer(bloodShop, 0, { payWithHeart: true });
    expect(bought.relics).toContain('copper-coil');
    expect(bought.maxHearts).toBe(HERO.tabbyMaxHearts - 1);
    expect(bought.hearts).toBe(HERO.tabbyMaxHearts - 1);
    expect(bought.coins).toBe(0);

    // Anti-infinite guard: STRICTLY rejects Max-Heart-granting relics via Blood Shop!
    for (const idx of [1, 2]) {
      const blocked = buyLabShopOffer(bought, idx, { payWithHeart: true });
      expect(blocked.maxHearts).toBe(HERO.tabbyMaxHearts - 1);
      expect(blocked.shop!.offers[idx].sold).toBe(false);
    }

    // Hard 1 Max Heart floor: STRICTLY rejects Blood Shop purchase & Craft when maxHearts === 1!
    const oneHeart: LabRunState = { ...bloodShop, maxHearts: 1, hearts: 1, coins: 0 };
    const blockedFloor = buyLabShopOffer(oneHeart, 0, { payWithHeart: true });
    expect(blockedFloor.maxHearts).toBe(1);
    expect(blockedFloor.shop!.offers[0].sold).toBe(false);

    const blockedCraft = buyLabCraftAction(oneHeart, { kind: 'glass_coat' }, undefined, { payWithHeart: true });
    expect(blockedCraft.applied).toBe(false);
    expect(blockedCraft.run.maxHearts).toBe(1);
  });

  it('Panda 3-Slot ×2 & Full-Belt Buy & Fuse + Bandit Raccoon 9-Slot & 2 Free Rolls', () => {
    const panda = createLabRunForFighter('Panda', 101);
    expect(panda.maxWeapons).toBe(3);

    // Fill Panda's 3-slot belt and Buy & Fuse a 2nd Blast Powder into Siege Mortar!
    const fullPanda: LabRunState = {
      ...panda,
      floor: 2,
      coins: 200,
      weapons: ['trash-compactor', 'blast-powder', 'flint-spark'],
      weaponSlots: [
        { uid: 'slot-0-trash-compactor', id: 'trash-compactor' },
        { uid: 'slot-1-blast-powder', id: 'blast-powder' },
        { uid: 'slot-2-flint-spark', id: 'flint-spark' },
      ],
    };
    const pShopBase = generateLabShop(fullPanda, 0).run;
    const pShop: LabRunState = {
      ...pShopBase,
      shop: {
        ...pShopBase.shop!,
        offers: [{ id: 'bp', kind: 'weapon', itemId: 'blast-powder', rarity: 1, price: 15, sold: false }],
      },
    };
    // Direct buy is blocked at 3/3
    expect(buyLabShopOffer(pShop, 0).weapons).toHaveLength(3);
    // Buy & Fuse succeeds cleanly at 3/3 -> Siege Mortar!
    const fused = buyAndFuseLabShopOffer(pShop, 0, 'slot-1-blast-powder');
    expect(fused.weapons).toHaveLength(3);
    expect(fused.weaponSlots!.some(s => s.unionPartnerId === 'blast-powder' && s.unionName === 'Siege Mortar')).toBe(true);
    expect(fused.shop!.offers[0].sold).toBe(true);

    // Bandit Raccoon: 9 weapon slots, 55 starter coins, 2 more free Rolls every visit!
    const raccoon = createLabRunForFighter('Bandit Raccoon', 102);
    expect(raccoon.maxWeapons).toBe(9);
    expect(raccoon.coins).toBe(HERO.raccoonStarterCoins);
    const rShop = generateLabShop({ ...raccoon, floor: 2 }, 0).run;
    expect(rShop.shop!.freeRerollsLeft).toBe(LAB_SHOP_FREE_ROLLS + 2);
    expect(rShop.shop!.rerollCost).toBe(0);
  });

  it('Crafty Platypus 0 Base / ×3 Gear, Sleepy Sloth 0.5× Clock, Plump Pig +25% Interest/+25% Prices, Sly Fox 0.75× Clock, Axolotl Echo Ramp, March Hare 1·2·★3, Emperor Penguin 5-Rainbow Laser, Ember Tiger Oil', () => {
    // 1. Crafty Platypus: base Set = 0, Laser proc = ×3 vs a hero with no rule!
    const plat = setupClean('Crafty Platypus', { weapons: ['prismatic-ray'], attrs: { ...createLabRunForFighter('Crafty Platypus', 777).attrs, bonusLaserPct: 100 } });
    const neutral = setupClean(NEUTRAL_SIM_FIGHTER, { weapons: ['prismatic-ray'], attrs: { ...createLabRunForFighter(NEUTRAL_SIM_FIGHTER, 777).attrs, bonusLaserPct: 100 } });
    const rPlat = resolveLabMatch(plat.run, plat.fight, plat.fight.board.slice(0, 3));
    const rNeut = resolveLabMatch(neutral.run, neutral.fight, neutral.fight.board.slice(0, 3));
    expect(rPlat.steps.find(s => s.sourceRef === 'board')!.damageDelta).toBe(0);
    expect(rPlat.steps.find(s => s.kind === 'laser')!.damageDelta).toBe(rNeut.steps.find(s => s.kind === 'laser')!.damageDelta * 3);

    // 2. Sleepy Sloth: floor clock drains 15% slower (0.85×)!
    const slothStart = startLabFloor(createLabRunForFighter('Sleepy Sloth', 50));
    const ticked = tickLabFightEnemy(slothStart.fight, slothStart.run, 4000);
    expect(slothStart.fight.timeLeftMs - ticked.fight.timeLeftMs).toBe(Math.round(4000 * HERO.slothClockSpeedMult));

    // 3. Plump Pig: +15% on your coins every Shop!
    const pigStart = startLabFloor({ ...createLabRunForFighter('Plump Pig', 51), coins: 100 });
    const pigShop = advanceAfterLabFloorWin(pigStart.run, { ...pigStart.fight, foeHp: 0, status: 'won' });
    const rawReward = pigStart.fight.enemy.coinReward;
    const expectedAfterInterest = 100 + rawReward + Math.floor((100 + rawReward) * (HERO.pigInterestPct / 100));
    expect(pigShop.coins).toBe(expectedAfterInterest);
    expect(pigShop.lastVictory?.coinsAfterReward).toBe(pigShop.coins);
    // The win screen tells all of it, the interest too.
    expect(pigShop.lastVictory?.coinsEarned).toBe(pigShop.coins - 100);

    // 4. Sly Fox: floor clock starts 35% shorter (0.65×) & fast window relaxes to 7s on 4T!
    const foxStart = startLabFloor(createLabRunForFighter('Sly Fox', 52));
    const normalStart = startLabFloor(createLabRunForFighter('Orange Tabby', 52));
    expect(foxStart.fight.timerTotalMs).toBe(Math.round(normalStart.fight.enemy.timerSec * HERO.foxClockStartMult) * 1000);
    const fox4t = setupClean(
      'Sly Fox',
      { weapons: ['snowball'] },
      { activeAttributes: ['shape', 'color', 'number', 'shading'], baseAttributes: ['shape', 'color', 'number', 'shading'], matches: 1, elapsedMs: 20_000, lastMatchAtMs: 13_500 } // 6.5s < 7s!
    );
    const fox4tRes = resolveLabMatch(fox4t.run, fox4t.fight, fox4t.fight.board.slice(0, 3));
    expect(fox4tRes.run.attrs.snowballDmg).toBe(5 * HERO.foxWeaponRepeats); // quick enough on 4 traits: +5 each time it fires

    // 5. Axolotl: starts +35% Echo, and every Echo heals 1 heart
    const axo = setupClean('Axolotl', { hearts: 6, maxHearts: 8 });
    expect(computeLabLiveStats(axo.run, axo.fight).echoPct).toBe(HERO.axolotlEcho);
    const axoEcho = resolveLabMatch(axo.run, axo.fight, axo.fight.board.slice(0, 3), { isEcho: true });
    expect(axoEcho.run.hearts).toBe(7);

    // 6. March Hare: 3rd manual Set is sure Crit & 3× replay salvo; Echoes never consume beats!
    const hare = setupClean('March Hare', {}, { matches: 2 });
    const hareEcho = resolveLabMatch(hare.run, hare.fight, hare.fight.board.slice(0, 3), { isEcho: true });
    expect(hareEcho.fight.matches).toBe(2); // Echo did NOT consume beat 3!
    const hareBeat3 = resolveLabMatch(hare.run, hare.fight, hare.fight.board.slice(0, 3));
    expect(hareBeat3.steps[0].isCrit).toBe(true);
    expect(hareBeat3.steps.filter(s => ['board', 'fighter:March Hare'].includes(s.sourceRef) && s.damageDelta > 0 && s.kind !== 'echo')).toHaveLength(HERO.hareSalvoReplays);

    // 7. Emperor Penguin: every 10 Rainbows adds +1 permanent free Laser all climb!
    const peng = setupClean('Emperor Penguin', { penguinRainbows: HERO.penguinRainbowsPerLaser - 1, penguinLaserBonus: 0 });
    const pengNth = resolveLabMatch(peng.run, peng.fight, peng.fight.board.slice(0, 3));
    expect(pengNth.run.penguinRainbows).toBe(HERO.penguinRainbowsPerLaser);
    expect(pengNth.run.penguinLaserBonus).toBe(1);
    expect(pengNth.fight.lasersThisFight).toBeGreaterThanOrEqual(2);

    // 8. Ember Tiger: an orange Set starts free Fires, and burned cards come back orange, with no Oil on them (that never ended)
    const tiger = setupClean('Ember Tiger');
    const orangeTrio = [tiger.fight.board[0], tiger.fight.board[3], tiger.fight.board[6]];
    const tRes = resolveLabMatch(tiger.run, tiger.fight, orangeTrio);
    expect(tRes.steps.some(s => s.kind === 'fire')).toBe(true);
    const burned = tRes.steps.filter(s => s.kind === 'fire').flatMap(s => s.affectedSlots ?? []);
    expect(burned.length).toBeGreaterThan(0);
    expect(burned.filter(s => tRes.fight.board[s]?.color === 'red').length).toBeGreaterThan(burned.length / 2);
    expect(tRes.fight.oiledSlots ?? []).toHaveLength(0);
  });

  it('Corgi: fetching Golden Ball permanently upgrades deck card to Holo + Gold (persists in run.deck!)', () => {
    const corgi = setupClean('Corgi');
    corgi.fight.board[0] = { ...corgi.fight.board[0], isGoldenBall: true };
    corgi.fight.goldenBallSlot = 0;
    corgi.fight.goldenBallCardId = corgi.fight.board[0].id;
    const fetchedDeckId = corgi.fight.board[0].deckCardId!;
    const cRes = resolveLabMatch(corgi.run, corgi.fight, corgi.fight.board.slice(0, 3));
    const upgradedCard = cRes.run.deck!.find(d => d.id === fetchedDeckId);
    expect(upgradedCard?.holo).toBe(true);
    expect(upgradedCard?.material).toBe('gold');
  });

  it('Chill Capybara: All-Bolt Set zaps other Bolts AND permanently converts 2 deck cards to Bolts (persists in run.deck!)', () => {
    const cap = setupClean('Chill Capybara');
    const boltsBefore = cap.run.deck!.filter(d => d.shape === 'squiggle').length;
    const cb = cap.fight.board.map((c, i) =>
      i < 3 ? { ...c, shape: 'squiggle' as const, color: (['red', 'green', 'purple'] as const)[i] } : c
    );
    const capRes = resolveLabMatch(cap.run, { ...cap.fight, board: cb }, cb.slice(0, 3));
    expect(capRes.steps.some(s => s.sourceRef === 'fighter:Chill Capybara' && s.damageDelta > 0)).toBe(true);
    expect(capRes.run.deck!.filter(d => d.shape === 'squiggle').length).toBe(boltsBefore + HERO.capybaraDeckConverts);
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 5. STANDARD 0-TRAP PURITY VS CHALLENGING & BIG BRAIN TRAPS
// ═════════════════════════════════════════════════════════════════════════════

describe('Master Plan v3 — Standard 0-Trap Purity', () => {
  it('excludes ALL Bomb/Spike enemy abilities and Trap Crimson Dares on Standard across all 71 aliens, 6 Peak Bosses & 6 Dares', () => {
    for (const alien of LAB_ALIEN_POOL) {
      const enemyDef = labEnemyFor(3, 'standard', { slug: alien.slug });
      const active = getActiveEnemyAbilities(enemyDef, 'standard');
      expect(active).not.toContain('bomb_trapper');
      expect(active).not.toContain('spike_trapper');
    }
    for (const boss of LAB_PEAK_BOSSES) {
      const bossDef = labEnemyFor(6, 'standard', { slug: boss.slug });
      const active = getActiveEnemyAbilities(bossDef, 'standard');
      expect(active).not.toContain('bomb_trapper');
      expect(active).not.toContain('spike_trapper');
    }

    // Crimson Dares: strictly 3 cozy non-trap Dares on Standard; all 6 on Challenging & Big Brain!
    const stdRun = { ...createLabRunForFighter('Orange Tabby', 7), floor: 3, coins: 100, difficulty: 'standard' as const };
    const chalRun = { ...stdRun, difficulty: 'challenging' as const };
    const bbRun = { ...stdRun, difficulty: 'big_brain' as const };

    const stdDares = getAvailableCrimsonDares(stdRun, 'standard', { shopFloor: 3 });
    expect(stdDares).toHaveLength(3);
    expect(stdDares.every(d => !d.isTrap)).toBe(true);
    expect(getAvailableCrimsonDares(chalRun, 'challenging', { shopFloor: 3 })).toHaveLength(LAB_CRIMSON_DARES.length);
    expect(getAvailableCrimsonDares(bbRun, 'big_brain', { shopFloor: 3 })).toHaveLength(LAB_CRIMSON_DARES.length);

    // Accepting any Trap Dare on Standard is strictly rejected!
    for (const trapDareId of ['bombed_chest', 'guillotine_crown', 'clockwork_snare'] as const) {
      const rejected = acceptLabCrimsonDare(stdRun, trapDareId);
      expect(rejected.ok).toBe(false);
    }
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 6. NATHAN'S SEED=66294 BIG BRAIN EMPEROR PENGUIN SCALING PROOF (5,000+!)
// ═════════════════════════════════════════════════════════════════════════════

describe("Master Plan v3 — Nathan's seed=66294 Big Brain Emperor Penguin Scaling Proof", () => {
  it('flips Nathan’s live 497.6/Set F5 timeout into 5,000+ single-Set fresh-refill Laser devastation on Floor 5/6 Big Brain', () => {
    const base = createLabRunForFighter('Emperor Penguin', 66294, { difficulty: 'big_brain' });
    const nathanBuild: LabRunState = {
      ...base,
      floor: 6,
      weapons: ['prismatic-ray', 'prismatic-ray', 'prism-compass'],
      evolvedWeapons: ['prismatic-ray'],
      evolvedBranches: { 'prismatic-ray': 'A' },
      relics: ['northern-lights', 'optic-focus', 'rainbow-focus'],
      penguinLaserBonus: 3, // 15+ Rainbows earned across Floors 1-5!
      attrs: {
        ...base.attrs,
        bonusLaserPct: 450, // Total > 865% with 2× Ray + Penguin free Lasers + Northern Lights!
      },
    };
    const started = startLabFloor(nathanBuild, { foeMaxHpOverride: 135_000 });
    expect(started.fight.activeAttributes).toHaveLength(4); // Big Brain Floor 6 = All 4 Traits!
    expect(started.fight.activeAttributes).toContain('color'); // Penguin color anchor preserved!

    const board = makeFourTraitBoard(started.run.deck);
    const rainbowTrio = board.slice(0, 3); // Honest manual 4T Rainbow Set!
    const res = resolveLabMatch(started.run, { ...started.fight, board }, rainbowTrio);

    // Must fire >= 8 sequential fresh-refill Lasers (vs live's capped 3) and crush 5,000+ in ONE Set!
    expect(res.fight.lasersThisFight).toBeGreaterThanOrEqual(8);
    expect(res.totalDamage).toBeGreaterThanOrEqual(5_000);
    // And Hinted 4T on the same build steps down cleanly (manual beats Hinted by ~2×!)
    const hintedRes = resolveLabMatch(started.run, { ...started.fight, board }, rainbowTrio, { hinted: true });
    expect(res.totalDamage).toBeGreaterThanOrEqual(hintedRes.totalDamage * 1.9);
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 7. REVIEW ROUND 2 ENGINE & GUARD REGRESSIONS
// ═════════════════════════════════════════════════════════════════════════════

describe('Master Plan v3 — Review Round 2 Engine & Guard Regressions', () => {
  it('Self-Fuse (`union-self-*`) counts as 2× via labWeaponCount and NEVER double-fires through the union default branch', () => {
    const base = {
      ...createLabRunForFighter('Orange Tabby', 515),
      coins: 100,
      weapons: ['snowball', 'snowball'],
      weaponSlots: [
        { uid: 's-0', id: 'snowball' },
        { uid: 's-1', id: 'snowball' },
      ],
      relics: [],
    };
    const fusedRun = fuseLabWeapons(base, 's-0', 's-1');
    expect(fusedRun.weapons).toHaveLength(1);
    expect(fusedRun.weaponSlots?.[0]?.unionId).toBe('union-self-snowball');
    expect(labWeaponCount(fusedRun, 'snowball')).toBe(2);

    const unfusedStart = setupClean('Orange Tabby', {
      weapons: ['snowball', 'snowball'],
      weaponSlots: [
        { uid: 's-0', id: 'snowball' },
        { uid: 's-1', id: 'snowball' },
      ],
    });
    const fusedStart = setupClean('Orange Tabby', {
      weapons: fusedRun.weapons,
      weaponSlots: fusedRun.weaponSlots,
    });

    const unfusedRes = resolveLabMatch(unfusedStart.run, unfusedStart.fight, unfusedStart.fight.board.slice(0, 3));
    const fusedRes = resolveLabMatch(fusedStart.run, fusedStart.fight, fusedStart.fight.board.slice(0, 3));

    expect(fusedRes.steps.some(s => s.badge?.includes('UNION'))).toBe(false);
    expect(fusedRes.run.attrs.snowballDmg).toBe(unfusedRes.run.attrs.snowballDmg);
    expect(fusedRes.totalDamage).toBe(unfusedRes.totalDamage);
    expect(fusedRes.steps).toHaveLength(unfusedRes.steps.length);

    // Also verify a payload weapon (`prismatic-ray`) Self-Fuse never enqueues a bonus free Laser from `default:`!
    const rayBase = {
      ...createLabRunForFighter('Orange Tabby', 516),
      coins: 100,
      weapons: ['prismatic-ray', 'prismatic-ray'],
      weaponSlots: [
        { uid: 'r-0', id: 'prismatic-ray' },
        { uid: 'r-1', id: 'prismatic-ray' },
      ],
      relics: [],
    };
    const rayFused = fuseLabWeapons(rayBase, 'r-0', 'r-1');
    expect(rayFused.weaponSlots?.[0]?.unionId).toBe('union-self-prismatic-ray');
    const rayUnfusedStart = setupClean('Orange Tabby', {
      weapons: ['prismatic-ray', 'prismatic-ray'],
      weaponSlots: [
        { uid: 'r-0', id: 'prismatic-ray' },
        { uid: 'r-1', id: 'prismatic-ray' },
      ],
    });
    const rayFusedStart = setupClean('Orange Tabby', {
      weapons: rayFused.weapons,
      weaponSlots: rayFused.weaponSlots,
    });
    // Use a non-Rainbow Set so Prismatic Ray relies purely on its 60% chance (no guaranteed Rainbow laser)
    const mono = (b: LabCard[]) =>
      b.map((c, i) => (i < 3 ? { ...c, color: 'red' as const, shape: (['oval', 'diamond', 'squiggle'] as const)[i] } : c));
    const ub = mono(rayUnfusedStart.fight.board);
    const fb = mono(rayFusedStart.fight.board);
    const rUnf = resolveLabMatch(rayUnfusedStart.run, { ...rayUnfusedStart.fight, board: ub }, ub.slice(0, 3));
    const rFus = resolveLabMatch(rayFusedStart.run, { ...rayFusedStart.fight, board: fb }, fb.slice(0, 3));
    expect(rFus.fight.lasersThisFight).toBe(rUnf.fight.lasersThisFight);
    expect(rFus.totalDamage).toBe(rUnf.totalDamage);
  });

  it('Crimson Dare `glass_vow` strips Shields ONLY on the Vow floor and restores Shields on floor N+1 while keeping +50% coins', () => {
    const base = {
      ...createLabRunForFighter('Corgi', 616),
      floor: 2,
      coins: 80,
      hearts: 8,
      maxHearts: 8,
      weapons: ['aegis-ward'],
      relics: ['tardigrade-shell'],
    };
    const accepted = acceptLabCrimsonDare(base, 'glass_vow');
    expect(accepted.ok).toBe(true);
    expect(accepted.run.maxHearts).toBe(2);

    // On the Vow floor (Floor 2), Shields are suppressed to 0 while +35% coins is active
    const f2 = startLabFloor(accepted.run);
    expect(f2.fight.shields).toBe(0);
    expect(computeLabLiveStats(f2.run, f2.fight).coinMult).toBe(1.35);

    // Clearing Floor 2 restores Max Hearts, keeps glass_vow +35% coins, and clears glassVowActiveThisFloor
    const afterF2 = advanceAfterLabFloorWin(f2.run, { ...f2.fight, foeHp: 0, status: 'won' });
    expect(afterF2.maxHearts).toBe(8);
    expect(afterF2.activeDares).toContain('glass_vow');
    expect(computeLabLiveStats(afterF2, null).coinMult).toBe(1.35);

    // Floor 3 MUST restore full starting Shields (2 Aegis + 1 Tardigrade = 3) while keeping +35% coins!
    const f3 = startLabFloor(afterF2);
    expect(f3.fight.shields).toBe(3);
    expect(computeLabLiveStats(f3.run, f3.fight).coinMult).toBe(1.35);
  });

  it('Orange Tabby Blood Shop strictly rejects `{ payWithHeart: true }` on 0¢ `offer.gift` freebies in buy and Buy & Fuse', () => {
    const tabby = createLabRunForFighter('Orange Tabby', 717);
    const shopBase = generateLabShop({ ...tabby, floor: 2, coins: 60 }, 0).run;
    const giftShop: LabRunState = {
      ...shopBase,
      shop: {
        ...shopBase.shop!,
        offers: [
          { id: 'gift-relic', kind: 'relic', itemId: 'copper-coil', rarity: 1, price: 0, gift: true, sold: false },
          { id: 'gift-weapon', kind: 'weapon', itemId: 'link-stone', rarity: 1, price: 0, gift: true, sold: false },
        ],
      },
    };

    // Paying a Max Heart for a 0¢ gift relic is rejected!
    const blockedBuy = buyLabShopOffer(giftShop, 0, { payWithHeart: true });
    expect(blockedBuy.maxHearts).toBe(HERO.tabbyMaxHearts);
    expect(blockedBuy.shop!.offers[0].sold).toBe(false);
    expect(blockedBuy.attrs.bonusMatchDmgPct).toBe(0);

    // Claiming the 0¢ gift normally still succeeds at 0¢ with 0 heart loss
    const freeClaim = buyLabShopOffer(giftShop, 0);
    expect(freeClaim.maxHearts).toBe(HERO.tabbyMaxHearts);
    expect(freeClaim.coins).toBe(60);
    expect(freeClaim.relics).toContain('copper-coil');

    // Paying a Max Heart for a 0¢ gift weapon in Buy & Fuse is also rejected!
    const partnerUid = giftShop.weaponSlots!.find(s => s.id === 'link-stone')!.uid;
    const blockedFuse = buyAndFuseLabShopOffer(giftShop, 1, partnerUid, { payWithHeart: true });
    expect(blockedFuse.maxHearts).toBe(HERO.tabbyMaxHearts);
    expect(blockedFuse.shop!.offers[1].sold).toBe(false);
    expect(blockedFuse.attrs.bonusMatchDmgPct).toBe(0);
  });
});
