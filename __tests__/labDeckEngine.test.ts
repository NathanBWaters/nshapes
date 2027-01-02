/**
 * Comprehensive Unit & Property Test Suite for `src/lab/deckEngine.ts`
 * (Master Plan v3 §5.2, §5.3, §6, §8.1).
 */
import type { AttributeName, BoardConnection } from '@/types';
import {
  addCardToDeck,
  allValidSetsWithWilds,
  applyBoardGrowWake,
  applyBoardShrinkRescue,
  applyGlassCoat,
  applyGoldDip,
  applyMirrorStampCopy,
  applyRetriggerStamp,
  applyShopCraftAction,
  applySingleTraitWild,
  applySteelForge,
  boardSlotsFromArrays,
  boardSlotsToArrays,
  canAddCardWithDna,
  cardHasPopOffStamp,
  classifyBoardSlot,
  classifyLabSetWithWilds,
  cloneDeckCard,
  computeGlassMultiplier,
  computeGoldCoinMultiplier,
  computeSetRetriggerCount,
  computeSteelBoardMultiplier,
  countFullWildcards,
  countSingleTraitWildcards,
  createFightDeckState,
  createInitialBoardSlots,
  createInitialRunDeck,
  createSeededDeckRng,
  DECK_INITIAL_SIZE,
  DECK_MIN_CARDS,
  deckCardToBoardCard,
  DEFAULT_CAIRN_SLOT,
  discardDeckCard,
  drawDeckCard,
  enforceBoardOccupancyBudget,
  getBoardOccupancyBudget,
  getCardDnaKey,
  getDeckSummary,
  getMaxIdenticalDnaCount,
  getRetriggerPackCost,
  getShopCraftCost,
  INNER_SANCTUARY_SLOTS,
  isOrchardCard,
  isProtectedOrchard,
  isValidLabSetWithWilds,
  MAX_IDENTICAL_DNA_RATIO,
  MAX_RETRIGGER_PER_CARD,
  MAX_RETRIGGERS_PER_SET,
  maxUnmatchableAndProtected,
  POP_OFF_STAMPS,
  resetSetReshuffles,
  resolveDeckSafeSolvency,
  shatterGlassCard,
  type LabBoardCard,
  type LabDeckState,
  type PopOffStampId,
} from '@/lab/deckEngine';
import type { LabDeckCard } from '@/lab/types';

const makeCard = (
  id: string,
  over: Partial<LabBoardCard> = {}
): LabBoardCard => ({
  id,
  shape: 'oval',
  color: 'red',
  number: 1,
  shading: 'solid',
  selected: false,
  material: 'paper',
  ...over,
});

const makeDeckCard = (
  id: string,
  over: Partial<LabDeckCard> = {}
): LabDeckCard => ({
  id,
  shape: 'oval',
  color: 'red',
  number: 1,
  shading: 'solid',
  material: 'paper',
  ...over,
});

// ─── 1. Canonical 81-Card Deck, Floor Reforge & 40% Clone Cap ────────────────

