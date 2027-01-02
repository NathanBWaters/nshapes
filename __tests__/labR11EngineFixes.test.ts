import fs from 'fs';
import path from 'path';
import {
  activateCrimsonDare,
  armBombedChestDare,
  armLethalDareTrap,
  createCrimsonDareRuntimeState,
} from '@/lab/bigBrainEngine';
import { LAB_PEAK_BOSSES } from '@/lab/catalog';
import { dealtBy } from '@/lab/credit';
import {
  buildLabClimbDamageStory,
  buildLabCoopDamageBreakdown,
  buildLabFloorDamageStory,
} from '@/lab/damageStory';
import {
  applyMirrorStampCopy,
  createFightDeckState,
  createInitialRunDeck,
  deckCardToBoardCard,
} from '@/lab/deckEngine';
import {
  applyCoopLabGift,
  applyLabMistake,
  createLabRunForFighter,
  ensureLabBoardHasSet,
  findValidLabSets,
  generateLabShop,
  isRelicFullyPausedByPureOptics,
  resolveLabMatch,
  startLabFloor,
  tickLabFightEnemy,
  type LabFightRuntimeState,
} from '@/lab/engine';
import { replaceStepDamageText, tellChain } from '@/lab/story';
import type { LabCard, LabDeckCard, LabFightState, LabRunState } from '@/lab/types';

const makeCard = (
  id: string,
  shape: LabCard['shape'],
  color: LabCard['color'],
  number: LabCard['number'] = 1,
  shading: LabCard['shading'] = 'solid',
  extra: Partial<LabCard> = {}
): LabCard => ({
  id,
  shape,
  color,
  number,
  shading,
  selected: false,
  material: 'paper',
  ...extra,
});

const makeDeckCard = (
  id: string,
  shape: LabDeckCard['shape'] = 'oval',
  color: LabDeckCard['color'] = 'red',
  number: LabDeckCard['number'] = 1,
  shading: LabDeckCard['shading'] = 'solid',
  extra: Partial<LabDeckCard> = {}
): LabDeckCard => ({
  id,
  shape,
  color,
  number,
  shading,
  material: 'paper',
  ...extra,
});

const makeCleanBoard = (count = 12): LabCard[] => {
  const shapes: LabCard['shape'][] = ['oval', 'squiggle', 'diamond'];
  const colors: LabCard['color'][] = ['red', 'green', 'purple'];
  const out: LabCard[] = [];
  for (let i = 0; i < count; i++) {
    out.push(
      makeCard(
        `r11-c-${i}`,
        shapes[i % 3],
        colors[Math.floor(i / 3) % 3],
        (((i % 3) + 1) as 1 | 2 | 3),
        'solid',
        { deckCardId: `d-${i}` }
      )
    );
  }
  return out;
};

