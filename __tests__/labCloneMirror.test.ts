/**
 * Comprehensive verification suite for reworked `clone-mirror` (permanent 3rd-card deck duplication
 * copying ALL card effects, 25% Lv1 base, Lv 1..5 convex scaling, Evo A Infinite Hall, Evo B Prism Reflection).
 */
import {
  applyMirrorStampCopy,
  buildClonedDeckCardTemplate,
  canAddCardWithDna,
  createFightDeckState,
  createInitialRunDeck,
  createSeededDeckRng,
  deckCardToBoardCard,
  getCardDnaKey,
  insertPermanentDeckClones,
  MAX_IDENTICAL_DNA_RATIO,
  type LabBoardCard,
} from '@/lab/deckEngine';
import { deckCardChanges } from '@/lab/deckChanges';
import {
  advanceAfterLabFloorWin,
  createLabRunForFighter,
  evolveLabWeaponBranch,
  resolveLabMatch,
  startLabFloor,
  type LabFightRuntimeState,
} from '@/lab/engine';
import { WEAPON_UPGRADES } from '@/lab/weaponUpgrades';
import type { LabDeckCard, LabRunState } from '@/lab/types';

const makeCleanBoard = (
  overrides: Partial<Record<number, Partial<LabBoardCard>>> = {},
  deck?: readonly LabDeckCard[]
): LabBoardCard[] => {
  const specs: [LabBoardCard['shape'], LabBoardCard['color'], 1 | 2 | 3, LabBoardCard['shading']][] = [
    ['oval', 'red', 1, 'solid'],
    ['oval', 'red', 1, 'solid'],
    ['oval', 'red', 1, 'solid'],
    ['diamond', 'green', 2, 'striped'],
    ['squiggle', 'purple', 3, 'open'],
    ['oval', 'green', 2, 'solid'],
    ['diamond', 'purple', 1, 'striped'],
    ['squiggle', 'red', 2, 'open'],
    ['oval', 'purple', 3, 'solid'],
    ['diamond', 'red', 3, 'open'],
    ['squiggle', 'green', 1, 'striped'],
    ['diamond', 'green', 3, 'solid'],
  ];
  return specs.map(([shape, color, number, shading], i) => {
    const dc = deck?.[i];
    return {
      id: `cm-b-${i}`,
      ...(dc ? { deckCardId: dc.id } : {}),
      shape,
      color,
      number,
      shading,
      selected: false,
      material: 'paper',
      ...(overrides[i] ?? {}),
    };
  });
};