describe('Canonical 81-card full-DNA deck & lifecycle', () => {
  it('generates all 3^4 = 81 distinct (color, shape, number, shading) cards deterministically', () => {
    const deckA = createInitialRunDeck(createSeededDeckRng(42));
    const deckB = createInitialRunDeck(createSeededDeckRng(42));
    const deckC = createInitialRunDeck(createSeededDeckRng(99));

    expect(deckA).toHaveLength(DECK_INITIAL_SIZE);
    expect(deckA).toEqual(deckB);
    expect(deckA.map(c => c.id)).not.toEqual(deckC.map(c => c.id));

    const dnaKeys = new Set(deckA.map(getCardDnaKey));
    const ids = new Set(deckA.map(c => c.id));
    expect(dnaKeys.size).toBe(81);
    expect(ids.size).toBe(81);

    const summary = getDeckSummary(deckA);
    expect(summary.totalCards).toBe(81);
    expect(summary.byColor).toEqual({ red: 27, green: 27, purple: 27 });
    expect(summary.byShape).toEqual({ oval: 27, squiggle: 27, diamond: 27 });
    expect(summary.byNumber).toEqual({ 1: 27, 2: 27, 3: 27 });
    expect(summary.byShading).toEqual({ solid: 27, striped: 27, open: 27 });
    expect(summary.paperCount).toBe(81);
    expect(summary.fragileTraits).toEqual([]);
  });

  it('draws from drawPile, reshuffles discardPile tracking reshufflesThisSet, and uses ephemeral Paper Proxies when boardSize > deck', () => {
    const rng = createSeededDeckRng(777);
    const fullDeck = createInitialRunDeck(rng);
    const thinDeck = fullDeck.slice(0, DECK_MIN_CARDS); // 15 cards
    let state = createFightDeckState(thinDeck, rng);

    // Deal an 18-card board from a 15-card deck -> 15 real + 3 ephemeral proxies
    const dealt: LabBoardCard[] = [];
    let proxyCount = 0;
    for (let i = 0; i < 18; i++) {
      const res = drawDeckCard(state, rng);
      state = res.deckState;
      dealt.push(res.card);
      if (res.usedEphemeralProxy) proxyCount += 1;
    }
    expect(proxyCount).toBe(3);
    expect(dealt.slice(0, 15).every(c => !c.ephemeral && Boolean(c.deckCardId))).toBe(true);
    expect(dealt.slice(15).every(c => c.ephemeral === true && c.deckCardId === undefined)).toBe(true);
    expect(state.deck).toHaveLength(DECK_MIN_CARDS); // Ephemeral proxies NEVER enter run.deck

    // Discarding an ephemeral proxy never leaks it into discardPile
    const beforeDiscardLen = state.discardPile.length;
    state = discardDeckCard(state, dealt[16]);
    expect(state.discardPile.length).toBe(beforeDiscardLen);

    // Discarding 2 real cards and drawing triggers reshuffle #1
    state = discardDeckCard(state, dealt[0]);
    state = discardDeckCard(state, dealt[1]);
    expect(state.discardPile).toHaveLength(2);

    const draw1 = drawDeckCard(state, rng, 1);
    expect(draw1.reshuffled).toBe(true);
    expect(draw1.usedEphemeralProxy).toBe(false);
    expect(draw1.deckState.reshufflesThisSet).toBe(1);

    // Draw remaining card from drawPile, discard both, and hit maxReshufflesPerSet = 1
    const draw2 = drawDeckCard(draw1.deckState, rng, 1);
    expect(draw2.reshuffled).toBe(false);
    let capped = discardDeckCard(draw2.deckState, draw1.card);
    capped = discardDeckCard(capped, draw2.card);

    const draw3 = drawDeckCard(capped, rng, 1);
    expect(draw3.reshuffled).toBe(false);
    expect(draw3.usedEphemeralProxy).toBe(true);
    expect(draw3.card.ephemeral).toBe(true);

    // After resetting reshuffles for next Set, reshuffling works again!
    const reset = resetSetReshuffles(capped);
    const draw4 = drawDeckCard(reset, rng, 1);
    expect(draw4.reshuffled).toBe(true);
    expect(draw4.usedEphemeralProxy).toBe(false);
  });

  it('shatters Glass above 15 permanently, and immediately reforges balanced plain Paper at the 15-card floor', () => {
    const rng = createSeededDeckRng(505);
    const base = createInitialRunDeck(rng).slice(0, 16).map(applyGlassCoat);
    let state = createFightDeckState(base, rng);

    // 16 -> 15: no reforge needed
    const first = shatterGlassCard(state, state.deck[0].id);
    expect(first.shattered).toBe(true);
    expect(first.reforgedCard).toBeNull();
    expect(first.deckState.deck).toHaveLength(15);
    state = first.deckState;

    // Repeatedly shattering every Glass card at the 15-card floor NEVER drops deck below 15!
    for (let step = 0; step < 25; step++) {
      const target = state.deck.find(c => c.material === 'glass') ?? state.deck[0];
      const res = shatterGlassCard(state, target.id);
      expect(res.shattered).toBe(true);
      expect(res.deckState.deck).toHaveLength(DECK_MIN_CARDS);
      expect(res.reforgedCard).not.toBeNull();
      expect(res.reforgedCard!.material).toBe('paper');
      expect(res.reforgedCard!.stamps).toBeUndefined();
      expect(res.reforgedCard!.wildMask).toBeUndefined();
      expect(res.reforgedCard!.holo).toBeUndefined();
      // Reforged card exists in both deck and discardPile, never still containing shattered ID
      expect(res.deckState.deck.some(c => c.id === target.id)).toBe(false);
      expect(res.deckState.drawPile.some(c => c.id === target.id)).toBe(false);
      expect(res.deckState.discardPile.some(c => c.id === res.reforgedCard!.id)).toBe(true);
      state = res.deckState;
    }
    // Zero Glass left — infinite-Glass exploit mathematically impossible!
    expect(getDeckSummary(state.deck).glassCount).toBe(0);
    expect(state.deck).toHaveLength(DECK_MIN_CARDS);
  });

  it('strictly enforces the 40% MAX_IDENTICAL_DNA_RATIO clone cap on cloning, adding, and Mirror Stamp', () => {
    const rng = createSeededDeckRng(101);
    let deck = createInitialRunDeck(rng).slice(0, 15);
    const source = deck[0];

    // Clone source until cap is reached: every accepted state MUST stay <= 40% identical DNA
    let rejected = false;
    for (let i = 0; i < 20; i++) {
      const res = cloneDeckCard(deck, source.id, `clone-${i}`);
      const countOfSourceDna = res.deck.filter(
        c => getCardDnaKey(c) === getCardDnaKey(source)
      ).length;
      expect(countOfSourceDna / res.deck.length).toBeLessThanOrEqual(MAX_IDENTICAL_DNA_RATIO + 1e-9);
      if (!res.clonedCard) {
        rejected = true;
        expect(res.reason).toBe('MAX_IDENTICAL_DNA_RATIO_EXCEEDED');
        break;
      }
      deck = res.deck;
    }
    expect(rejected).toBe(true);

    // Direct addCardToDeck also enforces the exact 40% ceiling
    const maxAtCurrent = getMaxIdenticalDnaCount(deck.length + 1);
    const currentSame = deck.filter(c => getCardDnaKey(c) === getCardDnaKey(source)).length;
    expect(currentSame + 1).toBeGreaterThan(maxAtCurrent);
    expect(canAddCardWithDna(deck, source)).toBe(false);

    const addRes = addCardToDeck(deck, makeDeckCard('extra-dup', {
      shape: source.shape,
      color: source.color,
      number: source.number,
      shading: source.shading,
    }));
    expect(addRes.added).toBe(false);
    expect(addRes.reason).toBe('MAX_IDENTICAL_DNA_RATIO_EXCEEDED');

    // Mirror Stamp copy also refuses to break 40% identical DNA!
    const other = deck.find(c => getCardDnaKey(c) !== getCardDnaKey(source))!;
    const mirrorRes = applyMirrorStampCopy(deck, source.id, other.id);
    expect(mirrorRes.copied).toBe(false);
    expect(mirrorRes.reason).toBe('MAX_IDENTICAL_DNA_RATIO_EXCEEDED');
  });

  it('builds a complete glanceable Deck Summary with superstars sorted first', () => {
    const rng = createSeededDeckRng(321);
    let deck = createInitialRunDeck(rng).slice(0, 20);
    deck[0] = applyGlassCoat(deck[0]);
    deck[1] = applyGoldDip(deck[1]);
    deck[2] = applySteelForge(deck[2]);
    deck[3] = applySingleTraitWild(deck[3], 'color');
    deck[4] = applyRetriggerStamp(applyRetriggerStamp(deck[4], 1).card, 1).card;
    deck[5] = { ...deck[5], stamps: ['oil', 'sticky'], stickyCharges: 2, holo: true };

    const summary = getDeckSummary(deck);
    expect(summary.totalCards).toBe(20);
    expect(summary.glassCount).toBe(1);
    expect(summary.goldCount).toBe(1);
    expect(summary.steelCount).toBe(1);
    expect(summary.paperCount).toBe(17);
    expect(summary.singleWildCount).toBe(1);
    expect(summary.wildByTrait.color).toBe(1);
    expect(summary.retriggerCardCount).toBe(1);
    expect(summary.totalRetriggerStamps).toBe(2);
    expect(summary.stickyCount).toBe(1);
    expect(summary.holoCount).toBe(1);
    expect(summary.stamps.oil).toBe(1);
    expect(summary.totalPopOffStamps).toBe(1);
    // Superstar IDs put wild/retrigger/holo/mutated cards at the very top!
    expect(summary.superstarIds.slice(0, 6)).toEqual(
      expect.arrayContaining([deck[0].id, deck[1].id, deck[2].id, deck[3].id, deck[4].id, deck[5].id])
    );
  });
});

// ─── 2. Single-Trait Wildcard SET Truth Table & Generous Wild Law ────────────