describe('Round 11 Engine, Deck, Big-Brain, Story & DamageStory Fixes', () => {
  it('#1 (#722 #1): tar-detonator stays fully paused under Pure Optics without non-Blast Sticky payoff, and activates with one', () => {
    const base = createLabRunForFighter('Corgi', 11001, { difficulty: 'standard' });
    const pausedRun: LabRunState = {
      ...base,
      weapons: ['prismatic-ray'],
      weaponSlots: [{ uid: 'w-pr', id: 'prismatic-ray', level: 1 }],
      relics: ['pure-optics-rig', 'tar-detonator'],
    };
    expect(isRelicFullyPausedByPureOptics(pausedRun, 'tar-detonator')).toBe(true);

    let { run, fight } = startLabFloor(pausedRun, { foeMaxHpOverride: 99999 });
    for (let m = 0; m < 4; m++) {
      const sets = findValidLabSets(fight.board, fight.activeAttributes, { limit: 1 });
      expect(sets.length).toBeGreaterThan(0);
      const res = resolveLabMatch(run, fight, sets[0]);
      expect(res.valid).toBe(true);
      expect(res.steps.some(s => s.sourceRef === 'relic:tar-detonator')).toBe(false);
      expect(res.fight.board.some(c => (c.stickyCharges ?? 0) > 0)).toBe(false);
      run = res.run;
      fight = res.fight;
    }

    // Shop `hasStickyBuild` alignment: paused tar-detonator must NOT unlock Sticky-payoff relics (e.g. amber-hammer)
    const allShopRelicIds = new Set<string>();
    for (let seed = 1; seed <= 40; seed++) {
      const { shop } = generateLabShop({ ...pausedRun, seed, rngState: seed * 997, floor: 3 });
      for (const o of shop.offers) if (o.kind === 'relic') allShopRelicIds.add(o.itemId);
    }
    expect(allShopRelicIds.has('amber-hammer')).toBe(false);
    expect(allShopRelicIds.has('candy-cannon')).toBe(false);

    // With a non-Blast Sticky payoff (double-dip-sap), tar-detonator IS live on Match 2!
    const activeRun: LabRunState = {
      ...pausedRun,
      relics: ['pure-optics-rig', 'tar-detonator', 'double-dip-sap'],
    };
    expect(isRelicFullyPausedByPureOptics(activeRun, 'tar-detonator')).toBe(false);
    const activeStart = startLabFloor(activeRun, { foeMaxHpOverride: 99999 });
    const set1 = findValidLabSets(activeStart.fight.board, activeStart.fight.activeAttributes, { limit: 1 })[0];
    const r1 = resolveLabMatch(activeStart.run, activeStart.fight, set1);
    expect(r1.valid).toBe(true);
    const set2 = findValidLabSets(r1.fight.board, r1.fight.activeAttributes, { limit: 1 })[0];
    const r2 = resolveLabMatch(r1.run, r1.fight, set2);
    expect(r2.valid).toBe(true);
    expect(r2.steps.some(s => s.sourceRef === 'relic:tar-detonator')).toBe(true);
    expect(r2.fight.board.some(c => (c.stickyCharges ?? 0) > 0)).toBe(true);
  });

  it('#2 (#723 #1): orchardReplants never replants onto Boss Brain cards or armed hazards, even on saturated Horizon Monolith boards', () => {
    const base = createLabRunForFighter('Corgi', 11002, { difficulty: 'challenging' });
    const run: LabRunState = {
      ...base,
      floor: 6,
      weapons: ['greedy-chest', 'field-stone'],
      evolvedWeapons: ['greedy-chest', 'field-stone'],
      evolvedBranches: { 'greedy-chest': 'A', 'field-stone': 'B' },
      weaponSlots: [
        { uid: 'w-gc', id: 'greedy-chest', level: 1, evolvedBranch: 'A' },
        { uid: 'w-fs', id: 'field-stone', level: 1, evolvedBranch: 'B' },
      ],
    };
    const started = startLabFloor(run, { foeMaxHpOverride: 99999 });

    for (let trial = 0; trial < 20; trial++) {
      // Board where slots 0..2 match and harvest a Greedy Chest; slots 3..10 are hazards/Brains; only slot 11 is a Sticky non-hazard slot!
      const board: LabCard[] = [
        makeCard('m0', 'oval', 'red', 1, 'solid', { orchardKind: 'greedy_chest', orchardStacks: 2, chest: 100, chestCoins: 10 }),
        makeCard('m1', 'oval', 'green', 1, 'solid'),
        makeCard('m2', 'oval', 'purple', 1, 'solid'),
        makeCard('b3', 'squiggle', 'red', 2, 'solid', { isBrainCard: true }),
        makeCard('b4', 'diamond', 'green', 3, 'solid', { isBrainCard: true }),
        makeCard('h5', 'oval', 'red', 2, 'solid', { isBombedChest: true, isTrapBomb: true }),
        makeCard('h6', 'squiggle', 'green', 2, 'solid', { isTrapSpike: true }),
        makeCard('h7', 'diamond', 'purple', 2, 'solid', { isCursedChest: true }),
        makeCard('h8', 'oval', 'purple', 3, 'solid', { isTrapBomb: true }),
        makeCard('h9', 'squiggle', 'purple', 1, 'solid', { isBrainCard: true }),
        makeCard('h10', 'diamond', 'red', 1, 'solid', { isTrapSpike: true }),
        makeCard('ok11', 'oval', 'green', 3, 'solid', { stickyCharges: 2, health: 2 }),
      ];
      const res = resolveLabMatch(
        { ...started.run, rngState: 700 + trial * 37 },
        { ...started.fight, board, activeAttributes: ['shape', 'color'], baseAttributes: ['shape', 'color'] },
        [board[0], board[1], board[2]]
      );
      for (const c of res.fight.board) {
        if (c.orchardKind) {
          expect(c.isBrainCard).toBeFalsy();
          expect(c.isBombedChest).toBeFalsy();
          expect(c.isTrapBomb).toBeFalsy();
          expect(c.isTrapSpike).toBeFalsy();
          expect(c.isCursedChest).toBeFalsy();
        }
      }
    }
  });

  it('#3 (#723 #2): hourglass_hoard, deckCardToBoardCard, makeRandomCard, and Phoenix revive enforce Sticky × Hazard invariants & full materialization', () => {
    // (a) activateCrimsonDare('hourglass_hoard') prefers non-Sticky deck cards first
    const baseRun = createLabRunForFighter('Corgi', 11003, { difficulty: 'challenging' });
    const mixedDeck: LabDeckCard[] = [
      makeDeckCard('s0', 'oval', 'red', 1, 'solid', { stickyCharges: 2, stamps: ['sticky'] }),
      makeDeckCard('s1', 'oval', 'green', 1, 'solid', { stickyCharges: 2 }),
      makeDeckCard('s2', 'oval', 'purple', 1, 'solid', { stamps: ['sticky'] }),
      makeDeckCard('s3', 'squiggle', 'red', 2, 'solid', { stickyCharges: 2, stamps: ['sticky'] }),
      makeDeckCard('c4', 'squiggle', 'green', 2, 'solid'),
      makeDeckCard('c5', 'squiggle', 'purple', 2, 'solid'),
      makeDeckCard('c6', 'diamond', 'red', 3, 'solid'),
      makeDeckCard('c7', 'diamond', 'green', 3, 'solid'),
    ];
    const actMixed = activateCrimsonDare(
      { ...baseRun, floor: 3, coins: 100, deck: mixedDeck },
      'hourglass_hoard',
      'challenging'
    );
    expect(actMixed.ok).toBe(true);
    const cursedMixed = actMixed.run.deck!.filter(c => c.isCursedChest);
    expect(cursedMixed.map(c => c.id)).toEqual(['c4', 'c5', 'c6', 'c7']);

    // Fallback on all-Sticky deck strips BOTH stickyCharges and 'sticky' stamp
    const allStickyDeck = mixedDeck.slice(0, 5).map((c, i) => ({
      ...c,
      id: `as-${i}`,
      stickyCharges: 2,
      stamps: ['sticky' as const, 'oil' as const],
    }));
    const actFallback = activateCrimsonDare(
      { ...baseRun, floor: 3, coins: 100, deck: allStickyDeck },
      'hourglass_hoard',
      'challenging'
    );
    expect(actFallback.ok).toBe(true);
    const cursedFallback = actFallback.run.deck!.filter(c => c.isCursedChest);
    expect(cursedFallback).toHaveLength(4);
    for (const c of cursedFallback) {
      expect(c.stickyCharges).toBeUndefined();
      expect(c.stamps?.includes('sticky')).toBeFalsy();
      expect(c.stamps?.includes('oil')).toBe(true);
    }

    // (b) deckCardToBoardCard strips Dual Sticky on Chrysalis, Steel, Spike, Cursed Chest, and Bombed Chest
    const strippedCases: Partial<LabDeckCard>[] = [
      { isChrysalis: true },
      { material: 'steel' },
      { isTrapSpike: true },
      { isCursedChest: true },
      { isBombedChest: true },
    ];
    for (const extra of strippedCases) {
      const bc = deckCardToBoardCard(
        makeDeckCard('strip-test', 'oval', 'red', 1, 'solid', {
          ...extra,
          stickyCharges: 2,
          stamps: ['sticky', 'oil'],
        })
      );
      expect(bc.stickyCharges).toBeUndefined();
      expect(bc.health).toBeUndefined();
      expect(bc.stamps?.includes('sticky')).toBeFalsy();
    }

    // (c) Phoenix Feather revive wipe routes through deckCardToBoardCard + sapBonusRevive
    const phxDeck: LabDeckCard[] = [
      makeDeckCard('p-chrys', 'oval', 'red', 1, 'solid', { isChrysalis: true, stickyCharges: 2, stamps: ['sticky'] }),
      makeDeckCard('p-spike', 'oval', 'green', 1, 'solid', { isTrapSpike: true, stickyCharges: 2, stamps: ['sticky'] }),
      makeDeckCard('p-cursed', 'oval', 'purple', 1, 'solid', { isCursedChest: true, stickyCharges: 2, stamps: ['sticky'] }),
      makeDeckCard('p-stamponly', 'squiggle', 'red', 2, 'solid', { stamps: ['sticky'] }),
      makeDeckCard('p-marked', 'squiggle', 'green', 2, 'solid', { marked: true }),
      makeDeckCard('p-bombed', 'squiggle', 'purple', 2, 'solid', { isBombedChest: true, stickyCharges: 2, stamps: ['sticky'] }),
      ...createInitialRunDeck(() => 0.3).slice(0, 18),
    ];
    const phxRun: LabRunState = {
      ...baseRun,
      hearts: 1,
      weapons: [],
      weaponSlots: undefined,
      relics: ['phoenix-feather', 'double-dip-sap'],
      deck: phxDeck,
    };
    const phxStart = startLabFloor(phxRun, { foeMaxHpOverride: 99999 });
    const deterministicDrawDeck = createFightDeckState(phxDeck, () => 0.1, 1);
    // Put our 6 test cards at the exact top of drawPile so the revive wipe draws all 6 onto the board!
    const scriptedDeckState = {
      ...deterministicDrawDeck,
      drawPile: [...phxDeck.slice(0, 6), ...phxDeck.slice(6)],
      discardPile: [],
    };
    const wipeFight: LabFightRuntimeState = {
      ...(phxStart.fight as LabFightRuntimeState),
      board: makeCleanBoard(6),
      shields: 0,
      deckState: scriptedDeckState,
    };
    const afterRevive = applyLabMistake(phxStart.run, wipeFight);
    expect(afterRevive.phoenixSaved).toBe(true);
    const byDeckId = new Map(afterRevive.fight.board.map(c => [c.deckCardId, c]));

    const revChrys = byDeckId.get('p-chrys');
    expect(revChrys?.orchardKind).toBe('chrysalis');
    expect(revChrys?.stickyCharges).toBeUndefined();
    expect(revChrys?.stamps?.includes('sticky')).toBeFalsy();

    const revSpike = byDeckId.get('p-spike');
    expect(revSpike?.isTrapSpike).toBe(true);
    expect(revSpike?.stickyCharges).toBeUndefined();
    expect(revSpike?.stamps?.includes('sticky')).toBeFalsy();

    const revCursed = byDeckId.get('p-cursed');
    expect(revCursed?.isCursedChest).toBe(true);
    expect(revCursed?.stickyCharges).toBeUndefined();
    expect(revCursed?.stamps?.includes('sticky')).toBeFalsy();

    const revStampOnly = byDeckId.get('p-stamponly');
    expect(revStampOnly?.stickyCharges).toBe(3); // 2 base + 1 double-dip-sap
    expect(revStampOnly?.health).toBe(3);

    const revMarked = byDeckId.get('p-marked');
    expect(revMarked?.marked).toBe(true);
    expect(revMarked?.magnet).toBe(true);

    const revBombed = byDeckId.get('p-bombed');
    expect(revBombed?.isBombedChest).toBe(true);
    expect(revBombed?.isTrapBomb).toBe(true);
    expect(revBombed?.stickyCharges).toBeUndefined();
    expect(revBombed?.stamps?.includes('sticky')).toBeFalsy();
  });

  it('#4 (#723 #2 + #725 #2): armBombedChestDare and armLethalDareTrap strictly exclude Cursed Chest/Boss Brain and prefer clean unlinked slots', () => {
    const base = createLabRunForFighter('Corgi', 11004, { difficulty: 'challenging' });
    const started = startLabFloor({ ...base, floor: 6 }, { foeMaxHpOverride: 99999 });

    // 12-card board where slots 0..10 have hazards/Brains/Links/stamps/toys and ONLY slot 11 is completely clean!
    // All 12 slots belong to valid Sets on ['shape', 'color'] (every color × shape triple works!).
    const board: LabCard[] = [
      makeCard('d0', 'oval', 'red', 1, 'solid', { isCursedChest: true }),
      makeCard('d1', 'oval', 'green', 1, 'solid', { isBrainCard: true }),
      makeCard('d2', 'oval', 'purple', 1, 'solid', { stamps: ['oil'] }),
      makeCard('d3', 'oval', 'red', 1, 'solid', { stamps: ['powder'] }),
      makeCard('d4', 'oval', 'green', 1, 'solid', { isMirrorSplitter: true }),
      makeCard('d5', 'oval', 'purple', 1, 'solid', { bounty: 12 }),
      makeCard('d6', 'oval', 'red', 1, 'solid', { marked: true, magnet: true }),
      makeCard('d7', 'oval', 'green', 1, 'solid', { isGoldenBall: true }),
      makeCard('d8', 'oval', 'purple', 1, 'solid', { stickyCharges: 2, health: 2 }),
      makeCard('d9', 'oval', 'red', 1, 'solid'), // Linked endpoint
      makeCard('d10', 'oval', 'green', 1, 'solid'), // hiddenChestSlot
      makeCard('d11', 'oval', 'purple', 1, 'solid'), // ONLY clean slot!
    ];
    const testFight: LabFightState = {
      ...started.fight,
      board,
      activeAttributes: ['shape', 'color'],
      baseAttributes: ['shape', 'color'],
      connections: [{ id: 'conn-1', createdAt: 0, positionA: 9, positionB: 2 }],
      hiddenChestSlot: 10,
    };

    for (let i = 0; i < 20; i++) {
      const r = () => (i * 0.047) % 1;
      const bc = armBombedChestDare(testFight, 'challenging', r, 'Corgi', createCrimsonDareRuntimeState(), 0);
      expect(bc.armed).toBe(true);
      expect(bc.trapSlot).toBe(11);

      const lt = armLethalDareTrap(testFight, 'guillotine_crown', 'challenging', r, 'Corgi', createCrimsonDareRuntimeState(), 1000);
      expect(lt.armed).toBe(true);
      expect(lt.trapSlot).toBe(11);
    }

    // Strict exclusion: board containing ONLY Cursed Chests & Boss Brains refuses to arm!
    const allExcludedFight: LabFightState = {
      ...testFight,
      board: [
        makeCard('x0', 'oval', 'red', 1, 'solid', { isCursedChest: true }),
        makeCard('x1', 'oval', 'green', 1, 'solid', { isBrainCard: true }),
        makeCard('x2', 'oval', 'purple', 1, 'solid', { isCursedChest: true }),
      ],
      connections: [],
      hiddenChestSlot: null,
    };
    expect(armBombedChestDare(allExcludedFight, 'challenging', () => 0.5).armed).toBe(false);
    expect(armLethalDareTrap(allExcludedFight, 'guillotine_crown', 'challenging', () => 0.5).armed).toBe(false);

    // Saturated all-Sticky board (Horizon Monolith) still arms cleanly onto a non-linked Sticky slot (skipping Cursed/Brain/Links)!
    const allStickyFight: LabFightState = {
      ...testFight,
      board: [
        makeCard('hs0', 'oval', 'red', 1, 'solid', { isCursedChest: true }),
        makeCard('hs1', 'oval', 'green', 1, 'solid', { isBrainCard: true }),
        makeCard('hs2', 'oval', 'purple', 1, 'solid', { stickyCharges: 2, health: 2 }), // linked
        makeCard('hs3', 'oval', 'red', 1, 'solid', { stickyCharges: 2, health: 2 }), // linked
        makeCard('hs4', 'oval', 'green', 1, 'solid', { stickyCharges: 2, health: 2 }), // clean-except-sticky!
        makeCard('hs5', 'oval', 'purple', 1, 'solid', { isGoldenBall: true, stickyCharges: 2, health: 2 }),
      ],
      connections: [{ id: 'conn-2', createdAt: 0, positionA: 2, positionB: 3 }],
      hiddenChestSlot: null,
    };
    const ltSticky = armLethalDareTrap(allStickyFight, 'guillotine_crown', 'challenging', () => 0.5);
    expect(ltSticky.armed).toBe(true);
    expect(ltSticky.trapSlot).toBe(4);
  });

  it('#5 (#723 #3): opening Holo, makeRefilledCard transient Holo/coins, and Co-Op wild_card respect canonical guards', () => {
    const base = createLabRunForFighter('Corgi', 11005, { difficulty: 'challenging' });

    // (a) Opening Holo skips Steel, Chrysalis, Spike, Cursed Chest, and already-Holo cards
    const specialDeck: LabDeckCard[] = [
      makeDeckCard('oh-steel', 'oval', 'red', 1, 'solid', { material: 'steel' }),
      makeDeckCard('oh-chrys', 'oval', 'green', 1, 'solid', { isChrysalis: true }),
      makeDeckCard('oh-spike', 'oval', 'purple', 1, 'solid', { isTrapSpike: true }),
      makeDeckCard('oh-cursed', 'squiggle', 'red', 2, 'solid', { isCursedChest: true }),
      makeDeckCard('oh-already', 'squiggle', 'green', 2, 'solid', { holo: true }),
      ...Array.from({ length: 16 }, (_, i) =>
        makeDeckCard(`oh-ok-${i}`, (['oval', 'squiggle', 'diamond'] as const)[i % 3], (['red', 'green', 'purple'] as const)[Math.floor(i / 3) % 3], (((i % 3) + 1) as 1 | 2 | 3))
      ),
    ];
    for (let seed = 1; seed <= 12; seed++) {
      const started = startLabFloor(
        {
          ...base,
          seed,
          rngState: seed * 1237,
          deck: specialDeck,
          attrs: { ...base.attrs, bonusHoloPct: 120, luck: 500 },
          relics: ['lucky-clover', 'lucky-clover', 'lucky-clover'],
        },
        { foeMaxHpOverride: 99999 }
      );
      for (const c of started.fight.board) {
        if (c.material === 'steel') {
          expect(c.holo).toBeFalsy();
          expect(c.bonusMoney ?? 0).toBe(0);
        }
        if (c.orchardKind === 'chrysalis' || c.isTrapSpike || c.isCursedChest) {
          expect(c.holo).toBeFalsy();
        }
      }
    }

    // (b) Mid-fight makeRefilledCard guards transient Holo (keeping permanent dc.holo) and Steel coins
    const refillDeck: LabDeckCard[] = [
      makeDeckCard('rf-steel', 'oval', 'red', 1, 'solid', { material: 'steel' }),
      makeDeckCard('rf-spike', 'oval', 'green', 1, 'solid', { isTrapSpike: true }),
      makeDeckCard('rf-chrys', 'oval', 'purple', 1, 'solid', { isChrysalis: true }),
      makeDeckCard('rf-perm-holo', 'squiggle', 'red', 1, 'solid', { isTrapSpike: true, holo: true }),
      ...createInitialRunDeck(() => 0.4).slice(0, 14),
    ];
    const rfRun: LabRunState = {
      ...base,
      weapons: [],
      weaponSlots: undefined,
      deck: refillDeck,
      attrs: { ...base.attrs, bonusHoloPct: 200, luck: 500 },
      relics: ['lucky-clover', 'lucky-clover', 'lucky-clover'],
    };
    const rfStart = startLabFloor(rfRun, { foeMaxHpOverride: 99999 });
    const rfBoard = makeCleanBoard(9);
    const rfDeckState = {
      ...createFightDeckState(refillDeck, () => 0.2, 1),
      drawPile: [...refillDeck],
      discardPile: [],
    };
    const rfFightRt: LabFightRuntimeState = {
      ...(rfStart.fight as LabFightRuntimeState),
      board: rfBoard,
      activeAttributes: ['shape', 'color'],
      baseAttributes: ['shape', 'color'],
      deckState: rfDeckState,
    };
    const rfRes = resolveLabMatch(rfStart.run, rfFightRt, [rfBoard[0], rfBoard[1], rfBoard[2]]);
    const byId = new Map(rfRes.fight.board.map(c => [c.deckCardId, c]));
    const rfSteel = byId.get('rf-steel');
    if (rfSteel) {
      expect(rfSteel.holo).toBeFalsy();
      expect(rfSteel.bonusMoney ?? 0).toBe(0);
    }
    const rfSpike = byId.get('rf-spike');
    if (rfSpike) expect(rfSpike.holo).toBeFalsy();
    const rfChrys = byId.get('rf-chrys');
    if (rfChrys) expect(rfChrys.holo).toBeFalsy();

    // (c) Co-Op wild_card gift skips Boss Brains, Orchards, Steel, Hazards, and skips completely when none eligible
    const giftStart = startLabFloor(base, { foeMaxHpOverride: 99999 });
    const giftBoard = [
      makeCard('g0', 'oval', 'red', 1, 'solid', { isBrainCard: true }),
      makeCard('g1', 'oval', 'green', 1, 'solid', { goldenEgg: true, orchardKind: 'golden_egg' }),
      makeCard('g2', 'oval', 'purple', 1, 'solid', { material: 'steel' }),
      makeCard('g3', 'squiggle', 'red', 2, 'solid', { isTrapSpike: true }),
      makeCard('g4', 'squiggle', 'green', 2, 'solid'),
    ];
    const gifted = applyCoopLabGift(giftStart.run, { ...giftStart.fight, board: giftBoard }, 'wild_card');
    expect(gifted.fight.board[0].wildMask).toBeUndefined();
    expect(gifted.fight.board[1].wildMask).toBeUndefined();
    expect(gifted.fight.board[4].holo).toBe(true);
    expect(gifted.fight.board[4].wildMask?.color).toBe(true);

    // Saturated ineligible board: slot 0 Golden Egg must NOT be overwritten
    const allBadBoard = giftBoard.slice(0, 4);
    const skippedGift = applyCoopLabGift(giftStart.run, { ...giftStart.fight, board: allBadBoard }, 'wild_card');
    expect(skippedGift.fight.board[0].wildMask).toBeUndefined();
    expect(skippedGift.fight.board[1].wildMask).toBeUndefined();
  });

  it('#6 (#723 #4): pendingTwinKaleidoscope never mutates Boss Brain cards or pairs with them', () => {
    const base = createLabRunForFighter('Corgi', 11006, { difficulty: 'standard' });
    const run: LabRunState = {
      ...base,
      floor: 6,
      weapons: ['twin-seed'],
      weaponSlots: [{ uid: 'w-ts', id: 'twin-seed', level: 1 }],
      relics: ['union-twin-kaleidoscope'],
    };
    const started = startLabFloor(run, { foeMaxHpOverride: 99999 });
    // Match 3 cards [0,1,2]; all remaining slots [3..5] are Boss Brain cards with distinct traits!
    const board: LabCard[] = [
      makeCard('tk0', 'oval', 'red', 1, 'solid'),
      makeCard('tk1', 'oval', 'green', 1, 'solid'),
      makeCard('tk2', 'oval', 'purple', 1, 'solid'),
      makeCard('tk-b3', 'diamond', 'red', 3, 'solid', { isBrainCard: true }),
      makeCard('tk-b4', 'diamond', 'green', 3, 'solid', { isBrainCard: true }),
      makeCard('tk-b5', 'diamond', 'purple', 3, 'solid', { isBrainCard: true }),
    ];
    const res = resolveLabMatch(
      started.run,
      { ...started.fight, board, activeAttributes: ['shape', 'color'], baseAttributes: ['shape', 'color'] },
      [board[0], board[1], board[2]]
    );
    const brainCards = res.fight.board.filter(c => c.isBrainCard);
    expect(brainCards).toHaveLength(3);
    for (const bc of brainCards) {
      expect(bc.shape).toBe('diamond');
      expect(bc.twinOf).toBeUndefined();
    }
    expect(res.steps.every(s => s.sourceRef !== 'relic:union-twin-kaleidoscope' || !s.affectedSlots?.some(idx => res.fight.board[idx]?.isBrainCard))).toBe(true);
  });

  it('#7 (#725 #1): pop-off stamps, Mirror Splitter, Phase-B Fire oiledSlots, and applyMirrorStampCopy enforce live-predicate hazard/Brain parity', () => {
    // (a) applyMirrorStampCopy strips oil, powder, sticky, isChrysalis, and isMirrorSplitter on hazard targets
    const src = makeDeckCard('m-src', 'squiggle', 'purple', 2, 'striped', {
      stamps: ['oil', 'powder', 'sticky'],
      stickyCharges: 2,
      isChrysalis: true,
      isMirrorSplitter: true,
    });
    const spikeTarget = makeDeckCard('m-spike', 'oval', 'red', 1, 'solid', { isTrapSpike: true });
    const cursedTarget = makeDeckCard('m-cursed', 'oval', 'green', 1, 'solid', { isCursedChest: true });
    const fillerDeck = createInitialRunDeck(() => 0.25).slice(0, 10);
    const mirrorDeck = [src, spikeTarget, cursedTarget, ...fillerDeck];
    const resSpike = applyMirrorStampCopy(mirrorDeck, 'm-src', 'm-spike');
    expect(resSpike.copied).toBe(true);
    const copiedSpike = resSpike.deck.find(c => c.id === 'm-spike')!;
    expect(copiedSpike.isTrapSpike).toBe(true);
    expect(copiedSpike.isChrysalis).toBeUndefined();
    expect(copiedSpike.isMirrorSplitter).toBeUndefined();
    expect(copiedSpike.stickyCharges).toBeUndefined();
    expect(copiedSpike.stamps).toBeUndefined();

    const resCursed = applyMirrorStampCopy(mirrorDeck, 'm-src', 'm-cursed');
    expect(resCursed.copied).toBe(true);
    const copiedCursed = resCursed.deck.find(c => c.id === 'm-cursed')!;
    expect(copiedCursed.isCursedChest).toBe(true);
    expect(copiedCursed.isMirrorSplitter).toBeUndefined();
    expect(copiedCursed.stamps).toBeUndefined();

    // (b) Wave-0 matched Bombed Chest with stale oil/powder stamps does NOT fire Oil Fire or Mine Blast
    const base = createLabRunForFighter('Corgi', 11007, { difficulty: 'challenging' });
    const started = startLabFloor({ ...base, weapons: [], weaponSlots: undefined, relics: [] }, { foeMaxHpOverride: 99999 });
    const wave0Board = makeCleanBoard(9);
    wave0Board[0] = {
      ...wave0Board[0],
      shape: 'oval',
      color: 'red',
      isBombedChest: true,
      isTrapBomb: true,
      stamps: ['oil', 'powder'],
    };
    wave0Board[1] = { ...wave0Board[1], shape: 'oval', color: 'green' };
    wave0Board[2] = { ...wave0Board[2], shape: 'oval', color: 'purple' };
    const wave0Res = resolveLabMatch(
      started.run,
      { ...started.fight, board: wave0Board, activeAttributes: ['shape', 'color'], baseAttributes: ['shape', 'color'] },
      [wave0Board[0], wave0Board[1], wave0Board[2]]
    );
    expect(wave0Res.steps.some(s => s.kind === 'fire' || s.kind === 'blast')).toBe(false);

    // (c) Phase-B Wave pop-off (Piñata Evo B Board Wipe) skips Spike carrying oil/powder, and Laser does NOT bend off Spike with isMirrorSplitter!
    const wipeRun: LabRunState = {
      ...base,
      weapons: ['pinata', 'prismatic-ray'],
      evolvedWeapons: ['pinata'],
      evolvedBranches: { pinata: 'B' },
      weaponSlots: [
        { uid: 'w-pin', id: 'pinata', level: 1, evolvedBranch: 'B' },
        { uid: 'w-pr', id: 'prismatic-ray', level: 1 },
      ],
      attrs: { ...base.attrs, bonusLaserPct: 100 },
    };
    const wipeStart = startLabFloor(wipeRun, { foeMaxHpOverride: 99999 });
    const wipeBoard = makeCleanBoard(9);
    // Slot 0 is a 1-hit Piñata matched with 1 & 2 -> triggers Board Wipe!
    wipeBoard[0] = { ...wipeBoard[0], shape: 'oval', color: 'red', bounty: 12, stickyCharges: 1, health: 1 };
    wipeBoard[1] = { ...wipeBoard[1], shape: 'oval', color: 'green' };
    wipeBoard[2] = { ...wipeBoard[2], shape: 'oval', color: 'purple' };
    // Slot 4 is a Spike carrying stale oil + powder + isMirrorSplitter (and stale oiledSlots includes 4!)
    wipeBoard[4] = { ...wipeBoard[4], isTrapSpike: true, stamps: ['oil', 'powder'], isMirrorSplitter: true };
    const wipeRes = resolveLabMatch(
      wipeStart.run,
      {
        ...wipeStart.fight,
        board: wipeBoard,
        oiledSlots: [4],
        activeAttributes: ['shape', 'color'],
        baseAttributes: ['shape', 'color'],
      },
      [wipeBoard[0], wipeBoard[1], wipeBoard[2]]
    );
    expect(wipeRes.steps.some(s => s.kind === 'fire')).toBe(false);
    expect(wipeRes.steps.some(s => s.sourceRef === 'card:mine' || s.sourceRef === 'weapon:proximity-mine')).toBe(false);
    expect(wipeRes.steps.some(s => s.causeText.toLowerCase().includes('mirror') || s.sourceRef === 'weapon:mirror-splitter')).toBe(false);
  });

  it('#8 (#725 #3): rally-horn opening Bolts and Phase-E pendingBoltRefillPool never turn Spike/Hazard/Brain cards into Bolts', () => {
    const base = createLabRunForFighter('Chill Capybara', 11008, { difficulty: 'challenging' });
    const spikeDeck: LabDeckCard[] = [
      ...Array.from({ length: 6 }, (_, i) =>
        makeDeckCard(`sp-${i}`, 'oval', (['red', 'green', 'purple'] as const)[i % 3], 1, 'solid', { isTrapSpike: true })
      ),
      ...Array.from({ length: 18 }, (_, i) =>
        makeDeckCard(`ok-${i}`, 'diamond', (['red', 'green', 'purple'] as const)[i % 3], (((i % 3) + 1) as 1 | 2 | 3), 'solid')
      ),
    ];
    const run: LabRunState = {
      ...base,
      weapons: ['rally-horn'],
      weaponSlots: [{ uid: 'w-rh', id: 'rally-horn', level: 5 }],
      deck: spikeDeck,
    };
    for (let seed = 1; seed <= 10; seed++) {
      const started = startLabFloor({ ...run, seed, rngState: seed * 1013 }, { foeMaxHpOverride: 99999 });
      for (const c of started.fight.board) {
        if (c.isTrapSpike) expect(c.shape).not.toBe('squiggle');
      }
    }

    // Mid-fight Phase-E pendingBoltRefillPool skips Spike/Bomb/Brain slots
    const started = startLabFloor(run, { foeMaxHpOverride: 99999 });
    const board: LabCard[] = [
      makeCard('b0', 'oval', 'red', 1, 'solid'),
      makeCard('b1', 'oval', 'green', 1, 'solid'),
      makeCard('b2', 'oval', 'purple', 1, 'solid'),
      makeCard('b3', 'oval', 'red', 2, 'solid', { isTrapSpike: true }),
      makeCard('b4', 'oval', 'green', 2, 'solid', { isBrainCard: true }),
      makeCard('b5', 'oval', 'purple', 2, 'solid', { isTrapBomb: true, isBombedChest: true }),
      makeCard('b6', 'diamond', 'red', 3, 'solid'),
      makeCard('b7', 'diamond', 'green', 3, 'solid'),
      makeCard('b8', 'diamond', 'purple', 3, 'solid'),
    ];
    const res = resolveLabMatch(
      started.run,
      { ...started.fight, board, activeAttributes: ['shape', 'color'], baseAttributes: ['shape', 'color'] },
      [board[0], board[1], board[2]]
    );
    for (const c of res.fight.board) {
      if (c.isTrapSpike || c.isBrainCard || c.isBombedChest || c.isTrapBomb) {
        expect(c.shape).not.toBe('squiggle');
      }
    }
  });

  it('#9 (#725 #4): golden-bone fallback upgrade highlights mirrorIdx instead of matchedSlots[0]', () => {
    const base = createLabRunForFighter('Corgi', 11009, { difficulty: 'standard' });
    const deck: LabDeckCard[] = [
      makeDeckCard('gb-m0', 'oval', 'red', 1, 'solid', { holo: true, material: 'gold' }),
      makeDeckCard('gb-m1', 'oval', 'green', 1, 'solid', { holo: true, material: 'gold' }),
      makeDeckCard('gb-m2', 'oval', 'purple', 1, 'solid', { material: 'glass' }),
      // Single remaining eligible deck card, live on board at slot 5!
      makeDeckCard('gb-live', 'diamond', 'red', 2, 'solid'),
      ...Array.from({ length: 12 }, (_, i) =>
        makeDeckCard(`gb-inelig-${i}`, 'squiggle', (['red', 'green', 'purple'] as const)[i % 3], 3, 'solid', {
          holo: true,
          material: 'gold',
        })
      ),
    ];
    const run: LabRunState = {
      ...base,
      weapons: [],
      weaponSlots: undefined,
      relics: ['golden-bone'],
      deck,
    };
    const started = startLabFloor(run, { foeMaxHpOverride: 99999 });
    const board: LabCard[] = [
      makeCard('b0', 'oval', 'red', 1, 'solid', { deckCardId: 'gb-m0', holo: true, material: 'gold' }),
      makeCard('b1', 'oval', 'green', 1, 'solid', { deckCardId: 'gb-m1', holo: true, material: 'gold' }),
      makeCard('b2', 'oval', 'purple', 1, 'solid', { deckCardId: 'gb-m2', material: 'glass' }),
      makeCard('b3', 'squiggle', 'red', 3, 'solid', { deckCardId: 'gb-inelig-0', holo: true, material: 'gold' }),
      makeCard('b4', 'squiggle', 'green', 3, 'solid', { deckCardId: 'gb-inelig-1', holo: true, material: 'gold' }),
      makeCard('b5', 'diamond', 'red', 2, 'solid', { deckCardId: 'gb-live' }),
    ];
    const gbFightRt: LabFightRuntimeState = {
      ...(started.fight as LabFightRuntimeState),
      matches: 1, // Next match is Match #2 -> triggers Golden Bone!
      board,
      activeAttributes: ['shape', 'color'],
      baseAttributes: ['shape', 'color'],
      deckState: createFightDeckState(deck, () => 0.5, 1),
    };
    const res = resolveLabMatch(started.run, gbFightRt, [board[0], board[1], board[2]]);
    const gbStep = res.steps.find(s => s.sourceRef === 'relic:golden-bone');
    expect(gbStep).toBeDefined();
    expect(res.fight.board[5].holo).toBe(true);
    expect(res.fight.board[5].material).toBe('gold');
    expect(gbStep!.affectedSlots).toEqual([5]);
  });

  it('#10 (#724 #1): damageStory reconciles credited dealtBy without double-counting helpers on reactive wipes or compacted history', () => {
    // Repro 1 (zero compaction): Crafty Platypus + money-cannon + glass-furnace + phoenix-feather
    const base = createLabRunForFighter('Crafty Platypus', 11010, { difficulty: 'standard' });
    const run0: LabRunState = {
      ...base,
      hearts: 1,
      coins: 120,
      weapons: [],
      weaponSlots: undefined,
      relics: ['money-cannon', 'glass-furnace', 'phoenix-feather'],
    };
    const started = startLabFloor(run0, { foeMaxHpOverride: 99999 });
    const board = makeCleanBoard(12);
    // Match 1 earns coins via slot 0 -> triggers Money Cannon (boosted by Crafty Platypus ×3 & Glass Furnace ×1.4);
    // Mistake Phoenix wipe clears slot 4 -> triggers reactive Money Cannon creating owner surplus > shifted helper credit!
    board[0] = { ...board[0], bonusMoney: 30 };
    board[4] = { ...board[4], bonusMoney: 30 };
    const m1 = resolveLabMatch(
      started.run,
      { ...started.fight, board, shields: 0, activeAttributes: ['shape', 'color'], baseAttributes: ['shape', 'color'] },
      [board[0], board[1], board[2]]
    );
    const afterMistake = applyLabMistake(m1.run, { ...m1.fight, shields: 0 });
    expect(afterMistake.phoenixSaved).toBe(true);

    const expectedCredited = dealtBy(afterMistake.run, afterMistake.fight);
    expect(expectedCredited['relic:glass-furnace']).toBeGreaterThan(0);
    expect(expectedCredited['relic:money-cannon']).toBeGreaterThan(0);
    expect(expectedCredited['fighter:Crafty Platypus']).toBeGreaterThan(0);
    const toMap = (sources: readonly { id: string; totalDamage: number }[]) =>
      Object.fromEntries(sources.map(s => [s.id, Math.round(s.totalDamage)]));

    const fromCredited = buildLabFloorDamageStory(
      afterMistake.run,
      afterMistake.fight.matchHistory,
      1,
      afterMistake.fight.enemy.name,
      expectedCredited
    );
    const fromRaw = buildLabFloorDamageStory(
      afterMistake.run,
      afterMistake.fight.matchHistory,
      1,
      afterMistake.fight.enemy.name,
      afterMistake.fight.sourceDamage
    );
    const fromClimb = buildLabClimbDamageStory(afterMistake.run, afterMistake.fight);
    const fromCoop = buildLabCoopDamageBreakdown(afterMistake.run, afterMistake.fight);

    expect(Math.round(fromCredited.totalDamage)).toBe(afterMistake.fight.damageDealt);
    expect(Math.round(fromRaw.totalDamage)).toBe(afterMistake.fight.damageDealt);
    expect(Math.round(fromClimb.totalDamage)).toBe(afterMistake.fight.damageDealt);
    expect(Math.round(fromCoop.totalDamage)).toBe(afterMistake.fight.damageDealt);

    // Every single source matches dealtBy exactly — ZERO 2× double-counting of Platypus or Glass Furnace!
    expect(toMap(fromCredited.sources)).toEqual(toMap(fromRaw.sources));
    expect(toMap(fromClimb.sources)).toEqual(toMap(fromCredited.sources));
    expect(toMap(fromCoop.sources)).toEqual(toMap(fromCredited.sources));
    expect(toMap(fromCredited.sources)['lab_relic:glass-furnace']).toBe(
      Math.round(expectedCredited['relic:glass-furnace'])
    );
    expect(toMap(fromCredited.sources)['lab_relic:money-cannon']).toBe(
      Math.round(expectedCredited['relic:money-cannon'])
    );

    // Repro 2 (soft-compacted 2-match fight): Corgi + glass-furnace with Match 1 dropped from matchHistory
    const corgiBase = createLabRunForFighter('Corgi', 11011, { difficulty: 'standard' });
    const corgiStart = startLabFloor(
      { ...corgiBase, weapons: [], weaponSlots: undefined, relics: ['glass-furnace'] },
      { foeMaxHpOverride: 99999 }
    );
    const cBoard = makeCleanBoard(12);
    const cm1 = resolveLabMatch(
      corgiStart.run,
      { ...corgiStart.fight, board: cBoard, activeAttributes: ['shape', 'color'], baseAttributes: ['shape', 'color'] },
      [cBoard[0], cBoard[1], cBoard[2]]
    );
    const cSets2 = findValidLabSets(cm1.fight.board, cm1.fight.activeAttributes, { limit: 1 })[0];
    const cm2 = resolveLabMatch(cm1.run, cm1.fight, cSets2);
    expect(cm2.valid).toBe(true);
    const compactedFight: LabFightState = {
      ...cm2.fight,
      matchHistory: cm2.fight.matchHistory.slice(-1), // drop Match 1!
    };
    const compactedCredited = dealtBy(cm2.run, compactedFight);
    const compStoryCredited = buildLabFloorDamageStory(
      cm2.run,
      compactedFight.matchHistory,
      1,
      compactedFight.enemy.name,
      compactedCredited
    );
    const compStoryRaw = buildLabFloorDamageStory(
      cm2.run,
      compactedFight.matchHistory,
      1,
      compactedFight.enemy.name,
      compactedFight.sourceDamage
    );
    expect(toMap(compStoryCredited.sources)['lab_relic:glass-furnace']).toBe(
      Math.round(compactedCredited['relic:glass-furnace'])
    );
    expect(toMap(compStoryRaw.sources)).toEqual(toMap(compStoryCredited.sources));
  });

  it('#11 (#724 #2): union-frostbite-shiv + replaceStepDamageText preserve climb/Spot/for-good/×N text and use zero lookbehinds', () => {
    // Source code check: ZERO regex lookbehinds anywhere in src/lab/story.ts (Hermes portability!)
    const storySrc = fs.readFileSync(path.resolve(__dirname, '../src/lab/story.ts'), 'utf8');
    expect(storySrc).not.toMatch(/\(\?<[=!]/);

    // Direct unit checks on replaceStepDamageText
    expect(
      replaceStepDamageText('Crit: +8 all climb & Frostbite strike for +8 damage!', 8, 4)
    ).toBe('Crit: +8 all climb & Frostbite strike for +4 damage!');
    expect(
      replaceStepDamageText('Crit: +8 damage all climb & Frostbite strike (+8)!', 8, 4)
    ).toBe('Crit: +8 damage all climb & Frostbite strike (+4)!');
    expect(replaceStepDamageText('+8 Spot · ×0.4 Not all Bolts', 8, 12)).toBe(
      '+8 Spot · ×0.4 Not all Bolts'
    );
    expect(replaceStepDamageText('Got the golden ball! The card deals +10 for good!', 10, 5)).toBe(
      'Got the golden ball! The card deals +10 for good!'
    );
    expect(replaceStepDamageText('×2', 2, 1, { allowBare: true })).toBe('×2');
    expect(replaceStepDamageText('×2 · 2', 2, 1, { allowBare: true })).toBe('×2 · 1');

    // Live Thick Shell + union-frostbite-shiv Crit #1 (8 -> 4 halved)
    const base = createLabRunForFighter('Corgi', 11012, { difficulty: 'standard' });
    const shivStart = startLabFloor(
      {
        ...base,
        weapons: [],
        weaponSlots: undefined,
        relics: ['union-frostbite-shiv'],
        attrs: { ...base.attrs, bonusCritPct: 100 },
      },
      { foeMaxHpOverride: 99999 }
    );
    const sBoard = makeCleanBoard(9);
    const shivFightRt: LabFightRuntimeState = {
      ...(shivStart.fight as LabFightRuntimeState),
      enemy: { ...shivStart.fight.enemy, abilityId: 'thick_shell' },
      enemyRuntime: (shivStart.fight as LabFightRuntimeState).enemyRuntime
        ? { ...(shivStart.fight as LabFightRuntimeState).enemyRuntime!, activeAbilities: ['thick_shell'] }
        : undefined,
      board: sBoard,
      activeAttributes: ['shape', 'color'],
      baseAttributes: ['shape', 'color'],
    };
    const shivRes = resolveLabMatch(shivStart.run, shivFightRt, [sBoard[0], sBoard[1], sBoard[2]]);
    const shivStep = shivRes.steps.find(s => s.sourceRef === 'relic:union-frostbite-shiv');
    expect(shivStep).toBeDefined();
    expect(shivStep!.damageDelta).toBe(4);
    expect(shivStep!.causeText).toContain('+8 all climb');
    expect(shivStep!.causeText).toContain('+4 damage');
    expect(shivStep!.badge).toBe('SHIV +4');

    // Live Chill Capybara non-Bolt Match on +8 Spot: tellChain preserves '+8 Spot'!
    const capBase = createLabRunForFighter('Chill Capybara', 11013, { difficulty: 'standard' });
    const capStart = startLabFloor({ ...capBase, weapons: [], weaponSlots: undefined, relics: [] }, { foeMaxHpOverride: 99999 });
    const capBoard = makeCleanBoard(9);
    capBoard[0] = { ...capBoard[0], shape: 'oval', color: 'red' };
    capBoard[1] = { ...capBoard[1], shape: 'oval', color: 'green' };
    capBoard[2] = { ...capBoard[2], shape: 'oval', color: 'purple' };
    const slotPower = capStart.fight.slotPower.map((_, i) => (i === 0 ? 8 : 0));
    const capRes = resolveLabMatch(
      capStart.run,
      { ...capStart.fight, board: capBoard, slotPower, activeAttributes: ['shape', 'color'], baseAttributes: ['shape', 'color'] },
      [capBoard[0], capBoard[1], capBoard[2]]
    );
    const told = tellChain(capRes.steps, capRes.run);
    const matchBeat1 = told.find(s => s.sourceRef === 'board');
    expect(matchBeat1?.causeText).toContain('+8 Spot');
  });

  it('#12 (#727 #1, #2): tickLabFightEnemy emits accurate Dare expiry events and ensureLabBoardHasSet preserves card.id & prefers non-trap repair slots', () => {
    const base = createLabRunForFighter('Corgi', 11014, { difficulty: 'challenging' });

    // (a) Solo guillotine_crown expiry (even with an un-expired bombed_chest armed on another slot!)
    const gStart = startLabFloor(
      { ...base, floor: 3, activeDares: ['bombed_chest', 'guillotine_crown'] },
      { foeMaxHpOverride: 99999 }
    );
    const gBoard = makeCleanBoard(9);
    const gFight: LabFightRuntimeState = {
      ...(gStart.fight as LabFightRuntimeState),
      board: gBoard,
      activeAttributes: ['shape', 'color'],
      baseAttributes: ['shape', 'color'],
    };
    const armedBoth1 = armBombedChestDare(gFight, 'challenging', () => 0.1, 'Corgi', createCrimsonDareRuntimeState(), 5000);
    const armedBoth2 = armLethalDareTrap(armedBoth1.fight, 'guillotine_crown', 'challenging', () => 0.5, 'Corgi', armedBoth1.dareRuntime, 0);
    expect(armedBoth1.armed && armedBoth2.armed).toBe(true);
    const bombedSlot = armedBoth1.trapSlot!;
    const lethalSlot = armedBoth2.trapSlot!;
    expect(lethalSlot).not.toBe(bombedSlot);

    // Expire lethalTrap (armedAtMs=0) while bombedChest (armedAtMs=5000, fuseMs=15000) is still ticking!
    const lethalFuse = armedBoth2.dareRuntime.lethalTrap!.fuseMs;
    const adjustedRt = {
      ...armedBoth2.dareRuntime,
      bombedChest: { ...armedBoth2.dareRuntime.bombedChest!, armedAtMs: lethalFuse + 10_000 },
    };
    const soloGuilTick = tickLabFightEnemy(
      { ...armedBoth2.fight, dareRuntime: adjustedRt } as LabFightState,
      { ...gStart.run, dareRuntime: adjustedRt } as LabRunState,
      lethalFuse + 500
    );
    expect(soloGuilTick.defeated).toBe(true);
    expect(soloGuilTick.lethalTrapExpired).toBe('guillotine_crown');
    const guilEv = soloGuilTick.events.find(e => e.type === 'bomb_explode');
    expect(guilEv).toBeDefined();
    expect(guilEv!.message).toContain('Guillotine Crown');
    expect(guilEv!.message).not.toContain('Bombed Chest');
    expect(guilEv!.affectedSlots).toEqual([lethalSlot]);

    // (b) Solo clockwork_snare expiry
    const armedSnare = armLethalDareTrap(gFight, 'clockwork_snare', 'challenging', () => 0.4, 'Corgi', createCrimsonDareRuntimeState(), 0);
    const snareTick = tickLabFightEnemy(
      { ...armedSnare.fight, dareRuntime: armedSnare.dareRuntime } as LabFightState,
      { ...gStart.run, dareRuntime: armedSnare.dareRuntime } as LabRunState,
      armedSnare.dareRuntime.lethalTrap!.fuseMs + 500
    );
    expect(snareTick.defeated).toBe(true);
    const snareEv = snareTick.events.find(e => e.type === 'bomb_explode');
    expect(snareEv?.message).toContain('Clockwork Snare');
    expect(snareEv?.affectedSlots).toEqual([armedSnare.trapSlot!]);

    // (c) Co-Op Lethal Trap cage emits non-empty news event (never silent, never triggers shield-blocked!)
    const coopGuilTick = tickLabFightEnemy(
      { ...armedBoth2.fight, dareRuntime: adjustedRt } as LabFightState,
      { ...gStart.run, dareRuntime: adjustedRt } as LabRunState,
      lethalFuse + 500,
      { coopMode: true }
    );
    expect(coopGuilTick.caged).toBe(true);
    expect(coopGuilTick.defeated).toBe(false);
    expect(coopGuilTick.events.length).toBeGreaterThan(0);
    expect(coopGuilTick.events[0].message).toContain('Guillotine Crown');
    expect(coopGuilTick.events[0].affectedSlots).toEqual([lethalSlot]);

    // (d) Co-Op Hourglass Hoard sandbar cage emits sandbar event!
    const hhRt = { ...createCrimsonDareRuntimeState(), personalSandbarMs: 1000 };
    const hhTick = tickLabFightEnemy(
      { ...gFight, dareRuntime: hhRt } as LabFightState,
      { ...gStart.run, activeDares: ['hourglass_hoard'], dareRuntime: hhRt } as LabRunState,
      1500,
      { coopMode: true }
    );
    expect(hhTick.caged).toBe(true);
    expect(hhTick.lethalTrapExpired).toBe('hourglass_hoard');
    expect(hhTick.events.some(e => e.message.includes('Hourglass Hoard'))).toBe(true);

    // (e) ensureLabBoardHasSet preserves card.id & prefers non-trap slots (NO zombie trap badges!)
    // 6-card 3-trait no-set board with an armed guillotine_crown trap at slot 0:
    const noSetBoard: LabCard[] = [
      makeCard('trap-0', 'oval', 'red', 1, 'solid', { isTrapBomb: true }),
      makeCard('n-1', 'oval', 'red', 2, 'solid'),
      makeCard('n-2', 'oval', 'green', 1, 'solid'),
      makeCard('n-3', 'oval', 'green', 2, 'solid'),
      makeCard('n-4', 'squiggle', 'red', 1, 'solid'),
      makeCard('n-5', 'squiggle', 'red', 2, 'solid'),
    ];
    expect(findValidLabSets(noSetBoard, ['shape', 'color', 'number'], { limit: 1 })).toHaveLength(0);

    for (let t = 0; t < 30; t++) {
      let s = 12345 + t * 97;
      const rng = () => {
        s = (s * 1664525 + 1013904223) >>> 0;
        return s / 0xffffffff;
      };
      const seqRef = { cardSeq: 900 };
      const repaired = ensureLabBoardHasSet(noSetBoard, ['shape', 'color', 'number'], rng, seqRef);
      expect(findValidLabSets(repaired, ['shape', 'color', 'number'], { limit: 1 }).length).toBeGreaterThan(0);
      // Every single card ID is strictly preserved AND slot 0 trap card was never mutated!
      expect(repaired.map(c => c.id)).toEqual(noSetBoard.map(c => c.id));
      expect(repaired[0].shape).toBe('oval');
      expect(repaired[0].color).toBe('red');
      expect(repaired[0].number).toBe(1);
    }

    // Even when ALL 3+ matchable slots are traps so a trap slot MUST be trait-repaired, card.id STILL stays intact
    // so resyncBoardMetadataSlots (via tickLabFightEnemy) NEVER deletes dareRuntime.lethalTrap!
    const allTrapNoSet: LabCard[] = [
      makeCard('zt-0', 'oval', 'red', 1, 'solid', { isTrapBomb: true }),
      makeCard('zt-1', 'oval', 'red', 2, 'solid', { isTrapSpike: true }),
      makeCard('zt-2', 'oval', 'green', 1, 'solid', { isTrapSpike: true }),
      makeCard('zt-3', 'oval', 'green', 2, 'solid', { isTrapSpike: true }),
    ];
    const repairedAllTrap = ensureLabBoardHasSet(allTrapNoSet, ['shape', 'color', 'number'], () => 0.25, { cardSeq: 50 });
    expect(repairedAllTrap.map(c => c.id)).toEqual(['zt-0', 'zt-1', 'zt-2', 'zt-3']);
    const zRt = {
      ...createCrimsonDareRuntimeState(),
      armedLethalDares: ['guillotine_crown' as const],
      lethalTrap: {
        dareId: 'guillotine_crown' as const,
        slot: 0,
        cardId: 'zt-0',
        armedAtMs: 0,
        fuseMs: 25_000,
        defusesRequired: 1,
        defusesCompleted: 0,
      },
    };
    const syncedAfterTick = tickLabFightEnemy(
      {
        ...gFight,
        board: repairedAllTrap,
        activeAttributes: ['shape', 'color', 'number'],
        baseAttributes: ['shape', 'color', 'number'],
        dareRuntime: zRt,
      } as LabFightState,
      { ...gStart.run, dareRuntime: zRt } as LabRunState,
      500
    );
    expect((syncedAfterTick.fight as LabFightRuntimeState).dareRuntime?.lethalTrap?.cardId).toBe('zt-0');
    expect(LAB_PEAK_BOSSES.length).toBeGreaterThan(0);
  });
});