describe('Clone Mirror permanent deck-duplication rework', () => {
  it('base Lv 1 has ~25% proc chance, adds exactly 3 permanent copies to deck + drawPile, and never overwrites live board cards', () => {
    let procs = 0;
    const trials = 320;
    for (let s = 1; s <= trials; s++) {
      const base = createLabRunForFighter('Corgi', 10_000 + s);
      const run: LabRunState = {
        ...base,
        weapons: ['clone-mirror'],
        weaponSlots: [{ uid: 'w-cm', id: 'clone-mirror', level: 1 }],
        evolvedWeapons: [],
        relics: [],
      };
      const started = startLabFloor(run);
      const deckBefore = started.run.deck!.length;
      const drawBefore = (started.fight as LabFightRuntimeState).deckState!.drawPile.length;
      const board = makeCleanBoard(
        {
          0: { shape: 'oval', color: 'red', number: 1, shading: 'solid' },
          1: { shape: 'diamond', color: 'green', number: 2, shading: 'solid' },
          2: { shape: 'squiggle', color: 'purple', number: 3, shading: 'solid', holo: true, bonusPoints: 14 },
        },
        started.run.deck
      );
      const untouchedBefore = board.slice(3).map(c => `${c.id}:${c.shape}|${c.color}:${c.bonusPoints ?? 0}:${Boolean(c.holo)}`);
      const res = resolveLabMatch(
        started.run,
        { ...started.fight, board, activeAttributes: ['color', 'shape'], baseAttributes: ['color', 'shape'], foeHp: 99999, foeMaxHp: 99999 },
        [board[0], board[1], board[2]]
      );
      expect(res.valid).toBe(true);
      // Untouched slots 3..11 must NEVER be overwritten with the 3rd card by Clone Mirror!
      const untouchedAfter = res.fight.board.slice(3).map(c => `${c.id}:${c.shape}|${c.color}:${c.bonusPoints ?? 0}:${Boolean(c.holo)}`);
      expect(untouchedAfter).toEqual(untouchedBefore);

      const step = res.steps.find(st => st.sourceRef === 'weapon:clone-mirror');
      const added = res.run.deck!.length - deckBefore;
      if (step) {
        procs += 1;
        expect(added).toBe(3);
        const addedCards = res.run.deck!.slice(deckBefore);
        expect(addedCards.every(c => c.shape === 'squiggle' && c.color === 'purple' && c.holo && c.bonusPoints === 14)).toBe(true);
        // Spliced into drawPile too so clones are immediately live THIS fight!
        const drawAfter = (res.fight as LabFightRuntimeState).deckState!.drawPile;
        const addedIds = new Set(addedCards.map(c => c.id));
        const inDrawOrBoard =
          drawAfter.filter(c => addedIds.has(c.id)).length +
          res.fight.board.filter(c => c.deckCardId && addedIds.has(c.deckCardId)).length;
        expect(inDrawOrBoard).toBe(3);
        expect(drawBefore).toBeGreaterThan(0);
      } else {
        expect(added).toBe(0);
      }
    }
    // 25% of 320 = 80 expected; generous 4-sigma band [52, 110] catches broken rates (like 100% or 0%) reliably!
    expect(procs).toBeGreaterThanOrEqual(52);
    expect(procs).toBeLessThanOrEqual(110);
  });

  it('strictly copies the 3rd (last) tapped card, respecting tap order', () => {
    const base = createLabRunForFighter('Corgi', 2026);
    const run = evolveLabWeaponBranch(
      {
        ...base,
        freeEvoTokens: 1,
        weapons: ['clone-mirror'],
        weaponSlots: [{ uid: 'w-cm', id: 'clone-mirror', level: 5 }], // Evo A Lv 5 = 100% proc!
        relics: [],
      },
      'clone-mirror',
      'A'
    );
    const started = startLabFloor(run);
    const board = makeCleanBoard(
      {
        0: { shape: 'oval', color: 'red', number: 1, shading: 'solid', bonusMoney: 5 },
        1: { shape: 'diamond', color: 'green', number: 2, shading: 'solid', bonusMoney: 10 },
        2: { shape: 'squiggle', color: 'purple', number: 3, shading: 'solid', bonusMoney: 20 },
      },
      started.run.deck
    );
    const deckLen = started.run.deck!.length;

    const resA = resolveLabMatch(
      started.run,
      { ...started.fight, board, activeAttributes: ['color', 'shape'], baseAttributes: ['color', 'shape'], foeHp: 99999, foeMaxHp: 99999 },
      [board[0], board[1], board[2]]
    );
    const addedA = resA.run.deck!.slice(deckLen);
    expect(addedA).toHaveLength(WEAPON_UPGRADES['clone-mirror'].evoACopies[4]);
    expect(addedA.every(c => c.shape === 'squiggle' && c.color === 'purple' && c.bonusMoney === 20)).toBe(true);

    const resB = resolveLabMatch(
      started.run,
      { ...started.fight, board, activeAttributes: ['color', 'shape'], baseAttributes: ['color', 'shape'], foeHp: 99999, foeMaxHp: 99999 },
      [board[2], board[1], board[0]]
    );
    const addedB = resB.run.deck!.slice(deckLen);
    expect(addedB).toHaveLength(WEAPON_UPGRADES['clone-mirror'].evoACopies[4]);
    expect(addedB.every(c => c.shape === 'oval' && c.color === 'red' && c.bonusMoney === 5)).toBe(true);
  });

  it('copies ALL persistent card effects and strips ALL transient board-only flags', () => {
    const canonical: LabDeckCard = {
      id: 'deck-oval-red-3-open',
      shape: 'oval',
      color: 'red',
      number: 3,
      shading: 'open',
      material: 'paper',
      wildMask: { shading: true },
      stamps: ['prism'],
      bonusPoints: 5,
      bonusMoney: 4,
    };
    const boardCard: LabBoardCard = {
      id: 'live-1',
      deckCardId: canonical.id,
      // Painted Blue (`green`) on a 2-trait (`color`, `shape`) floor; inactive number/shading projected to 1/solid!
      shape: 'oval',
      color: 'green',
      number: 1,
      shading: 'solid',
      selected: true,
      material: 'gold',
      holo: true,
      marked: true,
      magnet: true,
      stamps: ['prism', 'powder', 'time_crystal', 'mirror'],
      retriggerCount: 2,
      stickyCharges: 1, // Cracked on board — must restore to full 2!
      health: 1,
      bonusPoints: 25,
      bonusMoney: 20,
      orchardStacks: 2,
      isMirrorSplitter: true,
      isTrapSpike: true,
      isCursedChest: true,
      // Transient flags that MUST NEVER leak onto LabDeckCard:
      ephemeral: true,
      phantomWildOverlay: true,
      phantomWildTrait: 'color',
      twinOf: 'other-card',
      chest: 120,
      chestCoins: 40,
      goldenEgg: true,
      isGoldenBall: true,
      isGleam: true,
      isGleamCard: true,
      isBrainCard: true,
      isCrystalLocked: true,
      crystalHitsLeft: 2,
      frozen: 2,
      locked: true,
      thawed: true,
      isTrapBomb: true,
      isBombedChest: true,
    };

    const template = buildClonedDeckCardTemplate({
      boardCard,
      canonical,
      activeAttributes: ['color', 'shape'],
      simplifiedTrait: null,
      wasOiledSlot: true,
      sapBonus: 1,
    });

    // Active trait (`color`) takes board paint; inactive traits (`number`, `shading`) preserve canonical DNA!
    expect(template.color).toBe('green');
    expect(template.shape).toBe('oval');
    expect(template.number).toBe(3);
    expect(template.shading).toBe('open');
    // Every persistent effect preserved:
    expect(template.material).toBe('gold');
    expect(template.holo).toBe(true);
    expect(template.marked).toBe(true);
    expect(template.wildMask).toEqual({ shading: true });
    expect(template.retriggerCount).toBe(2);
    expect(template.stickyCharges).toBe(2); // Restored from 1 to 2, not inflated by sapBonus!
    expect(template.bonusPoints).toBe(25);
    expect(template.bonusMoney).toBe(20);
    expect(template.isMirrorSplitter).toBe(true);
    // Separate Chrysalis card preserves `isChrysalis` cleanly without Sticky (Orchard × Sticky exclusion):
    const chrysTemplate = buildClonedDeckCardTemplate({
      boardCard: { ...boardCard, orchardKind: 'chrysalis', stickyCharges: undefined, health: undefined },
      canonical,
      activeAttributes: ['color', 'shape'],
      simplifiedTrait: null,
    });
    expect(chrysTemplate.isChrysalis).toBe(true);
    expect(chrysTemplate.stickyCharges).toBeUndefined();
    // Board-only Spike (canonical has none) and finite Dare chests are fight hazards: never cloned.
    expect(template.isTrapSpike).toBeUndefined();
    expect(template.isCursedChest).toBeUndefined();
    expect(template.stamps).toEqual(
      expect.arrayContaining(['prism', 'powder', 'time_crystal', 'mirror', 'oil', 'retrigger'])
    );

    // Zero transient / board-only fields leaked:
    const raw = template as Record<string, unknown>;
    for (const forbidden of [
      'selected', 'ephemeral', 'phantomWildOverlay', 'phantomWildTrait', 'twinOf',
      'bounty', 'chest', 'chestCoins', 'goldenEgg', 'isGoldenBall', 'orchardKind',
      'orchardStacks', 'isGleam', 'isGleamCard', 'isBrainCard', 'isCrystalLocked',
      'crystalHitsLeft', 'frozen', 'locked', 'thawed', 'isTrapBomb', 'isBombedChest', 'isCursedChest',
      'isTrapSpike', 'health',
    ]) {
      expect(raw[forbidden]).toBeUndefined();
    }

    // Materializing back onto a live board restores Mirror Splitter, Marks, Sticky, Holo, Gold, Stamps, etc. (and Chrysalis without Sticky).
    const materialized = deckCardToBoardCard({ ...template, id: 'deck-clone-f1-m1-1' });
    expect(materialized.isMirrorSplitter).toBe(true);
    expect(materialized.marked).toBe(true);
    expect(materialized.magnet).toBe(true);
    expect(materialized.stickyCharges).toBe(2);
    expect(materialized.holo).toBe(true);
    expect(materialized.material).toBe('gold');
    expect(deckCardToBoardCard({ ...chrysTemplate, id: 'deck-clone-chrys' }).orchardKind).toBe('chrysalis');
    expect(deckCardChanges({ ...template, id: 'deck-clone-f1-m1-1' }).some(ch => ch.id === 'mirror_splitter')).toBe(true);
  });

  it('never leaks Piñata bounty armor as Sticky charges', () => {
    const template = buildClonedDeckCardTemplate({
      boardCard: {
        id: 'pin-1',
        shape: 'oval',
        color: 'red',
        number: 1,
        shading: 'solid',
        selected: false,
        bounty: 195,
        stickyCharges: 2,
        health: 2,
        holo: true,
      },
      activeAttributes: ['color', 'shape'],
    });
    expect(template.holo).toBe(true);
    expect(template.stickyCharges).toBeUndefined();
    expect((template as Record<string, unknown>).bounty).toBeUndefined();
  });

  it('survives Wave-0 Glass shatter and captures Wave-0 permanent upgrades (Golden Bone Holo+Gold)', () => {
    // 1. Glass card shatters during Wave 0, yet Clone Mirror still duplicates 3 Glass copies into the deck!
    let sawShatterAndClone = false;
    for (let seed = 1; seed <= 40 && !sawShatterAndClone; seed++) {
      const base = createLabRunForFighter('Corgi', 700 + seed);
      const run = evolveLabWeaponBranch(
        {
          ...base,
          freeEvoTokens: 1,
          weapons: ['clone-mirror'],
          weaponSlots: [{ uid: 'w-cm', id: 'clone-mirror', level: 5 }], // 100% proc
          relics: [],
        },
        'clone-mirror',
        'A'
      );
      const started = startLabFloor(run);
      const glassDeckCard = started.run.deck![2];
      glassDeckCard.material = 'glass';
      glassDeckCard.bonusMoney = 20;
      const ds = (started.fight as LabFightRuntimeState).deckState!;
      const board = makeCleanBoard(
        {
          2: {
            deckCardId: glassDeckCard.id,
            shape: glassDeckCard.shape,
            color: glassDeckCard.color,
            number: glassDeckCard.number,
            shading: glassDeckCard.shading,
            material: 'glass',
            bonusMoney: 20,
          },
          0: { shape: glassDeckCard.shape, color: glassDeckCard.color, number: glassDeckCard.number, shading: glassDeckCard.shading },
          1: { shape: glassDeckCard.shape, color: glassDeckCard.color, number: glassDeckCard.number, shading: glassDeckCard.shading },
        },
        started.run.deck
      );
      const res = resolveLabMatch(
        started.run,
        { ...started.fight, deckState: ds, board, activeAttributes: ['color', 'shape'], baseAttributes: ['color', 'shape'], foeHp: 99999, foeMaxHp: 99999 } as LabFightRuntimeState,
        [board[0], board[1], board[2]]
      );
      const originalShattered = !res.run.deck!.some(c => c.id === glassDeckCard.id);
      const clonedGlass = res.run.deck!.filter(c => c.id.startsWith('deck-clone-') && c.material === 'glass' && c.bonusMoney === 20);
      if (originalShattered) {
        expect(clonedGlass.length).toBe(WEAPON_UPGRADES['clone-mirror'].evoACopies[4]);
        sawShatterAndClone = true;
      }
    }
    expect(sawShatterAndClone).toBe(true);

    // 2. Corgi Golden Ball upgrades the 3rd card to Holo + Gold in Wave 0 -> Clone Mirror copies the Holo + Gold!
    const corgiBase = createLabRunForFighter('Corgi', 808);
    const corgiRun = evolveLabWeaponBranch(
      {
        ...corgiBase,
        freeEvoTokens: 1,
        weapons: ['clone-mirror'],
        weaponSlots: [{ uid: 'w-cm', id: 'clone-mirror', level: 5 }],
        relics: [],
      },
      'clone-mirror',
      'B' // Evo B guarantees copy on 3 identical cards without adding Holo itself!
    );
    const corgiStart = startLabFloor(corgiRun);
    const thirdDeckId = corgiStart.run.deck![2].id;
    const deckBefore = corgiStart.run.deck!.length;
    const corgiBoard = makeCleanBoard(
      {
        0: { shape: 'oval', color: 'red', number: 1, shading: 'solid' },
        1: { shape: 'oval', color: 'red', number: 1, shading: 'solid' },
        2: { deckCardId: thirdDeckId, shape: 'oval', color: 'red', number: 1, shading: 'solid', isGoldenBall: true },
      },
      corgiStart.run.deck
    );
    const corgiRes = resolveLabMatch(
      corgiStart.run,
      {
        ...corgiStart.fight,
        board: corgiBoard,
        goldenBallSlot: 2,
        goldenBallCardId: corgiBoard[2].id,
        activeAttributes: ['color', 'shape'],
        baseAttributes: ['color', 'shape'],
        foeHp: 99999,
        foeMaxHp: 99999,
      },
      [corgiBoard[0], corgiBoard[1], corgiBoard[2]]
    );
    const clonedAfterBall = corgiRes.run.deck!.slice(deckBefore);
    expect(clonedAfterBall.length).toBe(WEAPON_UPGRADES['clone-mirror'].copies[4]);
    expect(clonedAfterBall.every(c => c.holo === true && c.material === 'gold')).toBe(true);
    expect(clonedAfterBall.every(c => (c as unknown as Record<string, unknown>).isGoldenBall === undefined)).toBe(true);
  });

  it('strictly enforces the 40% MAX_IDENTICAL_DNA_RATIO cap and stops cleanly without false steps', () => {
    const rng = createSeededDeckRng(42);
    const deck = createInitialRunDeck(rng);
    let ds = createFightDeckState(deck, rng, 1);
    const template: Omit<LabDeckCard, 'id'> = {
      shape: 'oval',
      color: 'red',
      number: 1,
      shading: 'solid',
      material: 'gold',
      holo: true,
    };

    // Repeatedly insert 3 permanent copies until hitting the 40% cap
    let hitCap = false;
    for (let step = 0; step < 30; step++) {
      const res = insertPermanentDeckClones(ds, template, 3, `deck-clone-f1-m${step + 1}`, rng);
      ds = res.deckState;
      const targetKey = getCardDnaKey(template);
      const count = ds.deck.filter(c => getCardDnaKey(c) === targetKey).length;
      expect(count / ds.deck.length).toBeLessThanOrEqual(MAX_IDENTICAL_DNA_RATIO + 1e-9);
      if (res.hitDnaCap) {
        hitCap = true;
        break;
      }
    }
    expect(hitCap).toBe(true);
    expect(canAddCardWithDna(ds.deck, template)).toBe(false);

    // One more attempt when already capped emits 0 addedCards!
    const cappedRes = insertPermanentDeckClones(ds, template, 3, 'deck-clone-f1-m99', rng);
    expect(cappedRes.addedCards).toHaveLength(0);
    expect(cappedRes.hitDnaCap).toBe(true);
  });

  it('persists clones across floors with strictly unique IDs and fires even on floor-winning KO Matches (never Echoes)', () => {
    const base = createLabRunForFighter('Corgi', 909);
    const run = evolveLabWeaponBranch(
      {
        ...base,
        freeEvoTokens: 1,
        weapons: ['clone-mirror'],
        weaponSlots: [{ uid: 'w-cm', id: 'clone-mirror', level: 5 }], // Evo A Lv 5 = 100%, 7 copies, +68 dmg
        relics: [],
      },
      'clone-mirror',
      'A'
    );

    // Floor 1: lethal 1-HP KO Match still triggers Clone Mirror permanent deck growth!
    const f1 = startLabFloor(run);
    const f1Board = makeCleanBoard(
      {
        0: { shape: 'oval', color: 'red', number: 1, shading: 'solid' },
        1: { shape: 'oval', color: 'red', number: 1, shading: 'solid' },
        2: { shape: 'oval', color: 'red', number: 1, shading: 'solid', bonusPoints: 10 },
      },
      f1.run.deck
    );
    const koRes = resolveLabMatch(
      f1.run,
      { ...f1.fight, board: f1Board, activeAttributes: ['color', 'shape'], baseAttributes: ['color', 'shape'], foeHp: 1, foeMaxHp: 100 },
      [f1Board[0], f1Board[1], f1Board[2]]
    );
    expect(koRes.foeDefeated).toBe(true);
    expect(koRes.run.deck!.length).toBe(81 + 7);
    const f1Added = koRes.run.deck!.slice(81);
    expect(f1Added.every(c => c.holo && c.bonusPoints === 10 + WEAPON_UPGRADES['clone-mirror'].evoACopyDmg[4])).toBe(true);

    // Echo Match must NOT trigger Clone Mirror
    const echoRes = resolveLabMatch(
      f1.run,
      { ...f1.fight, board: f1Board, activeAttributes: ['color', 'shape'], baseAttributes: ['color', 'shape'], foeHp: 99999, foeMaxHp: 99999 },
      [f1Board[0], f1Board[1], f1Board[2]],
      { isEcho: true }
    );
    expect(echoRes.run.deck!.length).toBe(81);
    expect(echoRes.steps.some(s => s.sourceRef === 'weapon:clone-mirror')).toBe(false);

    // Advance to Floor 2 (where startLabFloor resets deckState.nextCardSeq to 1!) and clone again -> ZERO ID collisions!
    const afterWin = advanceAfterLabFloorWin(koRes.run, koRes.fight);
    const f2 = startLabFloor({ ...afterWin, floor: 2 });
    expect(f2.run.deck!.length).toBe(88);
    const f2Board = makeCleanBoard(
      {
        0: { shape: 'diamond', color: 'green', number: 2, shading: 'striped' },
        1: { shape: 'diamond', color: 'green', number: 2, shading: 'striped' },
        2: { shape: 'diamond', color: 'green', number: 2, shading: 'striped' },
      },
      f2.run.deck
    );
    const f2Res = resolveLabMatch(
      f2.run,
      { ...f2.fight, board: f2Board, activeAttributes: ['color', 'shape'], baseAttributes: ['color', 'shape'], foeHp: 99999, foeMaxHp: 99999 },
      [f2Board[0], f2Board[1], f2Board[2]]
    );
    expect(f2Res.run.deck!.length).toBe(95);
    const allIds = f2Res.run.deck!.map(c => c.id);
    expect(new Set(allIds).size).toBe(allIds.length);
  });

  it('rolls independently per weapon trigger (Monkey 2 side cards can proc 0x, 1x for 3 copies, or 2x for 6 copies)', () => {
    const addedCounts = new Set<number>();
    for (let s = 1; s <= 120; s++) {
      const base = createLabRunForFighter('Monkey', 30_000 + s);
      const run: LabRunState = {
        ...base,
        weapons: ['clone-mirror'],
        weaponSlots: [{ uid: 'w-cm', id: 'clone-mirror', level: 1 }],
        evolvedWeapons: [],
        relics: [],
      };
      const started = startLabFloor(run);
      const deckBefore = started.run.deck!.length;
      const board = makeCleanBoard(
        {
          0: { shape: 'oval', color: 'red', number: 1, shading: 'solid' }, // col 0 (wing)
          1: { shape: 'diamond', color: 'green', number: 2, shading: 'solid' }, // col 1 (center)
          2: { shape: 'squiggle', color: 'purple', number: 3, shading: 'solid', holo: true }, // col 2 (wing -> 2 side cards = 2 triggers!)
        },
        started.run.deck
      );
      const res = resolveLabMatch(
        started.run,
        { ...started.fight, board, activeAttributes: ['color', 'shape'], baseAttributes: ['color', 'shape'], foeHp: 99999, foeMaxHp: 99999 },
        [board[0], board[1], board[2]]
      );
      addedCounts.add(res.run.deck!.length - deckBefore);
    }
    expect(addedCounts.has(0)).toBe(true);
    expect(addedCounts.has(3)).toBe(true);
    expect(addedCounts.has(6)).toBe(true);
  });

  it('R10: preserves canonical Sticky under Piñata tokens, blocks Chrysalis+Sticky hybrids, and strips Sticky/Chrysalis in applyMirrorStampCopy over hazards', () => {
    const canonicalSticky: LabDeckCard = {
      id: 'dk-sticky',
      shape: 'oval',
      color: 'red',
      number: 1,
      shading: 'solid',
      material: 'paper',
      stickyCharges: 2,
      stamps: ['sticky'],
    };
    const pinataOnSticky: LabBoardCard = {
      id: 'b-pin',
      deckCardId: 'dk-sticky',
      shape: 'oval',
      color: 'red',
      number: 1,
      shading: 'solid',
      selected: false,
      material: 'paper',
      bounty: 200,
      stickyCharges: 2,
      health: 2,
      stamps: ['sticky'],
    };
    const clonedFromPinata = buildClonedDeckCardTemplate({
      boardCard: pinataOnSticky,
      canonical: canonicalSticky,
      activeAttributes: ['shape', 'color'],
    });
    expect(clonedFromPinata.stickyCharges).toBe(2);
    expect(clonedFromPinata.stamps?.includes('sticky')).toBe(true);

    // Chrysalis NEVER inherits Sticky even if board/canonical carries legacy 'sticky' stamp!
    const chrysalisBoard: LabBoardCard = {
      id: 'b-chrys',
      shape: 'diamond',
      color: 'green',
      number: 2,
      shading: 'striped',
      selected: false,
      material: 'paper',
      orchardKind: 'chrysalis',
      stamps: ['sticky'],
    };
    const clonedChrys = buildClonedDeckCardTemplate({
      boardCard: chrysalisBoard,
      canonical: undefined,
      activeAttributes: ['shape', 'color'],
    });
    expect(clonedChrys.isChrysalis).toBe(true);
    expect(clonedChrys.stickyCharges).toBeUndefined();
    expect(clonedChrys.stamps?.includes('sticky')).toBeFalsy();

    // deckCardToBoardCard never materializes Sticky onto a Chrysalis card.
    const materialized = deckCardToBoardCard({
      id: 'dk-legacy-chrys',
      shape: 'oval',
      color: 'red',
      number: 1,
      shading: 'solid',
      isChrysalis: true,
      stickyCharges: 2,
      stamps: ['sticky', 'oil'],
    });
    expect(materialized.orchardKind).toBe('chrysalis');
    expect(materialized.stickyCharges).toBeUndefined();
    expect(materialized.stamps?.includes('sticky')).toBeFalsy();
    expect(materialized.stamps?.includes('oil')).toBe(true);

    // applyMirrorStampCopy over a Spike Trap strips Sticky and Chrysalis while preserving Spike.
    const deck: LabDeckCard[] = [
      { id: 'src-sticky', shape: 'oval', color: 'red', number: 1, shading: 'solid', stickyCharges: 2, stamps: ['sticky', 'mirror'] },
      { id: 'src-chrys', shape: 'diamond', color: 'green', number: 2, shading: 'striped', isChrysalis: true, stamps: ['mirror'] },
      { id: 'tgt-spike', shape: 'squiggle', color: 'purple', number: 3, shading: 'open', isTrapSpike: true },
      ...createInitialRunDeck(() => 0.42).slice(0, 20),
    ];
    const copyStickyOverSpike = applyMirrorStampCopy(deck, 'src-sticky', 'tgt-spike');
    expect(copyStickyOverSpike.copied).toBe(true);
    const out1 = copyStickyOverSpike.deck.find(c => c.id === 'tgt-spike')!;
    expect(out1.isTrapSpike).toBe(true);
    expect(out1.stickyCharges).toBeUndefined();
    expect(out1.stamps?.includes('sticky')).toBeFalsy();

    const copyChrysOverSpike = applyMirrorStampCopy(deck, 'src-chrys', 'tgt-spike');
    expect(copyChrysOverSpike.copied).toBe(true);
    const out2 = copyChrysOverSpike.deck.find(c => c.id === 'tgt-spike')!;
    expect(out2.isTrapSpike).toBe(true);
    expect(out2.isChrysalis).toBeUndefined();

    // Wave-0 Copy Stamp prefers clean non-hazard matched partner over Spike Trap!
    const base = createLabRunForFighter('Corgi', 10050);
    const copyStart = startLabFloor({ ...base, weapons: [], weaponSlots: undefined, relics: [] }, { foeMaxHpOverride: 99999 });
    const d0 = copyStart.run.deck![0].id;
    const d1 = copyStart.run.deck![1].id;
    const d2 = copyStart.run.deck![2].id;
    copyStart.run.deck![0] = { ...copyStart.run.deck![0], stamps: ['mirror'], stickyCharges: 2 };
    copyStart.run.deck![1] = { ...copyStart.run.deck![1], isTrapSpike: true };
    (copyStart.fight as LabFightRuntimeState).deckState!.deck = [...copyStart.run.deck!];
    const cBoard = makeCleanBoard({
      0: { deckCardId: d0, stamps: ['mirror'], stickyCharges: 2, health: 2 },
      1: { deckCardId: d1, isTrapSpike: true },
      2: { deckCardId: d2 },
    });
    const copyRes = resolveLabMatch(
      copyStart.run,
      { ...copyStart.fight, board: cBoard, activeAttributes: ['shape', 'color'], baseAttributes: ['shape', 'color'] },
      [cBoard[0], cBoard[1], cBoard[2]]
    );
    // Clean partner d2 should receive the copy, NOT Spike Trap d1!
    expect(copyRes.run.deck!.find(d => d.id === d2)?.stickyCharges).toBe(2);
    expect(copyRes.run.deck!.find(d => d.id === d1)?.stickyCharges).toBeUndefined();
  });
});