describe('Single-Trait Wildcard SET Legality & Generous Wild Law (w = 0..3)', () => {
  const ATTRS_2: AttributeName[] = ['color', 'shape'];
  const ATTRS_4: AttributeName[] = ['color', 'shape', 'number', 'shading'];

  it('verifies exact per-trait truth table across w = 0, 1, 2, 3', () => {
    // w = 0: standard SET
    const validAllSame = [
      makeCard('a', { color: 'red', shape: 'oval' }),
      makeCard('b', { color: 'red', shape: 'oval' }),
      makeCard('c', { color: 'red', shape: 'oval' }),
    ];
    const validAllDiff = [
      makeCard('a', { color: 'red', shape: 'oval' }),
      makeCard('b', { color: 'green', shape: 'squiggle' }),
      makeCard('c', { color: 'purple', shape: 'diamond' }),
    ];
    const invalidColor = [
      makeCard('a', { color: 'red', shape: 'oval' }),
      makeCard('b', { color: 'red', shape: 'oval' }),
      makeCard('c', { color: 'purple', shape: 'oval' }),
    ];
    expect(isValidLabSetWithWilds(validAllSame, ATTRS_2)).toBe(true);
    expect(isValidLabSetWithWilds(validAllDiff, ATTRS_2)).toBe(true);
    expect(isValidLabSetWithWilds(invalidColor, ATTRS_2)).toBe(false);

    // w = 1 on color: ALWAYS legal on color (even when two real cards are red + purple!)
    const w1Same = [
      makeCard('a', { color: 'red', shape: 'oval' }),
      makeCard('b', { color: 'red', shape: 'oval' }),
      makeCard('c', { color: 'purple', shape: 'oval', wildMask: { color: true } }),
    ];
    const w1Diff = [
      makeCard('a', { color: 'red', shape: 'oval' }),
      makeCard('b', { color: 'green', shape: 'squiggle' }),
      makeCard('c', { color: 'red', shape: 'diamond', wildMask: { color: true } }),
    ];
    expect(isValidLabSetWithWilds(w1Same, ATTRS_2)).toBe(true);
    expect(isValidLabSetWithWilds(w1Diff, ATTRS_2)).toBe(true);

    // Single-Trait Wild on color STILL enforces shape strictly!
    const w1ColorBadShape = [
      makeCard('a', { color: 'red', shape: 'oval' }),
      makeCard('b', { color: 'green', shape: 'oval' }),
      makeCard('c', { color: 'red', shape: 'diamond', wildMask: { color: true } }),
    ];
    expect(isValidLabSetWithWilds(w1ColorBadShape, ATTRS_2)).toBe(false);

    // w = 2 on color: ALWAYS legal on color
    const w2Color = [
      makeCard('a', { color: 'red', shape: 'oval' }),
      makeCard('b', { color: 'green', shape: 'oval', wildMask: { color: true } }),
      makeCard('c', { color: 'purple', shape: 'oval', wildMask: { color: true } }),
    ];
    expect(isValidLabSetWithWilds(w2Color, ATTRS_2)).toBe(true);

    // w = 3 on color: ALWAYS legal on color
    const w3Color = [
      makeCard('a', { color: 'red', shape: 'oval', wildMask: { color: true } }),
      makeCard('b', { color: 'red', shape: 'squiggle', wildMask: { color: true } }),
      makeCard('c', { color: 'purple', shape: 'diamond', wildMask: { color: true } }),
    ];
    expect(isValidLabSetWithWilds(w3Color, ATTRS_2)).toBe(true);

    // Full Wildcard counts as wild on ALL 4 active traits
    const withFullWild = [
      makeCard('a', { color: 'red', shape: 'oval', number: 1, shading: 'solid' }),
      makeCard('b', { color: 'green', shape: 'oval', number: 2, shading: 'open' }),
      makeCard('w', { color: 'red', shape: 'diamond', number: 1, shading: 'solid', isWild: true }),
    ];
    expect(isValidLabSetWithWilds(withFullWild, ATTRS_4)).toBe(true);
    expect(countFullWildcards(withFullWild)).toBe(1);
    expect(countFullWildcards(w3Color)).toBe(0);
    expect(countSingleTraitWildcards(w3Color, ATTRS_2)).toBe(3);

    // Unmatchable Class U cards (Steel / Frost / Crystal) are NEVER valid Sets
    expect(
      isValidLabSetWithWilds(
        [validAllSame[0], validAllSame[1], { ...validAllSame[2], material: 'steel' }],
        ATTRS_2
      )
    ).toBe(false);
    expect(
      isValidLabSetWithWilds(
        [validAllSame[0], validAllSame[1], { ...validAllSame[2], frozen: 2, locked: true }],
        ATTRS_2
      )
    ).toBe(false);
  });

  it('enforces Generous Wild Law: w=1 forced identity, w=2 dual-valid, w=3 omni-valid, and clean isAllUnique vs isAllSame resolution', () => {
    // w = 1 forced identity: 2 Orange + 1 Wild-Color MUST be All-Orange, NEVER Rainbow!
    const forcedOrange = classifyLabSetWithWilds(
      [
        makeCard('a', { color: 'red', shape: 'oval' }),
        makeCard('b', { color: 'red', shape: 'oval' }),
        makeCard('c', { color: 'purple', shape: 'oval', wildMask: { color: true } }),
      ],
      ATTRS_2
    );
    expect(forcedOrange.isValid).toBe(true);
    expect(forcedOrange.allSameColor).toBe(true);
    expect(forcedOrange.allOrange).toBe(true);
    expect(forcedOrange.allBlue).toBe(false);
    expect(forcedOrange.isRainbow).toBe(false);
    expect(forcedOrange.perTrait.color?.forcedWildValue).toBe('red');
    expect(forcedOrange.isAllSameEverything).toBe(true);
    expect(forcedOrange.isAllUnique).toBe(false);

    // w = 1 forced identity: Orange + Blue + 1 Wild-Color MUST be Rainbow (forced to Purple), NEVER All-Same!
    const forcedRainbow = classifyLabSetWithWilds(
      [
        makeCard('a', { color: 'red', shape: 'oval' }),
        makeCard('b', { color: 'green', shape: 'squiggle' }),
        makeCard('c', { color: 'red', shape: 'diamond', wildMask: { color: true } }),
      ],
      ATTRS_2
    );
    expect(forcedRainbow.isValid).toBe(true);
    expect(forcedRainbow.isRainbow).toBe(true);
    expect(forcedRainbow.allSameColor).toBe(false);
    expect(forcedRainbow.perTrait.color?.forcedWildValue).toBe('purple');
    expect(forcedRainbow.isAllUnique).toBe(true);
    expect(forcedRainbow.isAllSameEverything).toBe(false);

    // w = 2 Generous Wild Law (Dual-Valid!): 2 Wild-Color + 1 Orange on all-oval shapes
    // Honors BOTH Rainbow AND All-Orange (NOT Blue/Purple), while shape locks whole-Set to isAllSameEverything!
    const dualColor = classifyLabSetWithWilds(
      [
        makeCard('a', { color: 'red', shape: 'oval' }),
        makeCard('b', { color: 'green', shape: 'oval', wildMask: { color: true } }),
        makeCard('c', { color: 'purple', shape: 'oval', wildMask: { color: true } }),
      ],
      ATTRS_2
    );
    expect(dualColor.isValid).toBe(true);
    expect(dualColor.perTrait.color?.dualValid).toBe(true);
    expect(dualColor.isRainbow).toBe(true);
    expect(dualColor.allSameColor).toBe(true);
    expect(dualColor.allOrange).toBe(true);
    expect(dualColor.allBlue).toBe(false);
    expect(dualColor.allPurple).toBe(false);
    expect(dualColor.isAllOrangeCircles).toBe(true);
    expect(dualColor.isAllSameEverything).toBe(true);
    expect(dualColor.isAllUnique).toBe(false);

    // w = 3 Omni-Valid on color: triggers Rainbow AND all 3 individual colors!
    const omniColor = classifyLabSetWithWilds(
      [
        makeCard('a', { color: 'red', shape: 'oval', wildMask: { color: true } }),
        makeCard('b', { color: 'green', shape: 'squiggle', wildMask: { color: true } }),
        makeCard('c', { color: 'purple', shape: 'diamond', wildMask: { color: true } }),
      ],
      ATTRS_2
    );
    expect(omniColor.isValid).toBe(true);
    expect(omniColor.isRainbow).toBe(true);
    expect(omniColor.allSameColor).toBe(true);
    expect(omniColor.allOrange).toBe(true);
    expect(omniColor.allBlue).toBe(true);
    expect(omniColor.allPurple).toBe(true);
    expect(omniColor.isAllUnique).toBe(true);
    expect(omniColor.isAllSameEverything).toBe(false);

    // 2 Full Wildcards + 1 Orange Circle: every trait is dual-valid, mutual exclusion cleanly holds!
    const twoFullWilds = classifyLabSetWithWilds(
      [
        makeCard('a', { color: 'red', shape: 'oval' }),
        makeCard('w1', { color: 'green', shape: 'squiggle', isWild: true }),
        makeCard('w2', { color: 'purple', shape: 'diamond', isWild: true }),
      ],
      ATTRS_2
    );
    expect(twoFullWilds.isValid).toBe(true);
    expect(twoFullWilds.fullWildCount).toBe(2);
    expect(twoFullWilds.isRainbow).toBe(true);
    expect(twoFullWilds.allOrange).toBe(true);
    expect(twoFullWilds.isAllDiffShapes).toBe(true);
    expect(twoFullWilds.allCircles).toBe(true);
    expect(twoFullWilds.isAllOrangeCircles).toBe(true);
    expect(twoFullWilds.canBeAllUnique).toBe(true);
    expect(twoFullWilds.canBeAllSameEverything).toBe(true);
    // Strict mutual exclusion invariant!
    expect(twoFullWilds.isAllUnique && twoFullWilds.isAllSameEverything).toBe(false);
    expect(twoFullWilds.isAllUnique).toBe(true);

    // Clarity Lens (`simplifiedTrait`) ignores the simplified trait cleanly!
    const simplified = classifyLabSetWithWilds(
      [
        makeCard('s1', { color: 'red', shape: 'oval', number: 1 }),
        makeCard('s2', { color: 'red', shape: 'oval', number: 1 }),
        makeCard('s3', { color: 'red', shape: 'oval', number: 2 }),
      ],
      ['color', 'shape', 'number'],
      'number'
    );
    expect(simplified.isValid).toBe(true);
    expect(simplified.numberActive).toBe(false);
    expect(simplified.isAllSameEverything).toBe(true);
  });
});

// ─── 3. Occupancy Budget & 4-Tier Deck-Safe Solvency Solver ──────────────────

describe('Board-Occupancy Budget & 4-Tier Deck-Safe Solvency Solver', () => {
  it('enforces exact occupancy caps across 6, 9, 12, 15, and 18-card boards', () => {
    expect(maxUnmatchableAndProtected(6)).toBe(2);
    expect(maxUnmatchableAndProtected(9)).toBe(5);
    expect(maxUnmatchableAndProtected(12)).toBe(7);
    expect(maxUnmatchableAndProtected(15)).toBe(9);
    expect(maxUnmatchableAndProtected(18)).toBe(11);

    for (const size of [6, 9, 12, 15, 18]) {
      const b = getBoardOccupancyBudget(size);
      expect(b.maxOrchard).toBe(Math.floor(size / 3));
      expect(b.maxSteelDuds).toBe(Math.min(b.maxClassU, Math.max(0, size - 4), Math.floor(size / 2)));
      expect(b.minMatchable).toBeGreaterThanOrEqual(4);
      expect(b.maxUnmatchableAndProtected + b.minMatchable).toBe(size);
    }
  });

  it('obeys 4-tier ejection precedence (ejects Steel Dud before Frost before Orchard)', () => {
    const rng = createSeededDeckRng(88);
    const deck = createInitialRunDeck(rng);
    let deckState = createFightDeckState(deck, rng);

    // 6-card board overloaded with 1 Steel Dud + 1 Frost + 1 Golden Egg (U+P = 3 > 2!)
    const board: LabBoardCard[] = [
      makeCard('s0', { deckCardId: deck[0].id, material: 'steel' }),
      makeCard('s1', { deckCardId: deck[1].id, frozen: 2, locked: true }),
      makeCard('s2', { deckCardId: deck[2].id, goldenEgg: true, orchardKind: 'golden_egg' }),
      makeCard('s3', { deckCardId: deck[3].id }),
      makeCard('s4', { deckCardId: deck[4].id }),
      makeCard('s5', { deckCardId: deck[5].id }),
    ];
    deckState = { ...deckState, drawPile: deck.slice(6) };

    const res = enforceBoardOccupancyBudget(board, deckState, { rng });
    const classes = res.board.map(classifyBoardSlot);
    const up = classes.filter(c => c === 'U' || c === 'P').length;
    const m = classes.filter(c => c === 'M').length;

    expect(up).toBeLessThanOrEqual(2);
    expect(m).toBeGreaterThanOrEqual(4);
    // Steel Dud (slot 0) was ejected FIRST; Frost (slot 1) & Golden Egg (slot 2) survived!
    expect(res.ejectedSlots).toEqual([0]);
    expect(res.board[0].material).not.toBe('steel');
    expect(res.board[1].locked).toBe(true);
    expect(res.board[2].goldenEgg).toBe(true);
  });

  it('resolves Tier 1 (1 plain swap), Tier 2 (2 plain swaps), Tier 3 (special card returned intact to TOP of drawPile), and Tier 4 (1-use Phantom Wild overlay)', () => {
    const ATTRS_3: AttributeName[] = ['color', 'shape', 'number'];

    // --- Tier 1: swap 1 plain Class M card with drawPile ---
    {
      const deck: LabDeckCard[] = [
        makeDeckCard('d0', { color: 'red', shape: 'oval', number: 1 }),
        makeDeckCard('d1', { color: 'red', shape: 'oval', number: 2 }),
        makeDeckCard('d2', { color: 'green', shape: 'diamond', number: 1 }),
        makeDeckCard('d3', { color: 'purple', shape: 'squiggle', number: 2 }),
        makeDeckCard('d4', { color: 'green', shape: 'oval', number: 2 }),
        makeDeckCard('d5', { color: 'purple', shape: 'diamond', number: 1 }),
        // Completing card for (d0, d1): red, oval, 3
        makeDeckCard('d6', { color: 'red', shape: 'oval', number: 3 }),
      ];
      const board: LabBoardCard[] = [
        deckCardToBoardCard(deck[0]),
        deckCardToBoardCard(deck[1]),
        deckCardToBoardCard(deck[2]),
        deckCardToBoardCard(deck[3]),
        { ...deckCardToBoardCard(deck[4]), material: 'steel' }, // Class U
        { ...deckCardToBoardCard(deck[5]), goldenEgg: true, orchardKind: 'golden_egg' }, // Class P
      ];
      const deckState: LabDeckState = {
        deck: [...deck],
        drawPile: [deck[6]],
        discardPile: [],
        reshufflesThisSet: 0,
        nextCardSeq: 100,
      };
      const snapshot = JSON.stringify(deckState.deck);
      const res = resolveDeckSafeSolvency(board, deckState, ATTRS_3);

      expect(res.tierUsed).toBe(1);
      expect(res.modifiedSlots).toHaveLength(1);
      expect(isValidLabSetWithWilds(res.witnessSet.map(i => res.board[i]), ATTRS_3)).toBe(true);
      expect(res.witnessSet.every(i => classifyBoardSlot(res.board[i]) === 'M')).toBe(true);
      expect(JSON.stringify(res.deckState.deck)).toBe(snapshot);
    }

    // --- Tier 2: needs 2 plain Class M swaps to include mandatoryTargetSlot ---
    {
      const deck: LabDeckCard[] = [
        makeDeckCard('t0', { color: 'red', shape: 'oval', number: 1 }), // mandatoryTargetSlot
        makeDeckCard('t1', { color: 'green', shape: 'oval', number: 1 }),
        makeDeckCard('t2', { color: 'green', shape: 'diamond', number: 2 }),
        makeDeckCard('t3', { color: 'green', shape: 'squiggle', number: 1 }),
        makeDeckCard('t4', { color: 'purple', shape: 'diamond', number: 3 }), // Class U
        makeDeckCard('t5', { color: 'purple', shape: 'squiggle', number: 3 }), // Class P
        // Neither t6 nor t7 alone completes with (t0, t1/t2/t3), ONLY together (t0 + t6 + t7 = all red oval 1/2/3)!
        makeDeckCard('t6', { color: 'red', shape: 'oval', number: 2 }),
        makeDeckCard('t7', { color: 'red', shape: 'oval', number: 3 }),
      ];
      const board: LabBoardCard[] = [
        { ...deckCardToBoardCard(deck[0]), isTrapBomb: true },
        deckCardToBoardCard(deck[1]),
        deckCardToBoardCard(deck[2]),
        deckCardToBoardCard(deck[3]),
        { ...deckCardToBoardCard(deck[4]), material: 'steel' },
        { ...deckCardToBoardCard(deck[5]), goldenEgg: true, orchardKind: 'golden_egg' },
      ];
      const deckState: LabDeckState = {
        deck: [...deck],
        drawPile: [deck[6], deck[7]],
        discardPile: [],
        reshufflesThisSet: 0,
        nextCardSeq: 200,
      };
      const res = resolveDeckSafeSolvency(board, deckState, ATTRS_3, {
        mandatoryTargetSlot: 0,
      });

      expect(res.tierUsed).toBe(2);
      expect(res.modifiedSlots).toHaveLength(2);
      expect(res.witnessSet).toContain(0);
      expect(isValidLabSetWithWilds(res.witnessSet.map(i => res.board[i]), ATTRS_3)).toBe(true);
    }

    // --- Tier 3: NO plain Class M slots -> returns 1 special Class M card INTACT to TOP of drawPile ---
    {
      const deck: LabDeckCard[] = [
        applyGlassCoat(makeDeckCard('sp0', { color: 'red', shape: 'oval', number: 1 })),
        applyGlassCoat(makeDeckCard('sp1', { color: 'red', shape: 'oval', number: 2 })),
        { ...applyGoldDip(makeDeckCard('sp2', { color: 'green', shape: 'diamond', number: 1 })), stamps: ['oil'] },
        applyGlassCoat(makeDeckCard('sp3', { color: 'purple', shape: 'squiggle', number: 2 })),
        makeDeckCard('sp4', { color: 'green', shape: 'oval', number: 2, material: 'steel' }),
        makeDeckCard('sp5', { color: 'purple', shape: 'diamond', number: 1 }),
        makeDeckCard('sp6', { color: 'red', shape: 'oval', number: 3 }), // completing card
        makeDeckCard('sp7', { color: 'green', shape: 'squiggle', number: 3 }),
      ];
      const board: LabBoardCard[] = [
        deckCardToBoardCard(deck[0]),
        deckCardToBoardCard(deck[1]),
        deckCardToBoardCard(deck[2]),
        deckCardToBoardCard(deck[3]),
        deckCardToBoardCard(deck[4]), // Class U steel
        { ...deckCardToBoardCard(deck[5]), goldenEgg: true, orchardKind: 'golden_egg' }, // Class P
      ];
      const deckState: LabDeckState = {
        deck: [...deck],
        drawPile: [deck[7], deck[6]],
        discardPile: [],
        reshufflesThisSet: 0,
        nextCardSeq: 300,
      };
      const res = resolveDeckSafeSolvency(board, deckState, ATTRS_3);

      expect(res.tierUsed).toBe(3);
      expect(res.modifiedSlots).toHaveLength(1);
      const returnedTop = res.deckState.drawPile[0];
      expect(returnedTop).toBeDefined();
      // Special displaced card sits intact on TOP of drawPile!
      const originalDisplaced = deck.find(c => c.id === returnedTop.id)!;
      expect(returnedTop).toEqual(originalDisplaced);
      expect(isValidLabSetWithWilds(res.witnessSet.map(i => res.board[i]), ATTRS_3)).toBe(true);
    }

    // --- Tier 4: Cap-Set with EMPTY draw & discard piles -> 1-use phantomWildOverlay (NEVER in run.deck!) ---
    {
      const deck: LabDeckCard[] = [
        makeDeckCard('c0', { color: 'red', shape: 'oval', number: 1, shading: 'solid' }),
        makeDeckCard('c1', { color: 'red', shape: 'oval', number: 2, shading: 'striped' }),
        makeDeckCard('c2', { color: 'green', shape: 'diamond', number: 1, shading: 'solid' }),
        makeDeckCard('c3', { color: 'purple', shape: 'squiggle', number: 2, shading: 'open' }),
        makeDeckCard('c4', { color: 'green', shape: 'oval', number: 2, shading: 'striped', material: 'steel' }),
        makeDeckCard('c5', { color: 'purple', shape: 'diamond', number: 1, shading: 'open' }),
      ];
      const board: LabBoardCard[] = [
        { ...deckCardToBoardCard(deck[0]), isTrapBomb: true },
        deckCardToBoardCard(deck[1]),
        deckCardToBoardCard(deck[2]),
        deckCardToBoardCard(deck[3]),
        deckCardToBoardCard(deck[4]), // Class U steel
        { ...deckCardToBoardCard(deck[5]), goldenEgg: true, orchardKind: 'golden_egg' }, // Class P
      ];
      const deckState: LabDeckState = {
        deck: [...deck],
        drawPile: [],
        discardPile: [],
        reshufflesThisSet: 0,
        nextCardSeq: 400,
      };
      const snapshot = JSON.stringify(deckState.deck);
      const res = resolveDeckSafeSolvency(board, deckState, ['color', 'shape', 'number', 'shading'], {
        mandatoryTargetSlot: 0,
      });

      expect(res.tierUsed).toBe(4);
      expect(res.modifiedSlots).toHaveLength(1);
      expect(res.modifiedSlots[0]).not.toBe(0); // Never overrides the mandatoryTargetSlot!
      expect(res.board[res.modifiedSlots[0]].phantomWildOverlay).toBe(true);
      // Exempt from Full Wildcard x0.5 penalty!
      expect(countFullWildcards(res.witnessSet.map(i => res.board[i]))).toBe(0);
      expect(res.witnessSet).toContain(0);
      expect(isValidLabSetWithWilds(res.witnessSet.map(i => res.board[i]), ['color', 'shape', 'number', 'shading'])).toBe(true);
      // Zero mutation or phantom leak into run.deck!
      expect(JSON.stringify(res.deckState.deck)).toBe(snapshot);
    }
  });

  it('solves 500 randomized nightmare 6-card boards (Steel + Orchard + Frost + Lethal Trap) with ZERO softlocks and ZERO deck DNA mutations', () => {
    const traitSets: readonly (readonly AttributeName[])[] = [
      ['color', 'shape'],
      ['color', 'shape', 'number'],
      ['color', 'shape', 'number', 'shading'],
    ];

    for (let trial = 0; trial < 500; trial++) {
      const rng = createSeededDeckRng(10_000 + trial * 37);
      const activeTraits = traitSets[trial % traitSets.length];
      // Mix full 81-card decks, thin 15-card decks, and extreme Cap-Set empty-pile edge cases!
      const rawDeck = createInitialRunDeck(rng);
      const deckSize = trial % 10 === 0 ? DECK_MIN_CARDS : trial % 5 === 0 ? 24 : 81;
      const deck = rawDeck.slice(0, deckSize).map((c, idx) => {
        if (idx === 0) return applySteelForge(c);
        if (idx === 1 && trial % 3 === 0) return applySteelForge(c);
        if (idx === 3 && trial % 4 === 0) return applyGlassCoat(c);
        if (idx === 4 && trial % 4 === 1) return applySingleTraitWild(c, 'color');
        return c;
      });

      const boardSize = 6;
      const board: LabBoardCard[] = deck.slice(0, boardSize).map(c => deckCardToBoardCard(c));

      // Inject nightmare hazards: Steel Dud(s) + Orchard + Frost + Lethal Trap!
      const trapSlot = 2 + (trial % 4); // slots 2..5
      board[trapSlot] = { ...board[trapSlot], isTrapBomb: true, material: 'paper' };

      // Frost-lock slot 1 (when not trapSlot)
      const frostSlot = trapSlot === 1 ? 0 : 1;
      board[frostSlot] = { ...board[frostSlot], frozen: 2, locked: true };

      // Put Golden Egg Orchard on a non-trap, non-frost slot
      const eggSlot = [0, 1, 2, 3, 4, 5].find(i => i !== trapSlot && i !== frostSlot && board[i].material !== 'steel')!;
      board[eggSlot] = { ...board[eggSlot], goldenEgg: true, orchardKind: 'golden_egg' };

      // Occasionally inject an extra Bonsai harvest crop or Spike too!
      if (trial % 7 === 0) {
        const extra = [0, 1, 2, 3, 4, 5].find(
          i => i !== trapSlot && i !== frostSlot && i !== eggSlot && board[i].material !== 'steel'
        );
        if (extra !== undefined) {
          board[extra] = { ...board[extra], orchardKind: 'bonsai', orchardStacks: 1 };
        }
      }

      // On every 20th trial, empty draw & discard piles to force Tier 4 Phantom Wild stress!
      const remaining = trial % 20 === 0 ? [] : deck.slice(boardSize);
      const split = Math.floor(remaining.length * 0.7);
      const deckState: LabDeckState = {
        deck: deck.map(c => ({ ...c })),
        drawPile: remaining.slice(0, split),
        discardPile: remaining.slice(split),
        reshufflesThisSet: 0,
        nextCardSeq: 1000,
      };

      const deckSnapshotBefore = JSON.stringify(deckState.deck);
      const res = resolveDeckSafeSolvency(board, deckState, activeTraits, {
        mandatoryTargetSlot: trapSlot,
        rng,
      });

      // Invariant 1: U + P <= 2 & Class M >= 4 on EVERY 6-card board!
      const classes = res.board.map(classifyBoardSlot);
      const countU = classes.filter(c => c === 'U').length;
      const countP = classes.filter(c => c === 'P').length;
      const countM = classes.filter(c => c === 'M').length;
      expect(countU + countP).toBeLessThanOrEqual(2);
      expect(countM).toBeGreaterThanOrEqual(4);

      // Invariant 2: Orchard & Steel caps hold!
      expect(res.board.filter(isOrchardCard).length).toBeLessThanOrEqual(Math.floor(boardSize / 3));
      expect(res.board.filter(c => c.material === 'steel').length).toBeLessThanOrEqual(
        Math.min(boardSize - 4, Math.floor(boardSize / 2))
      );

      // Invariant 3: Witness Set is 100% valid, includes Lethal Trap, and avoids Class U & Class P!
      const [a, b, c] = res.witnessSet;
      expect(res.witnessSet).toContain(trapSlot);
      expect(isValidLabSetWithWilds([res.board[a], res.board[b], res.board[c]], activeTraits)).toBe(true);
      for (const idx of res.witnessSet) {
        expect(classifyBoardSlot(res.board[idx])).toBe('M');
        expect(isProtectedOrchard(res.board[idx])).toBe(false);
      }

      // Invariant 4: ZERO in-place `LabDeckCard` DNA mutation & ZERO phantom/ephemeral leaks!
      expect(JSON.stringify(res.deckState.deck)).toBe(deckSnapshotBefore);
      for (const pileCard of [...res.deckState.drawPile, ...res.deckState.discardPile]) {
        expect((pileCard as LabBoardCard).phantomWildOverlay).toBeUndefined();
        expect((pileCard as LabBoardCard).ephemeral).toBeUndefined();
      }
    }
  });

  it('enumerates all valid wild-aware Sets with `allValidSetsWithWilds`', () => {
    const board: LabBoardCard[] = [
      makeCard('0', { color: 'red', shape: 'oval' }),
      makeCard('1', { color: 'red', shape: 'oval' }),
      makeCard('2', { color: 'purple', shape: 'oval', wildMask: { color: true } }),
      makeCard('3', { color: 'green', shape: 'diamond', material: 'steel' }),
    ];
    const sets = allValidSetsWithWilds(board, ['color', 'shape']);
    expect(sets).toEqual([[0, 1, 2]]);
  });
});

// ─── 4. Mutations, 6 Pop-Off Stamps, 6 Shop Craft Actions & Shrink Rescue ────

describe('Card mutations, 6 Pop-Off Stamps, 6 Shop Craft Actions & Board Shrink Rescue', () => {
  it('applies all 6 Shop Craft Actions with accurate costs, caps, and fragility warnings', () => {
    const rng = createSeededDeckRng(2026);
    let deck = createInitialRunDeck(rng);
    let slots = createInitialBoardSlots(12, DEFAULT_CAIRN_SLOT);

    // 1. remove_5_trait (escalating 15 -> 20 -> 25)
    expect(getShopCraftCost({ kind: 'remove_5_trait', usesSoFar: 0 })).toBe(15);
    expect(getShopCraftCost({ kind: 'remove_5_trait', usesSoFar: 2 })).toBe(25);
    const r1 = applyShopCraftAction(deck, slots, { kind: 'remove_5_trait', trait: 'color', value: 'purple' }, rng);
    expect(r1.applied).toBe(true);
    expect(r1.deck).toHaveLength(76);
    expect(getDeckSummary(r1.deck).byColor.purple).toBe(22);
    deck = r1.deck;

    // 2. add_6_trait (respects 40% clone cap)
    const r2 = applyShopCraftAction(deck, slots, { kind: 'add_6_trait', trait: 'color', value: 'red' }, rng);
    expect(r2.applied).toBe(true);
    expect(r2.affectedCardIds).toHaveLength(6);
    expect(r2.deck).toHaveLength(82);
    expect(getDeckSummary(r2.deck).byColor.red).toBe(33);
    deck = r2.deck;

    // 3. gold_dip (4 cards) & coin multiplier
    const r3 = applyShopCraftAction(deck, slots, { kind: 'gold_dip' }, rng);
    expect(r3.applied).toBe(true);
    expect(r3.affectedCardIds).toHaveLength(4);
    expect(getDeckSummary(r3.deck).goldCount).toBe(4);
    expect(computeGoldCoinMultiplier([makeCard('g1', { material: 'gold' }), makeCard('g2', { material: 'gold' }), makeCard('p')])).toBe(4);
    deck = r3.deck;

    // 4. glass_coat (6 cards) & damage multiplier
    const r4 = applyShopCraftAction(deck, slots, { kind: 'glass_coat' }, rng);
    expect(r4.applied).toBe(true);
    expect(r4.affectedCardIds).toHaveLength(6);
    expect(getDeckSummary(r4.deck).glassCount).toBe(6);
    expect(computeGlassMultiplier([makeCard('x1', { material: 'glass' }), makeCard('x2', { material: 'glass' }), makeCard('x3', { material: 'glass' })])).toBe(8);
    expect(computeSteelBoardMultiplier([makeCard('s1', { material: 'steel' }), makeCard('s2', { material: 'steel' })])).toBeCloseTo(1.69, 5);
    deck = r4.deck;

    // 5. wild_stamp (strictly 1 trait bit per card!)
    const r5 = applyShopCraftAction(deck, slots, { kind: 'wild_stamp', trait: 'shape' }, rng);
    expect(r5.applied).toBe(true);
    expect(r5.affectedCardIds).toHaveLength(2);
    for (const id of r5.affectedCardIds) {
      const card = r5.deck.find(c => c.id === id)!;
      expect(Object.keys(card.wildMask ?? {})).toEqual(['shape']);
    }
    deck = r5.deck;

    // 6. retrigger_pack (+3 stamps for 50¢, escalating +25¢/buy, STRICT max ↻2/card!)
    expect(getRetriggerPackCost(0)).toBe(50);
    expect(getRetriggerPackCost(1)).toBe(75);
    expect(getRetriggerPackCost(2)).toBe(100);

    // Stress retrigger_pack on a tiny 15-card deck: max total stamps = 15 * 2 = 30!
    let miniDeck = createInitialRunDeck(rng).slice(0, DECK_MIN_CARDS);
    for (let buy = 0; buy < 15; buy++) {
      const res = applyShopCraftAction(
        miniDeck,
        slots,
        { kind: 'retrigger_pack', usesSoFar: buy },
        rng
      );
      expect(res.cost).toBe(50 + 25 * buy);
      miniDeck = res.deck;
      for (const c of miniDeck) {
        expect(c.retriggerCount ?? 0).toBeLessThanOrEqual(MAX_RETRIGGER_PER_CARD);
      }
    }
    expect(getDeckSummary(miniDeck).totalRetriggerStamps).toBe(DECK_MIN_CARDS * MAX_RETRIGGER_PER_CARD);

    // One more pack after saturating all cards at ↻2 cleanly refuses
    const saturated = applyShopCraftAction(miniDeck, slots, { kind: 'retrigger_pack', usesSoFar: 15 }, rng);
    expect(saturated.applied).toBe(false);
    expect(saturated.reason).toBe('ALL_CARDS_AT_MAX_RETRIGGER');

    // Set retrigger total obeys MAX_RETRIGGERS_PER_SET = 4 even with three ↻2 cards + 3 Echo Wells!
    slots = applyShopCraftAction(miniDeck, slots, { kind: 'pop_off_stamp', stamp: 'echo_well' }, rng, 0).boardSlots;
    slots = applyShopCraftAction(miniDeck, slots, { kind: 'pop_off_stamp', stamp: 'echo_well' }, rng, 1).boardSlots;
    const totalReplays = computeSetRetriggerCount(
      [
        makeCard('a', { retriggerCount: 2 }),
        makeCard('b', { retriggerCount: 2 }),
        makeCard('c', { retriggerCount: 2 }),
      ],
      [0, 1, 2],
      slots
    );
    expect(totalReplays).toBe(MAX_RETRIGGERS_PER_SET);
  });

  it('enforces DECK_MIN_CARDS on remove_5_trait and warns when Rainbow breaks', () => {
    const rng = createSeededDeckRng(55);
    // Construct a 17-card deck with only 4 purple cards
    const full = createInitialRunDeck(rng);
    const reds = full.filter(c => c.color === 'red').slice(0, 7);
    const greens = full.filter(c => c.color === 'green').slice(0, 6);
    const purples = full.filter(c => c.color === 'purple').slice(0, 4);
    const deck = [...reds, ...greens, ...purples]; // 17 cards
    const slots = createInitialBoardSlots(12);

    const res = applyShopCraftAction(
      deck,
      slots,
      { kind: 'remove_5_trait', trait: 'color', value: 'purple' },
      rng
    );
    // Can only remove 2 (17 -> 15 floor!)
    expect(res.applied).toBe(true);
    expect(res.deck).toHaveLength(DECK_MIN_CARDS);
    expect(res.affectedCardIds).toHaveLength(2);
    expect(res.warnings).toContain('Breaks Rainbow!');

    // Further removal at 15 is cleanly blocked
    const blocked = applyShopCraftAction(
      res.deck,
      slots,
      { kind: 'remove_5_trait', trait: 'color', value: 'red' },
      rng
    );
    expect(blocked.applied).toBe(false);
    expect(blocked.deck).toHaveLength(DECK_MIN_CARDS);
  });

  it('supports all 6 Pop-Off Stamps (5 card stamps + Echo Well board spot stamp)', () => {
    const rng = createSeededDeckRng(404);
    let deck = createInitialRunDeck(rng);
    let slots = createInitialBoardSlots(12, DEFAULT_CAIRN_SLOT);

    const cardStamps: Exclude<PopOffStampId, 'echo_well'>[] = [
      'oil_slick',
      'powder_seal',
      'prism_splitter',
      'mirror_stamp',
      'time_crystal',
    ];
    for (const stamp of cardStamps) {
      expect(POP_OFF_STAMPS[stamp].target).toBe('card');
      const res = applyShopCraftAction(deck, slots, { kind: 'pop_off_stamp', stamp }, rng);
      expect(res.applied).toBe(true);
      expect(res.affectedCardIds).toHaveLength(3);
      for (const id of res.affectedCardIds) {
        const c = res.deck.find(x => x.id === id)!;
        expect(cardHasPopOffStamp(c, stamp)).toBe(true);
      }
      deck = res.deck;
    }

    // 6th Pop-Off Stamp: Echo Well lives on Board Slot!
    expect(POP_OFF_STAMPS.echo_well.target).toBe('slot');
    const echoRes = applyShopCraftAction(
      deck,
      slots,
      { kind: 'pop_off_stamp', stamp: 'echo_well' },
      rng,
      7
    );
    expect(echoRes.applied).toBe(true);
    expect(echoRes.affectedSlots).toEqual([7]);
    expect(echoRes.boardSlots[7].stamp).toBe('echo_well');
    expect(echoRes.cost).toBe(35);
  });

  it('Board Shrink Rescue keeps 0..5 Inner Sanctuary immutable, preserves dormant slotPower/stamps/links, relocates Orchard/Chest/Trap, and flows 50% Spot Power upward', () => {
    const rng = createSeededDeckRng(909);
    const deck = createInitialRunDeck(rng);
    const board: LabBoardCard[] = deck.slice(0, 12).map(c => deckCardToBoardCard(c));

    // Place critical cards on outer slots 6..11 (shrinking away when 12 -> 6!)
    board[6] = { ...board[6], goldenEgg: true, orchardKind: 'golden_egg' };
    board[8] = { ...board[8], chest: 30, orchardKind: 'greedy_chest' };
    board[10] = { ...board[10], isTrapBomb: true };

    const slots = createInitialBoardSlots(12, DEFAULT_CAIRN_SLOT);
    slots[4].power = 45; // Cairn Sanctuary!
    slots[6].power = 12; // Col 0 -> flows +6 upward to slot 3!
    slots[7].power = 20; // Col 1 -> flows +10 upward to slot 4 (Cairn)!
    slots[7].stamp = 'echo_well';
    slots[9].power = 14; // Col 0 -> flows +7 upward to slot 3!
    slots[11].power = 10; // Col 2 -> flows +5 upward to slot 5!

    const links: BoardConnection[] = [
      { id: 'L1', positionA: 0, positionB: 1, createdAt: 1 },
      { id: 'L2', positionA: 4, positionB: 7, createdAt: 2 },
      { id: 'L3', positionA: 8, positionB: 11, createdAt: 3 },
    ];

    // Even attempting to shrink below 6 clamps strictly to INNER_SANCTUARY_SLOTS (6)!
    const res = applyBoardShrinkRescue(board, slots, links, 3, DEFAULT_CAIRN_SLOT);
    expect(res.effectiveSize).toBe(INNER_SANCTUARY_SLOTS);
    expect(res.board).toHaveLength(6);
    expect(res.cairnSlot).toBe(DEFAULT_CAIRN_SLOT);

    // 1. All 3 critical cards (Orchard Egg, Greedy Chest, Bomb Trap) were rescued onto surviving slots 0..5!
    expect(res.relocations).toHaveLength(3);
    expect(res.board.some(c => c.goldenEgg)).toBe(true);
    expect(res.board.some(c => c.orchardKind === 'greedy_chest')).toBe(true);
    expect(res.board.some(c => c.isTrapBomb)).toBe(true);
    // Protected Orchard avoided Cairn slot 4!
    expect(res.board[DEFAULT_CAIRN_SLOT].goldenEgg).toBeUndefined();

    // 2. Outer slots 6..11 went dormant conserving total Spot Power (50% flowed upward, 50% stays dormant) & keeping Echo Well stamp!
    for (let s = 0; s < 6; s++) expect(res.boardSlots[s].dormant).toBe(false);
    for (let s = 6; s < 12; s++) expect(res.boardSlots[s].dormant).toBe(true);
    expect(res.boardSlots[6].power).toBe(6);
    expect(res.boardSlots[7].power).toBe(10);
    expect(res.boardSlots[7].stamp).toBe('echo_well');
    expect(res.boardSlots[9].power).toBe(7);
    expect(res.boardSlots[11].power).toBe(5);

    // 3. 50% Molten Spot Power flowed upward into active column partners!
    expect(res.boardSlots[3].power).toBe(6 + 7); // from slots 6 (+6) and 9 (+7)
    expect(res.boardSlots[4].power).toBe(45 + 10); // Cairn +10 from slot 7
    expect(res.boardSlots[5].power).toBe(5); // from slot 11 (+5)

    // 4. All links preserved (1 active, 2 dormant); growing back wakes slots & links cleanly!
    expect(res.boardLinks).toHaveLength(3);
    expect(res.activeLinks.map(l => l.id)).toEqual(['L1']);
    expect(res.dormantLinks.map(l => l.id)).toEqual(['L2', 'L3']);

    const woken = applyBoardGrowWake(res.boardSlots, res.boardLinks, 12);
    expect(woken.boardSlots[7].dormant).toBe(false);
    expect(woken.boardSlots[7].stamp).toBe('echo_well');
    expect(woken.boardSlots[7].power).toBe(10);
    expect(woken.activeLinks).toHaveLength(3);
    expect(woken.dormantLinks).toHaveLength(0);

    // Roundtrip array conversion helper preserves slotPower & boardSlotStamps cleanly
    const arrays = boardSlotsToArrays(woken.boardSlots);
    const rebuilt = boardSlotsFromArrays(arrays.slotPower, arrays.boardSlotStamps, 12);
    expect(rebuilt[7].stamp).toBe('echo_well');
    expect(rebuilt[7].power).toBe(10);
  });
});
