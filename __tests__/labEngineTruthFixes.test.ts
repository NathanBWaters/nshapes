import {
  applyCoopLabGift,
  applyLabMistake,
  isLabCardMarked,
  buyLabCraftAction,
  buyLabShopOffer,
  canDuplicateShopOffer,
  canPayTabbyBloodShop,
  claimLabTreasureChoice,
  computeLabLiveStats,
  computeShopSynergyCallout,
  countUpgradedDeckCards,
  createLabRunForFighter,
  createLabTreasurePreview,
  evolveLabWeapon,
  finalizeLabBoardState,
  findValidLabSets,
  formatLabStatValue,
  generateLabShop,
  getUnderstudyTargets,
  hasMultiMarkSource,
  hasNonBlastStickyPayoff,
  isOfferPausedByPureOptics,
  isRelicBlockedByPureOptics,
  isRelicFullyPausedByPureOptics,
  LAB_FAST_MATCH_MS,
  LAB_MAX_SHIELDS,
  LAB_UNION_GRANTED_LANES,
  labCraftHasEffect,
  laneCardCount,
  maxEffectiveStartingLinks,
  PARTIAL_PURE_OPTICS_RELIC_IDS,
  prepareRetryLabFloorRun,
  resolveLabMatch,
  SELF_ENABLING_RELIC_IDS,
  startLabFloor,
  summarizeLabBuild,
  superCritMultOf,
  tabbyBloodShopHeartCost,
  targetLabBoardSize,
  tickLabFightEnemy,
  toggleLabShopLock,
  understudyCopiedSlotIndices,
  understudyStatus,
  unevolvedOwnedWeaponIds,
  type LabFightRuntimeState,
} from '@/lab/engine';
import { heroSetWorth } from '@/lab/heroRules';
import { formatAutoBuyNote } from '@/lab/autoBuyNotes';
import { LAB_RELIC_MAP, LAB_WEAPON_MAP, getLabFighterPassive } from '@/lab/catalog';
import { gainsBetween, raisedNow } from '@/lab/growth';
import { parseClientMessage } from '@/coop/protocol';
import { resolveLabCoopVfxSource } from '@/lab/useCoopLab';
import { comboAt, LAB_CHEST_BADGE, sayStep } from '@/lab/combo';
import { dealtBy } from '@/lab/credit';
import { deckCardChanges } from '@/lab/deckChanges';
import {
  applyBoardShrinkRescue,
  applyShopCraftAction,
  cardSuperstarScore,
  createInitialRunDeck,
  deckCardToBoardCard,
  type LabBoardCard,
} from '@/lab/deckEngine';
import { createEnemyRuntimeState, tickEnemyAbilities } from '@/lab/enemyEngine';
import { sanitizeLabRun } from '@/lab/runSave';
import { giverOf, tellChain } from '@/lab/story';
import {
  buildLabClimbDamageStory,
  buildLabCoopDamageBreakdown,
  buildLabFloorDamageStory,
  describeLabDamageSource,
} from '@/lab/damageStory';
import { chooseNextAutoBuyAction, getAutoBuyBuildIdentity, scoreAutoBuyOffer } from '@/lab/autoBuy';
import { HERO } from '@/lab/heroNumbers';
import { ITEM } from '@/lab/itemNumbers';
import {
  activateCrimsonDare,
  advanceBigBrainChallenges,
  applyClockworkSnareRetriggersToDeckState,
  armBombedChestDare,
  armLethalDareTrap,
  completeCrimsonDaresOnFloorClear,
  createCrimsonDareRuntimeState,
  getBigBrainHudPips,
  resolveCrimsonDareOnMatch,
  type LabCrimsonDareRuntimeState,
} from '@/lab/bigBrainEngine';
import { WEAPON_UPGRADES } from '@/lab/weaponUpgrades';
import type { LabCard, LabDeckCard, LabFightState, LabRunState } from '@/lab/types';

type FightWithDare = LabFightState & { dareRuntime?: LabCrimsonDareRuntimeState };
type RunWithDare = LabRunState & { dareRuntime?: LabCrimsonDareRuntimeState };

const mkCard = (
  id: string,
  shape: LabCard['shape'],
  color: LabCard['color'],
  number: LabCard['number'] = 1,
  shading: LabCard['shading'] = 'solid',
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

const makeCleanBoard = (overrides: Record<number, Partial<LabBoardCard>> = {}): LabBoardCard[] => {
  const base: LabBoardCard[] = [
    mkCard('c0', 'oval', 'red', 1),
    mkCard('c1', 'diamond', 'red', 2),
    mkCard('c2', 'squiggle', 'red', 3),
    mkCard('c3', 'oval', 'green', 1),
    mkCard('c4', 'diamond', 'green', 2),
    mkCard('c5', 'squiggle', 'green', 3),
    mkCard('c6', 'oval', 'purple', 1),
    mkCard('c7', 'diamond', 'purple', 2),
    mkCard('c8', 'squiggle', 'purple', 3),
    mkCard('c9', 'oval', 'red', 2),
    mkCard('c10', 'diamond', 'green', 3),
    mkCard('c11', 'squiggle', 'purple', 1),
  ];
  return base.map((c, idx) => (overrides[idx] ? { ...c, ...overrides[idx] } : c));
};

describe('Round 1 Engine Truth & Attribution Regressions', () => {
  it('Crimson Dare live-fight defusal preserves lethalTrap across Wave-0 refill and stamps Clockwork Snare ONCE', () => {
    const baseRun = createLabRunForFighter('Corgi', 701, { difficulty: 'challenging' });
    const activated = activateCrimsonDare(
      { ...baseRun, coins: 100, floor: 3 },
      'clockwork_snare',
      'challenging',
      createCrimsonDareRuntimeState()
    );
    expect(activated.ok).toBe(true);
    const start = startLabFloor({ ...activated.run, dareRuntime: activated.dareRuntime } as RunWithDare);
    const armed = armLethalDareTrap(
      { ...start.fight, matches: 1, activeAttributes: ['shape', 'number'], baseAttributes: ['shape', 'number'] },
      'clockwork_snare',
      'challenging',
      () => 0.1
    );
    const trap = armed.dareRuntime.lethalTrap;
    expect(trap).toBeTruthy();

    // Place the exact trap card in slot 0 and build a valid Match [0, 1, 2] containing it
    const trapCard = armed.fight.board[trap!.slot];
    const board = makeCleanBoard();
    board[0] = { ...trapCard, shape: board[0].shape, color: board[0].color, number: board[0].number, shading: board[0].shading };
    const fightWithTrap: FightWithDare = {
      ...armed.fight,
      board,
      activeAttributes: ['shape', 'number'],
      baseAttributes: ['shape', 'number'],
      foeHp: 99999,
      foeMaxHp: 99999,
      dareRuntime: {
        ...armed.dareRuntime,
        lethalTrap: { ...trap!, slot: 0, cardId: trapCard.id },
      },
    };
    const retriggerBefore = (start.run.deck ?? []).filter(c => c.stamps?.includes('retrigger')).length;
    const res = resolveLabMatch(start.run, fightWithTrap, [board[0], board[1], board[2]]);
    expect(res.valid).toBe(true);
    // Trap MUST actually be defused (not wiped by Wave-0 resync before Dare resolution!)
    expect((res.fight as FightWithDare).dareRuntime?.lethalTrap).toBeNull();
    expect(res.steps.some(s => s.sourceRef === 'card:trap')).toBe(true);
    // Clockwork Snare grants 3 Retrigger stamps ONCE (never double-stamped to 6!)
    const retriggerAfter = (res.run.deck ?? []).filter(c => c.stamps?.includes('retrigger')).length;
    expect(retriggerAfter - retriggerBefore).toBe(3);
  });

  it('preserves deckCard.marked in deckCardToBoardCard and isTrapSpike when dealing onto a board', () => {
    const dc: LabDeckCard = {
      id: 'd-marked',
      shape: 'oval',
      color: 'red',
      number: 1,
      shading: 'solid',
      marked: true,
      isTrapSpike: true,
    };
    const bc = deckCardToBoardCard(dc, 'b-1', { activeTraits: ['shape', 'number'] });
    expect(bc.marked).toBe(true);
    expect(bc.magnet).toBe(true);
    expect(bc.isTrapSpike).toBe(true);

    // Every card in the deck marked isTrapSpike must survive dealing in startLabFloor
    const baseRun = createLabRunForFighter('Corgi', 702);
    const spikedDeck = (baseRun.deck ?? []).map(c => ({ ...c, isTrapSpike: true }));
    const started = startLabFloor({ ...baseRun, deck: spikedDeck });
    expect(started.fight.board.some(c => Boolean(c.isTrapSpike))).toBe(true);
  });

  it('Evolved weapons waive base downsides, and promoted Storm Beam relic emits relic:<id> with bolts surviving its 2 Lasers', () => {
    // Evolved echo-stone waives its base -20% on made Matches downside!
    const baseRun = createLabRunForFighter('Corgi', 703);
    const evolvedEcho: LabRunState = {
      ...baseRun,
      coins: 200,
      weapons: ['echo-stone'],
      evolvedWeapons: ['echo-stone'],
      evolvedBranches: { 'echo-stone': 'A' },
      weaponSlots: [{ uid: 'u1', id: 'echo-stone', evolvedBranch: 'A' }],
    };
    const start = startLabFloor(evolvedEcho);
    const board = makeCleanBoard();
    const res = resolveLabMatch(
      start.run,
      { ...start.fight, board, elapsedMs: 9000, lastMatchAtMs: 0, foeHp: 99999, foeMaxHp: 99999 },
      [board[0], board[1], board[2]]
    );
    // Evolved echo-stone -20% price MUST be waived (full 12 base damage, zero −20% boost)!
    const coreStory = res.steps[0]?.story;
    expect(Boolean(coreStory?.boosts.some(b => b.ref === 'weapon:echo-stone' && b.say.startsWith('−')))).toBe(false);
    expect(res.steps[0].damageDelta).toBeGreaterThanOrEqual(12);

    // Storm Beam (promoted standalone relic on v0.1.535): 3 new bolts MUST survive the 2 Lasers on the board in Phase E!
    const sbBase: LabRunState = {
      ...baseRun,
      coins: 200,
      weapons: ['rally-horn', 'prismatic-ray'],
      relics: ['union-storm-beam'],
    };
    const sbStart = startLabFloor(sbBase);
    const sbBoard = makeCleanBoard({
      0: { shape: 'squiggle', color: 'red', number: 1 },
      1: { shape: 'squiggle', color: 'green', number: 2 },
      2: { shape: 'squiggle', color: 'purple', number: 3 },
      3: { shape: 'oval' },
      4: { shape: 'oval' },
      5: { shape: 'oval' },
      6: { shape: 'diamond' },
      7: { shape: 'diamond' },
      8: { shape: 'diamond' },
      9: { shape: 'oval' },
      10: { shape: 'diamond' },
      11: { shape: 'oval' },
    });
    const sbRes = resolveLabMatch(
      sbStart.run,
      { ...sbStart.fight, board: sbBoard, activeAttributes: ['shape', 'color', 'number'], baseAttributes: ['shape', 'color', 'number'], foeHp: 99999, foeMaxHp: 99999 },
      [sbBoard[0], sbBoard[1], sbBoard[2]]
    );
    expect(sbRes.steps.some(s => s.sourceRef === 'relic:union-storm-beam')).toBe(true);
    expect(sbRes.fight.board.filter(c => c.shape === 'squiggle').length).toBeGreaterThanOrEqual(3);
  });

  it('Confetti Nova permanent deck Holos persist even on a floor-winning KO Match', () => {
    const baseRun = createLabRunForFighter('Corgi', 704);
    const run: LabRunState = { ...baseRun, weapons: [], relics: ['confetti-nova'] };
    const start = startLabFloor(run);
    const board = makeCleanBoard({
      0: { stickyCharges: 1, health: 1, stamps: ['sticky'] },
    });
    const holosBefore = (start.run.deck ?? []).filter(c => c.holo).length;
    const res = resolveLabMatch(
      start.run,
      { ...start.fight, board, foeHp: 5, foeMaxHp: 5 },
      [board[0], board[1], board[2]]
    );
    expect(res.foeDefeated).toBe(true);
    const holosAfter = (res.run.deck ?? []).filter(c => c.holo).length;
    expect(holosAfter).toBeGreaterThan(holosBefore);
  });

  it('Static Coin pays standalone Bolt damage without Rally Horn', () => {
    const baseRun = createLabRunForFighter('Orange Tabby', 705);
    const run: LabRunState = { ...baseRun, weapons: [], relics: ['static-mint'] };
    const start = startLabFloor(run);
    const board = makeCleanBoard({
      0: { shape: 'squiggle', color: 'red', number: 1 },
      1: { shape: 'squiggle', color: 'green', number: 2 },
      2: { shape: 'squiggle', color: 'purple', number: 3 },
    });
    const res = resolveLabMatch(
      start.run,
      { ...start.fight, board, activeAttributes: ['shape', 'number'], baseAttributes: ['shape', 'number'], foeHp: 99999, foeMaxHp: 99999 },
      [board[0], board[1], board[2]]
    );
    const staticStep = res.steps.find(s => s.sourceRef === 'relic:static-mint');
    expect(staticStep).toBeTruthy();
    expect(staticStep!.damageDelta).toBeGreaterThan(0);
  });

  it('enforces locked contract numbers: Tile Anvil (+50), March Hare (3/3), Paint Roller anchor, 8s/12s trait-scaled fast Match, unified bolt refill pool, Greedy Chest single coins', () => {
    expect(ITEM.tileAnvil.damage).toBe(50);
    expect(HERO.hareOnBeat).toBe(3);
    expect(HERO.hareSalvoReplays).toBe(3);
    expect(LAB_FAST_MATCH_MS).toBe(HERO.foxFastMs);
    expect(HERO.foxFastMs).toBe(8000);
    expect(HERO.foxFast4tMs).toBe(12000);

    // Match #1 counts as fast, and a Match >8s after Match #1 (on 2–3 traits) resets War Drum streak to 0!
    const foxRun = createLabRunForFighter('Sly Fox', 706);
    const foxStart = startLabFloor(foxRun);
    const foxBoard = makeCleanBoard();
    const slowRes = resolveLabMatch(
      foxStart.run,
      { ...foxStart.fight, matches: 1, board: foxBoard, streak: 4, elapsedMs: LAB_FAST_MATCH_MS + 1000, lastMatchAtMs: 0, foeHp: 99999, foeMaxHp: 99999 },
      [foxBoard[0], foxBoard[1], foxBoard[2]]
    );
    expect(slowRes.fight.streak).toBe(0);

    // Chill Capybara + Rally Horn + Overvolt Coil share ONE Phase-E Math.max bolt refill pool (3 total, NOT 2+2+3=7)!
    const ovalDeck = createInitialRunDeck(() => 0.41).map(c => ({ ...c, shape: 'oval' as const }));
    const capyRun: LabRunState = {
      ...createLabRunForFighter('Chill Capybara', 7062),
      weapons: ['rally-horn', 'overvolt-coil'],
      weaponSlots: undefined,
      relics: [],
      deck: ovalDeck,
    };
    const capyStart = startLabFloor(capyRun, { foeMaxHpOverride: 1e8 });
    const capyBoard = [...capyStart.fight.board].map((c, idx) =>
      idx < 3
        ? { ...c, shape: 'squiggle' as const, color: (['red', 'green', 'purple'] as const)[idx] }
        : { ...c, shape: 'oval' as const }
    );
    const capyRes = resolveLabMatch(
      capyStart.run,
      { ...capyStart.fight, board: capyBoard, activeAttributes: ['shape', 'color'], baseAttributes: ['shape', 'color'] },
      [capyBoard[0], capyBoard[1], capyBoard[2]]
    );
    // Max(2, 2, 2) = 2 bolts refilled at Lv 1 (plus 0 other bolts on board), NEVER 6+!
    expect(capyRes.fight.board.filter(c => c.shape === 'squiggle').length).toBeLessThanOrEqual(3);
    expect([0, 1, 2].filter(i => capyRes.fight.board[i].shape === 'squiggle').length).toBeGreaterThanOrEqual(2);

    // Paint Roller paints touching cards using the LAST tapped card (anchor = liveCards[2]), NOT liveCards[0]!
    const paintRun: LabRunState = { ...createLabRunForFighter('Corgi', 707), weapons: ['paint-roller'], relics: [] };
    const paintStart = startLabFloor(paintRun);
    const paintBoard = makeCleanBoard({
      0: { shape: 'oval', color: 'red', number: 1 },
      1: { shape: 'oval', color: 'green', number: 2 },
      2: { shape: 'oval', color: 'purple', number: 3 },
    });
    const paintRes = resolveLabMatch(
      paintStart.run,
      { ...paintStart.fight, board: paintBoard, activeAttributes: ['shape', 'color', 'number'], baseAttributes: ['shape', 'color', 'number'], foeHp: 99999, foeMaxHp: 99999 },
      [paintBoard[0], paintBoard[1], paintBoard[2]]
    );
    const paintStep = paintRes.steps.find(s => s.sourceRef === 'weapon:paint-roller');
    expect(paintStep).toBeTruthy();
    expect(paintStep!.causeText).toContain('Purple');

    // Greedy Chest does NOT double-pay coins via goldFromCards! (Base match pays 2¢, Chest pays 6¢ = 8¢ total, NEVER 14¢!)
    const chestRun: LabRunState = { ...createLabRunForFighter('Corgi', 708), weapons: ['greedy-chest'], relics: [], coins: 0 };
    const chestStart = startLabFloor(chestRun);
    const chestBoard = makeCleanBoard({
      0: { orchardKind: 'greedy_chest', orchardStacks: 0, chest: 68, bonusMoney: 6 },
    });
    const chestRes = resolveLabMatch(
      chestStart.run,
      { ...chestStart.fight, board: chestBoard, foeHp: 99999, foeMaxHp: 99999 },
      [chestBoard[0], chestBoard[1], chestBoard[2]]
    );
    expect(chestRes.steps[0].coinsDelta).toBe(2);
    expect(chestRes.steps.find(s => s.sourceRef === 'weapon:greedy-chest')?.coinsDelta).toBe(6);
    expect(chestRes.totalCoins).toBe(8);
  });

  it('enforces Blood Shop heart guards on buyLabCraftAction and single heart charge on Duplicator Mirror', () => {
    // buyLabCraftAction blocks at 1 current heart even if maxHearts > floor, and deducts BOTH hearts & maxHearts when wounded
    const tabby = createLabRunForFighter('Orange Tabby', 709);
    const oneHeartCurrent: LabRunState = { ...tabby, maxHearts: 10, hearts: 1, coins: 0 };
    const blocked = buyLabCraftAction(oneHeartCurrent, { kind: 'glass_coat' }, undefined, { payWithHeart: true });
    expect(blocked.applied).toBe(false);

    const wounded: LabRunState = { ...tabby, maxHearts: 10, hearts: 6, coins: 0 };
    const boughtCraft = buyLabCraftAction(wounded, { kind: 'glass_coat' }, undefined, { payWithHeart: true });
    expect(boughtCraft.applied).toBe(true);
    expect(boughtCraft.run.maxHearts).toBe(9);
    expect(boughtCraft.run.hearts).toBe(5);

    // Duplicator Mirror duplicates a heart-priced stackable relic (glass-lance: -1 max♥) while charging its heart cost ONCE!
    const mirrorRun = generateLabShop(
      { ...createLabRunForFighter('Corgi', 710), floor: 3, coins: 200, maxHearts: 8, hearts: 8, attrs: { ...createLabRunForFighter('Corgi', 710).attrs, nextRelicDuplicate: 1 } },
      0
    ).run;
    const withOffer: LabRunState = {
      ...mirrorRun,
      shop: {
        ...mirrorRun.shop!,
        offers: [{ id: 'gl-0', kind: 'relic', itemId: 'glass-lance', rarity: 2, price: 30, sold: false }],
      },
    };
    const duped = buyLabShopOffer(withOffer, 0);
    expect(duped.relics.filter(r => r === 'glass-lance').length).toBe(2);
    expect(duped.maxHearts).toBe(7); // Paid -1 max♥ ONCE, not -2!
    expect(duped.hearts).toBe(7);
    expect(duped.attrs.nextRelicDuplicate).toBe(0);
  });
});

describe('Round 2 Engine, Shop-Gating & Attribution Regressions', () => {
  it('fires magnet:A along each matched Mark row (not col) and fires 2 rows for 2 Marks', () => {
    const base = createLabRunForFighter('Corgi', 801);
    const run: LabRunState = {
      ...base,
      weapons: ['magnet'],
      evolvedWeapons: ['magnet'],
      evolvedBranches: { magnet: 'A' },
      weaponSlots: [{ uid: 'w-mag', id: 'magnet', evolvedBranch: 'A' }],
      relics: [],
    };
    const started = startLabFloor(run);
    // Match slots 0 (row 0), 4 (row 1), and 8 (row 2); mark slots 0 and 4 so 2 distinct rows fire!
    const board = makeCleanBoard({
      0: { shape: 'oval', color: 'red', number: 1, magnet: true, marked: true },
      4: { shape: 'diamond', color: 'red', number: 2, magnet: true, marked: true },
      8: { shape: 'squiggle', color: 'red', number: 3 },
    });
    const res = resolveLabMatch(
      started.run,
      { ...started.fight, board, foeHp: 99999, foeMaxHp: 99999 },
      [board[0], board[4], board[8]]
    );
    const laserSteps = res.steps.filter(s => s.kind === 'laser' && s.sourceRef === 'weapon:magnet');
    expect(laserSteps.length).toBe(2);
    // Row 0 = [0,1,2], Row 1 = [3,4,5]
    expect(laserSteps[0].affectedSlots.slice().sort((a, b) => a - b)).toEqual([0, 1, 2]);
    expect(laserSteps[1].affectedSlots.slice().sort((a, b) => a - b)).toEqual([3, 4, 5]);
  });

  it('union-storm-magnet zaps every Bolt on the board including matchedSlots Bolts', () => {
    const base = createLabRunForFighter('Corgi', 802);
    const run: LabRunState = {
      ...base,
      weapons: ['magnet'],
      relics: ['union-storm-magnet'],
    };
    const started = startLabFloor(run);
    // Match 3 Bolts (slots 2, 5, 8) with slot 2 Marked, plus 1 extra Bolt at slot 11 -> 4 Bolts total!
    const board = makeCleanBoard({
      2: { shape: 'squiggle', color: 'red', number: 1, marked: true, magnet: true },
      5: { shape: 'squiggle', color: 'green', number: 2 },
      8: { shape: 'squiggle', color: 'purple', number: 3 },
      11: { shape: 'squiggle', color: 'purple', number: 1 },
    });
    const res = resolveLabMatch(
      started.run,
      { ...started.fight, activeAttributes: ['shape', 'color', 'number'], baseAttributes: ['shape', 'color', 'number'], board, foeHp: 99999, foeMaxHp: 99999 },
      [board[2], board[5], board[8]]
    );
    const smStep = res.steps.find(s => s.sourceRef === 'relic:union-storm-magnet');
    expect(smStep).toBeTruthy();
    expect(smStep!.affectedSlots.slice().sort((a, b) => a - b)).toEqual([2, 5, 8, 11]);
    expect(smStep!.causeText).toContain('4 bolt cards');

    // Damage Story keeps promoted relic distinct with Storm Magnet name, icon and description!
    const story = buildLabFloorDamageStory(res.run, res.fight.matchHistory, 1);
    const relicSource = story.sources.find(s => s.id === 'lab_relic:union-storm-magnet');
    expect(relicSource).toBeTruthy();
    expect(relicSource!.name).toBe('Storm Magnet');
    expect(relicSource!.weaponId).toBeUndefined();
    const desc = describeLabDamageSource('lab_relic:union-storm-magnet', res.run);
    expect(desc?.title).toBe('Storm Magnet');
    expect(desc?.description).toMatch(/Bolt/i);
  });

  it('does not double-stamp Crossbow Sight Marks in Phase E (1 for base, 2 for Evo A)', () => {
    const base = createLabRunForFighter('Corgi', 804);
    const runBase: LabRunState = { ...base, weapons: ['crossbow-sight'], relics: [] };
    const startBase = startLabFloor(runBase);
    const boardBase = makeCleanBoard({ 0: { marked: true } });
    const resBase = resolveLabMatch(
      startBase.run,
      { ...startBase.fight, board: boardBase, foeHp: 99999, foeMaxHp: 99999 },
      [boardBase[0], boardBase[1], boardBase[2]]
    );
    expect(resBase.fight.board.filter(c => Boolean(c.marked || c.magnet)).length).toBe(1);

    const runEvoA: LabRunState = {
      ...base,
      weapons: ['crossbow-sight'],
      evolvedWeapons: ['crossbow-sight'],
      evolvedBranches: { 'crossbow-sight': 'A' },
      weaponSlots: [{ uid: 'w-xb', id: 'crossbow-sight', evolvedBranch: 'A' }],
      relics: [],
    };
    const startA = startLabFloor(runEvoA);
    // Start with 3 Marks (slots 0, 3, 6), match slot 0 -> 2 remain + 2 new stamped = 4 Marks (never 5!)
    const boardA = makeCleanBoard({ 0: { marked: true }, 3: { marked: true }, 6: { marked: true } });
    const resA = resolveLabMatch(
      startA.run,
      { ...startA.fight, board: boardA, foeHp: 99999, foeMaxHp: 99999 },
      [boardA[0], boardA[1], boardA[2]]
    );
    expect(resA.fight.board.filter(c => Boolean(c.marked || c.magnet)).length).toBe(4);
  });

  it('decouples Greedy Chest chestCoins from Golden Ticket bonusMoney across growth and board shrink', () => {
    const run: LabRunState = { ...createLabRunForFighter('Corgi', 805), weapons: ['greedy-chest'], relics: [], coins: 0 };
    const started = startLabFloor(run);
    // Slot 0 has BOTH Golden Ticket (+20¢ bonusMoney) AND Greedy Chest (chestCoins: 6)
    const board = makeCleanBoard({
      0: { orchardKind: 'greedy_chest', orchardStacks: 0, chest: 68, chestCoins: 6, bonusMoney: 20 },
    });
    // Board shrink eviction/strip preserves deck bonusMoney on a victim Orchard card!
    const shrinkBoard = makeCleanBoard({
      0: { orchardKind: 'greedy_chest', orchardStacks: 0, chest: 68, chestCoins: 6, bonusMoney: 20 },
      1: { orchardKind: 'greedy_chest', orchardStacks: 0, chest: 68, chestCoins: 6, bonusMoney: 20 },
      2: { orchardKind: 'greedy_chest', orchardStacks: 0, chest: 68, chestCoins: 6, bonusMoney: 20 },
      3: { orchardKind: 'greedy_chest', orchardStacks: 0, chest: 68, chestCoins: 6, bonusMoney: 20 },
      4: { orchardKind: 'greedy_chest', orchardStacks: 0, chest: 68, chestCoins: 6, bonusMoney: 20 },
      5: { orchardKind: 'greedy_chest', orchardStacks: 0, chest: 68, chestCoins: 6, bonusMoney: 20 },
      6: { orchardKind: 'greedy_chest', orchardStacks: 0, chest: 68, chestCoins: 6, bonusMoney: 20 },
    });
    const shrunk = applyBoardShrinkRescue(
      shrinkBoard,
      shrinkBoard.map((_, slotIndex) => ({ slotIndex, power: 0, stamp: 'none' as const })),
      [],
      6,
      4
    );
    expect(shrunk.board.every(c => c.bonusMoney === 20)).toBe(true);

    // Matching the Chest pays base (2¢) + Golden Ticket (20¢) + Chest hoard (6¢) = 28¢!
    const res = resolveLabMatch(
      started.run,
      { ...started.fight, board, foeHp: 99999, foeMaxHp: 99999 },
      [board[0], board[1], board[2]]
    );
    expect(res.steps[0].coinsDelta).toBe(22);
    expect(res.steps.find(s => s.sourceRef === 'weapon:greedy-chest')?.coinsDelta).toBe(6);
    expect(res.totalCoins).toBe(28);
  });

  it('keeps Golden Goose Gold hatch free of unlisted bonusMoney and skips Steel/Glass cards', () => {
    const base = createLabRunForFighter('Corgi', 806);
    const run: LabRunState = {
      ...base,
      weapons: ['golden-goose'],
      evolvedWeapons: ['golden-goose'],
      evolvedBranches: { 'golden-goose': 'A' },
      weaponSlots: [{ uid: 'w-gg', id: 'golden-goose', evolvedBranch: 'A' }],
      relics: [],
    };
    const started = startLabFloor(run);
    const board = makeCleanBoard({
      3: { material: 'steel' },
      4: { material: 'glass' },
      5: { material: 'glass' },
      6: { material: 'steel' },
      7: { material: 'glass' },
      8: { material: 'steel' },
      9: { orchardKind: 'golden_egg', goldenEgg: true, orchardStacks: 0 },
      10: { material: 'steel' },
      // Only slot 11 is an eligible paper card!
    });
    const res = resolveLabMatch(
      started.run,
      { ...started.fight, board, foeHp: 99999, foeMaxHp: 99999 },
      [board[0], board[1], board[2]]
    );
    const hatched = res.fight.board[11] as LabBoardCard;
    expect(hatched.material).toBe('gold');
    expect(hatched.holo).toBe(true);
    expect(hatched.bonusMoney ?? 0).toBe(0);
    // Steel and Glass cards stayed untouched
    expect(res.fight.board[3].material).toBe('steel');
    expect(res.fight.board[4].material).toBe('glass');
  });

  it('emits Mirror Splitter Evo B Laser before Holo and picks a Holo outside its Laser row', () => {
    const base = createLabRunForFighter('Corgi', 807);
    const run: LabRunState = {
      ...base,
      weapons: ['mirror-splitter'],
      evolvedWeapons: ['mirror-splitter'],
      evolvedBranches: { 'mirror-splitter': 'B' },
      weaponSlots: [{ uid: 'w-ms', id: 'mirror-splitter', evolvedBranch: 'B' }],
      relics: [],
    };
    const started = startLabFloor(run);
    const board = makeCleanBoard({ 0: { isMirrorSplitter: true } });
    const res = resolveLabMatch(
      started.run,
      { ...started.fight, board, foeHp: 99999, foeMaxHp: 99999 },
      [board[0], board[1], board[2]]
    );
    const laserIdx = res.steps.findIndex(s => s.kind === 'laser' && s.sourceRef === 'weapon:mirror-splitter');
    const holoIdx = res.steps.findIndex(s => s.kind === 'holo' && s.sourceRef === 'weapon:mirror-splitter');
    expect(laserIdx).toBeGreaterThan(-1);
    expect(holoIdx).toBeGreaterThan(laserIdx);
    const holoSlot = res.steps[holoIdx].affectedSlots[0];
    expect(holoSlot).toBeGreaterThanOrEqual(3); // Strictly outside row 0 [0,1,2]!
    expect(res.fight.board[holoSlot].holo).toBe(true);
  });

  it('protects upgraded cards from craft-remove-5 & craft-steel-2 and fixes craft-repaint-8 on mono-color decks', () => {
    const rng = () => 0.25;
    const deck = createInitialRunDeck(rng).slice(0, 26);
    // Mark first 20 cards as upgraded superstars; only last 6 are plain
    for (let i = 0; i < 20; i++) {
      deck[i] = { ...deck[i], holo: true, color: 'red' };
    }
    for (let i = 20; i < 26; i++) {
      deck[i] = { ...deck[i], color: 'red' };
    }
    expect(cardSuperstarScore(deck[0])).toBeGreaterThan(0);
    expect(cardSuperstarScore(deck[20])).toBe(0);

    const removed = applyShopCraftAction(deck, [], { kind: 'remove_5_trait', count: 5 }, rng);
    expect(removed.applied).toBe(true);
    // All 20 Holo cards survived!
    expect(removed.deck.filter(c => c.holo).length).toBe(20);

    const steeled = applyShopCraftAction(deck, [], { kind: 'steel_forge', count: 2 }, rng);
    expect(steeled.applied).toBe(true);
    // Zero Holo cards turned into Steel!
    expect(steeled.deck.some(c => c.holo && c.material === 'steel')).toBe(false);

    // Mono-red deck repaint_8_trait picks a non-red target instead of failing!
    const repainted = applyShopCraftAction(deck, [], { kind: 'repaint_8_trait', trait: 'color', count: 8 }, rng);
    expect(repainted.applied).toBe(true);
    expect(repainted.deck.filter(c => c.color !== 'red').length).toBeGreaterThan(0);
  });

  it('preserves mirror stamp when matching 2 craft-mirror-3 cards and pins craft-prism-3 Laser origin', () => {
    const base = createLabRunForFighter('Corgi', 808);
    const deckCardA: LabDeckCard = { id: 'dm-a', shape: 'oval', color: 'red', number: 1, shading: 'solid', material: 'paper', stamps: ['mirror'] };
    const deckCardB: LabDeckCard = { id: 'dm-b', shape: 'diamond', color: 'red', number: 2, shading: 'solid', material: 'paper', stamps: ['mirror'] };
    const deck = [deckCardA, deckCardB, ...createInitialRunDeck(() => 0.3).slice(0, 30)];
    const run: LabRunState = { ...base, weapons: ['twin-seed'], relics: [], deck };
    const started = startLabFloor(run);
    const board = makeCleanBoard({
      0: { ...deckCardToBoardCard(deckCardA, 'c0') },
      1: { ...deckCardToBoardCard(deckCardB, 'c1') },
      2: { shape: 'squiggle', color: 'red', number: 3 },
    });
    const res = resolveLabMatch(
      started.run,
      { ...started.fight, board, foeHp: 99999, foeMaxHp: 99999 },
      [board[0], board[1], board[2]]
    );
    // Neither permanent deck card should lose its `'mirror'` stamp when both are matched together!
    expect(res.run.deck?.find(c => c.id === 'dm-a')?.stamps).toContain('mirror');
    expect(res.run.deck?.find(c => c.id === 'dm-b')?.stamps).toContain('mirror');

    // Prism Stamp on slot 6 fires row 2 [6,7,8] even when a Mirror Splitter sits at slot 0!
    const prismRun: LabRunState = { ...base, weapons: ['mirror-splitter'], relics: [] };
    const prismStart = startLabFloor(prismRun);
    const prismBoard = makeCleanBoard({
      0: { isMirrorSplitter: true },
      6: { shape: 'oval', color: 'purple', number: 1, stamps: ['prism'] },
      7: { shape: 'diamond', color: 'purple', number: 2 },
      8: { shape: 'squiggle', color: 'purple', number: 3 },
    });
    const prismRes = resolveLabMatch(
      prismStart.run,
      { ...prismStart.fight, board: prismBoard, foeHp: 99999, foeMaxHp: 99999 },
      [prismBoard[6], prismBoard[7], prismBoard[8]]
    );
    const prismLaser = prismRes.steps.find(s => s.kind === 'laser' && s.sourceRef === 'card:prism');
    expect(prismLaser).toBeTruthy();
    expect(prismLaser!.affectedSlots.slice().sort((a, b) => a - b)).toEqual([6, 7, 8]);
  });

  it('folds bounce/echo mults into computeLabLiveStats, waives evolved tradeoffs in summarizeLabBuild, and attributes Ember Tiger fires to fighter', () => {
    const base = createLabRunForFighter('Ember Tiger', 809);
    const run: LabRunState = {
      ...base,
      weapons: ['echo-stone'],
      evolvedWeapons: ['echo-stone'],
      evolvedBranches: { 'echo-stone': 'A' },
      weaponSlots: [{ uid: 'w-es', id: 'echo-stone', evolvedBranch: 'A' }],
      relics: ['kinetic-coil', 'ricochet-prism', 'high-tide'],
      attrs: { ...base.attrs, bonusRicochetDmgPct: 40, luck: 20 },
    };
    const stats = computeLabLiveStats(run, null);
    // kinetic-coil (+40% -> ×1.4) × ricochet-prism (×2) = ×2.8!
    expect(stats.bounceDamageMult).toBeCloseTo(2.8, 3);
    // high-tide (+20% per Echo card: echo-stone + high-tide = 2 cards -> ×1.4) × kinetic-coil Echo price (×0.5) = ×0.7!
    expect(stats.echoDamageMult).toBeCloseTo(0.7, 3);
    const highTideOnlyStats = computeLabLiveStats({ ...run, relics: ['high-tide'] }, null);
    expect(highTideOnlyStats.echoDamageMult).toBeCloseTo(1.4, 3);

    const summary = summarizeLabBuild(run, null);
    expect(summary.modifiers.find(m => m.id === 'gold-spawn')?.label).toBe('Coin card chance');
    // Evolved echo-stone has its -20% LAB_PRICES tradeoff waived!
    expect(summary.modifiers.some(m => m.id === 'to-w-echo-stone')).toBe(false);

    // Ember Tiger 3-Orange Fire attributes to `'fighter:Ember Tiger'`, NOT `'weapon:flint-spark'`!
    const tigerRun: LabRunState = { ...createLabRunForFighter('Ember Tiger', 810), weapons: ['flint-spark'], relics: [] };
    const tigerStart = startLabFloor(tigerRun);
    // Match 3 Orange (red) cards with NO Flint Spark proc needed — Tiger's free Fire fires first!
    const tigerBoard = makeCleanBoard(); // slots 0, 1, 2 are all red!
    const tigerRes = resolveLabMatch(
      tigerStart.run,
      { ...tigerStart.fight, board: tigerBoard, foeHp: 99999, foeMaxHp: 99999 },
      [tigerBoard[0], tigerBoard[1], tigerBoard[2]]
    );
    const tigerFires = tigerRes.steps.filter(s => s.kind === 'fire' && s.sourceRef === 'fighter:Ember Tiger');
    expect(tigerFires.length).toBeGreaterThanOrEqual(HERO.tigerFires);
  });

  it('fixes union-twin-joker unhalved Wild +52, bombed_chest fallback, mapBonusCoins, Blood Shop helpers & Platypus autoBuy', () => {
    // 1. union-twin-joker (promoted standalone relic): Wild card does NOT halve Twin Joker's +52 bonus!
    const base = createLabRunForFighter('Corgi', 811);
    const jokerRun: LabRunState = {
      ...base,
      weapons: ['twin-seed'],
      relics: ['union-twin-joker'],
    };
    const jokerStart = startLabFloor(jokerRun);
    const jokerBoard = makeCleanBoard({ 0: { isWild: true } });
    const jokerRes = resolveLabMatch(
      jokerStart.run,
      { ...jokerStart.fight, board: jokerBoard, foeHp: 99999, foeMaxHp: 99999 },
      [jokerBoard[0], jokerBoard[1], jokerBoard[2]]
    );
    const jokerStep = jokerRes.steps.find(s => s.sourceRef === 'relic:union-twin-joker');
    expect(jokerStep?.damageDelta).toBe(52);

    // 2. bombed_chest when pendingTreasure is already occupied pays +25¢ fallback & does NOT burn 1 heart!
    const dareBase = createLabRunForFighter('Corgi', 812);
    const existingChest = createLabTreasurePreview({ ...dareBase, relics: ['treasure-map'] }, 2, 4);
    expect((existingChest as typeof existingChest & { mapBonusCoins?: number }).mapBonusCoins).toBe(20);
    const dareRun: RunWithDare = {
      ...dareBase,
      difficulty: 'challenging',
      floor: 2,
      coins: 50,
      pendingTreasure: existingChest,
    };
    const activated = activateCrimsonDare(dareRun, 'bombed_chest', 'challenging', createCrimsonDareRuntimeState());
    expect(activated.ok).toBe(true);
    const dareStart = startLabFloor({ ...activated.run, dareRuntime: activated.dareRuntime } as RunWithDare);
    const bombedSlot = (dareStart.fight as FightWithDare).dareRuntime?.bombedChest?.slot ?? 0;
    const dareBoard = makeCleanBoard({ [bombedSlot]: { isBombedChest: true } });
    const dareFight: FightWithDare = {
      ...dareStart.fight,
      board: dareBoard,
      foeHp: 99999,
      foeMaxHp: 99999,
      dareRuntime: {
        ...((dareStart.fight as FightWithDare).dareRuntime ?? createCrimsonDareRuntimeState()),
        bombedChest: { slot: bombedSlot, cardId: dareBoard[bombedSlot].id, armedAtMs: 0, fuseMs: 12000 },
      },
    };
    const partnerSlots = bombedSlot === 0 ? [0, 1, 2] : [bombedSlot, (bombedSlot + 1) % 3, (bombedSlot + 2) % 3];
    // Ensure a valid set containing bombedSlot
    dareBoard[partnerSlots[0]] = { ...dareBoard[partnerSlots[0]], shape: 'oval', color: 'red', number: 1 };
    dareBoard[partnerSlots[1]] = { ...dareBoard[partnerSlots[1]], shape: 'diamond', color: 'red', number: 2 };
    dareBoard[partnerSlots[2]] = { ...dareBoard[partnerSlots[2]], shape: 'squiggle', color: 'red', number: 3 };
    const heartsBefore = dareStart.run.hearts;
    const dareRes = resolveLabMatch(
      { ...dareStart.run, pendingTreasure: existingChest },
      dareFight,
      partnerSlots.map(i => dareBoard[i])
    );
    expect(dareRes.run.hearts).toBe(heartsBefore);
    expect(dareRes.steps.some(s => s.sourceName === 'Chest Bonus!' && s.coinsDelta === 25)).toBe(true);

    // 3. Blood Shop & Duplicator helpers match engine rules!
    const tabby = createLabRunForFighter('Orange Tabby', 813);
    const glassOffer = { id: 'o1', kind: 'relic' as const, itemId: 'glass-lance', rarity: 2 as const, price: 30, sold: false };
    expect(tabbyBloodShopHeartCost(glassOffer)).toBe(2); // 1 Blood Shop + 1 Glass Lance!
    expect(canPayTabbyBloodShop({ ...tabby, maxHearts: 5, hearts: 5 }, glassOffer)).toBe(false); // 5 - 2 = 3 < 4
    expect(canPayTabbyBloodShop({ ...tabby, maxHearts: 6, hearts: 6 }, glassOffer)).toBe(true);  // 6 - 2 = 4 >= 4
    expect(canDuplicateShopOffer({ ...tabby, attrs: { ...tabby.attrs, nextRelicDuplicate: 1 } }, glassOffer)).toBe(true);
    expect(
      canDuplicateShopOffer(
        { ...tabby, attrs: { ...tabby.attrs, nextRelicDuplicate: 1 } },
        { kind: 'relic', itemId: 'eternal-flame', sold: false }
      )
    ).toBe(false); // maxStacks: 1

    // 4. autoBuy accepts Platypus's Super Ball (`ricochet` primary lane)!
    const platBase: LabRunState = { ...createLabRunForFighter('Crafty Platypus', 814), phase: 'shop', floor: 2, coins: 120 };
    const platShop = generateLabShop(platBase, 0).run;
    const withSuperBall: LabRunState = {
      ...platShop,
      shop: {
        ...platShop.shop!,
        offers: [{ id: 'sb-0', kind: 'relic', itemId: 'super-ball', rarity: 2, price: 30, sold: false, fitsHero: true }],
      },
    };
    const nextAction = chooseNextAutoBuyAction(withSuperBall, { stage: 2, paidRollsUsed: 0, stepsTaken: 0 });
    expect(nextAction?.type).toBe('buy');
    if (nextAction?.type === 'buy') {
      expect(nextAction.offerIndex).toBe(0);
    }
  });
});

describe('Round 3 Engine, Shop-Gating, Attribution & Union Regressions', () => {
  it('P0 understudy/*: original-first per-target attribution on base, :A (2 neighbors), :B (1:2 ratio), and 1-step weapons', () => {
    const base = createLabRunForFighter('Corgi', 910);

    // 1. Base Understudy + Blast Powder on 3 circles -> 2 Blasts: Step 0 = Blast Powder, Step 1 = Understudy (never steals Step 0!)
    const uBaseRun: LabRunState = {
      ...base,
      weapons: ['blast-powder', 'understudy'],
      weaponSlots: [{ uid: 'w0', id: 'blast-powder' }, { uid: 'w1', id: 'understudy' }],
      relics: [],
    };
    const uBaseStart = startLabFloor(uBaseRun);
    const circlesBoard = makeCleanBoard({
      0: { shape: 'oval', color: 'red', number: 1 },
      1: { shape: 'oval', color: 'red', number: 2 },
      2: { shape: 'oval', color: 'red', number: 3 },
    });
    const uBaseRes = resolveLabMatch(
      uBaseStart.run,
      { ...uBaseStart.fight, activeAttributes: ['shape', 'color', 'number'], baseAttributes: ['shape', 'color', 'number'], board: circlesBoard, foeHp: 99999, foeMaxHp: 99999 },
      [circlesBoard[0], circlesBoard[1], circlesBoard[2]]
    );
    const uBaseBlasts = uBaseRes.steps.filter(s => s.kind === 'blast');
    expect(uBaseBlasts.slice(0, 2).map(s => s.sourceRef)).toEqual(['weapon:blast-powder', 'weapon:understudy']);

    // 2. Evo A Twin Stage [blast-powder, understudy:A, flint-spark] on 3 orange circles -> original-first guaranteed Blasts & Fires!
    const uARun: LabRunState = {
      ...base,
      weapons: ['blast-powder', 'understudy', 'flint-spark'],
      evolvedWeapons: ['understudy'],
      evolvedBranches: { understudy: 'A' },
      weaponSlots: [
        { uid: 'w0', id: 'blast-powder' },
        { uid: 'w1', id: 'understudy', evolvedBranch: 'A' },
        { uid: 'w2', id: 'flint-spark' },
      ],
      relics: [],
    };
    const uAStart = startLabFloor(uARun);
    const uARes = resolveLabMatch(
      uAStart.run,
      { ...uAStart.fight, activeAttributes: ['shape', 'color', 'number'], baseAttributes: ['shape', 'color', 'number'], board: circlesBoard, foeHp: 99999, foeMaxHp: 99999 },
      [circlesBoard[0], circlesBoard[1], circlesBoard[2]]
    );
    expect(uARes.steps.filter(s => s.kind === 'blast').slice(0, 2).map(s => s.sourceRef)).toEqual(['weapon:blast-powder', 'weapon:understudy']);
    expect(uARes.steps.filter(s => s.kind === 'fire').slice(0, 2).map(s => s.sourceRef)).toEqual(['weapon:flint-spark', 'weapon:understudy']);

    // 3. Evo B Lead Actor [blast-powder, understudy:B] on 3 circles -> first 3 guaranteed Blasts: 1 Blast Powder + 2 Lead Actor!
    const uBRun: LabRunState = {
      ...base,
      weapons: ['blast-powder', 'understudy'],
      evolvedWeapons: ['understudy'],
      evolvedBranches: { understudy: 'B' },
      weaponSlots: [
        { uid: 'w0', id: 'blast-powder' },
        { uid: 'w1', id: 'understudy', evolvedBranch: 'B' },
      ],
      relics: [],
    };
    const uBStart = startLabFloor(uBRun);
    const uBRes = resolveLabMatch(
      uBStart.run,
      { ...uBStart.fight, activeAttributes: ['shape', 'color', 'number'], baseAttributes: ['shape', 'color', 'number'], board: circlesBoard, foeHp: 99999, foeMaxHp: 99999 },
      [circlesBoard[0], circlesBoard[1], circlesBoard[2]]
    );
    expect(uBRes.steps.filter(s => s.kind === 'blast').slice(0, 3).map(s => s.sourceRef)).toEqual([
      'weapon:blast-powder',
      'weapon:understudy',
      'weapon:understudy',
    ]);

    // 4. Single-step weapon [snowball, understudy]: Match 1 stays on Snowball, Match 2 rotates to Understudy!
    const uSingleRun: LabRunState = {
      ...base,
      weapons: ['snowball', 'understudy'],
      weaponSlots: [{ uid: 'w0', id: 'snowball' }, { uid: 'w1', id: 'understudy' }],
      relics: [],
    };
    const uSingleStart = startLabFloor(uSingleRun);
    const m1Board = makeCleanBoard();
    const m1 = resolveLabMatch(
      uSingleStart.run,
      { ...uSingleStart.fight, board: m1Board, foeHp: 99999, foeMaxHp: 99999 },
      [m1Board[0], m1Board[1], m1Board[2]]
    );
    expect(m1.steps.find(s => s.kind === 'streak')?.sourceRef).toBe('weapon:snowball');
    const m2Board = makeCleanBoard();
    const m2 = resolveLabMatch(
      m1.run,
      { ...m1.fight, board: m2Board, foeHp: 99999, foeMaxHp: 99999 },
      [m2Board[0], m2Board[1], m2Board[2]]
    );
    expect(m2.steps.find(s => s.kind === 'streak')?.sourceRef).toBe('weapon:understudy');
  });

  it('P0 flawless-crystal is self-enabling across engine & Auto Buy, and P1 master-anvil tracks unevolvedOwnedWeaponIds', () => {
    expect(SELF_ENABLING_RELIC_IDS.has('flawless-crystal')).toBe(true);
    const penguin = createLabRunForFighter('Emperor Penguin', 911);
    const fcScore = scoreAutoBuyOffer(
      { ...penguin, floor: 3, coins: 100 },
      { id: 'fc-0', kind: 'relic', itemId: 'flawless-crystal', rarity: 2, price: 24, sold: false }
    );
    expect(fcScore.score).toBeGreaterThan(0);

    // Master's Anvil sees unevolved weapons on belt when another weapon is already evolved
    const partialEvoRun: LabRunState = {
      ...penguin,
      floor: 4,
      coins: 120,
      weapons: ['rally-horn', 'prismatic-ray'],
      evolvedWeapons: ['rally-horn'],
      evolvedBranches: { 'rally-horn': 'A' },
      weaponSlots: [
        { uid: 'w-rh', id: 'rally-horn', evolvedBranch: 'A' },
        { uid: 'w-pr', id: 'prismatic-ray' },
      ],
    };
    expect(unevolvedOwnedWeaponIds(partialEvoRun)).toEqual(['prismatic-ray']);
    const anvilAlive = scoreAutoBuyOffer(
      partialEvoRun,
      { id: 'ma-0', kind: 'relic', itemId: 'master-anvil', rarity: 4, price: 60, sold: false }
    );
    expect(anvilAlive.score).toBeGreaterThan(0);
    const bothEvolved: LabRunState = {
      ...partialEvoRun,
      evolvedWeapons: ['rally-horn', 'prismatic-ray'],
      evolvedBranches: { 'rally-horn': 'A', 'prismatic-ray': 'B' },
      weaponSlots: [
        { uid: 'w-rh', id: 'rally-horn', evolvedBranch: 'A' },
        { uid: 'w-pr', id: 'prismatic-ray', evolvedBranch: 'B' },
      ],
    };
    expect(unevolvedOwnedWeaponIds(bothEvolved)).toEqual([]);
    const anvilDead = scoreAutoBuyOffer(
      bothEvolved,
      { id: 'ma-1', kind: 'relic', itemId: 'master-anvil', rarity: 4, price: 60, sold: false }
    );
    expect(anvilDead.score).toBe(-Infinity);
  });

  it('P1 conditional "+1 on X" stacks guaranteed proc on top of passive % roll & folds :B lane mults into computeLabLiveStats', () => {
    const base = createLabRunForFighter('Corgi', 912);
    const circleOrangeBoard = makeCleanBoard({
      0: { shape: 'oval', color: 'red', number: 1 },
      1: { shape: 'oval', color: 'red', number: 2 },
      2: { shape: 'oval', color: 'red', number: 3 },
    });
    const rainbowBoard = makeCleanBoard({
      0: { shape: 'oval', color: 'red', number: 1 },
      1: { shape: 'diamond', color: 'green', number: 2 },
      2: { shape: 'squiggle', color: 'purple', number: 3 },
    });

    // 1× Blast Powder on 3 circles fires guaranteed +1 Blast (and can roll an extra passive Blast at Lv 1–5)
    const bpStart = startLabFloor({ ...base, weapons: ['blast-powder'], relics: [] });
    const bpRes = resolveLabMatch(
      bpStart.run,
      { ...bpStart.fight, activeAttributes: ['shape', 'color', 'number'], baseAttributes: ['shape', 'color', 'number'], board: circleOrangeBoard, foeHp: 99999, foeMaxHp: 99999 },
      [circleOrangeBoard[0], circleOrangeBoard[1], circleOrangeBoard[2]]
    );
    expect(bpRes.steps.filter(s => s.kind === 'blast').length).toBeGreaterThanOrEqual(1);

    // 1× Flint Spark:A on 3 orange fires guaranteed +1 Fire (plus passive Fire % roll)
    const fsStart = startLabFloor({
      ...base,
      weapons: ['flint-spark'],
      evolvedWeapons: ['flint-spark'],
      evolvedBranches: { 'flint-spark': 'A' },
      weaponSlots: [{ uid: 'w-fs', id: 'flint-spark', evolvedBranch: 'A' }],
      relics: [],
    });
    const fsRes = resolveLabMatch(
      fsStart.run,
      { ...fsStart.fight, activeAttributes: ['shape', 'color', 'number'], baseAttributes: ['shape', 'color', 'number'], board: circleOrangeBoard, foeHp: 99999, foeMaxHp: 99999 },
      [circleOrangeBoard[0], circleOrangeBoard[1], circleOrangeBoard[2]]
    );
    expect(fsRes.steps.filter(s => s.kind === 'fire').length).toBeGreaterThanOrEqual(1);

    // 1× Prismatic Ray on Rainbow fires guaranteed +1 Laser (plus passive Laser % roll)
    const prStart = startLabFloor({ ...base, weapons: ['prismatic-ray'], relics: [] });
    const prRes = resolveLabMatch(
      prStart.run,
      { ...prStart.fight, activeAttributes: ['shape', 'color', 'number'], baseAttributes: ['shape', 'color', 'number'], board: rainbowBoard, foeHp: 99999, foeMaxHp: 99999 },
      [rainbowBoard[0], rainbowBoard[1], rainbowBoard[2]]
    );
    expect(prRes.steps.filter(s => s.kind === 'laser').length).toBeGreaterThanOrEqual(1);

    // Evolved :B global lane multipliers live in computeLabLiveStats & *Parts
    const evoBRun: LabRunState = {
      ...base,
      weapons: ['flint-spark', 'prismatic-ray', 'chaos-shard', 'echo-stone'],
      evolvedWeapons: ['flint-spark', 'prismatic-ray', 'chaos-shard', 'echo-stone'],
      evolvedBranches: { 'flint-spark': 'B', 'prismatic-ray': 'B', 'chaos-shard': 'B', 'echo-stone': 'B' },
      weaponSlots: [
        { uid: 'f', id: 'flint-spark', evolvedBranch: 'B' },
        { uid: 'p', id: 'prismatic-ray', evolvedBranch: 'B' },
        { uid: 'c', id: 'chaos-shard', evolvedBranch: 'B' },
        { uid: 'e', id: 'echo-stone', evolvedBranch: 'B' },
      ],
      relics: [],
    };
    const stats = computeLabLiveStats(evoBRun, null);
    expect(stats.fireDamageMult).toBeCloseTo(3, 3);
    expect(stats.fireParts.some(p => p.ref === 'weapon:flint-spark' && p.mult === 3)).toBe(true);
    expect(stats.laserDamageMult).toBeCloseTo(2, 3);
    expect(stats.laserParts.some(p => p.ref === 'weapon:prismatic-ray' && p.mult === 2)).toBe(true);
    expect(stats.bounceDamageMult).toBeCloseTo(2, 3);
    expect(stats.bounceParts.some(p => p.ref === 'weapon:chaos-shard' && p.mult === 2)).toBe(true);
    const echoLv1Mult = WEAPON_UPGRADES['echo-stone'].evoBEchoMult[0];
    expect(stats.echoDamageMult).toBeCloseTo(echoLv1Mult, 3);
    expect(stats.echoParts.some(p => p.ref === 'weapon:echo-stone' && p.mult === echoLv1Mult)).toBe(true);
  });

  it('P1 remaps falling-tiles Links on gravity compaction, preserves Golden Egg on forced Echoes, un-halves Wild Card +15, and fixes summarizeLabBuild/coupon-clip/clarity-lens', () => {
    const base = createLabRunForFighter('Corgi', 913);

    // 1. Falling Tiles remaps Links when bottom row clears (slots 0 & 1 fall by 1 row -> slots 3 & 4!)
    const ftStart = startLabFloor({ ...base, weapons: ['falling-tiles'], relics: [] });
    const ftBoard = makeCleanBoard({
      9: { shape: 'oval', color: 'red', number: 1 },
      10: { shape: 'diamond', color: 'red', number: 2 },
      11: { shape: 'squiggle', color: 'red', number: 3 },
    });
    const ftRes = resolveLabMatch(
      ftStart.run,
      {
        ...ftStart.fight,
        board: ftBoard,
        connections: [{ id: 'e-top', positionA: 0, positionB: 1, createdAt: 0 }],
        foeHp: 99999,
        foeMaxHp: 99999,
      },
      [ftBoard[9], ftBoard[10], ftBoard[11]]
    );
    expect(ftRes.fight.connections).toHaveLength(1);
    expect([ftRes.fight.connections[0].positionA, ftRes.fight.connections[0].positionB]).toEqual([3, 4]);

    // 2. Forced Echo preserves base Golden Egg AND preserves :B Motherlode stored stacks!
    const gooseBaseStart = startLabFloor({ ...base, weapons: ['golden-goose'], relics: [] });
    const eggBoard = makeCleanBoard({ 0: { orchardKind: 'golden_egg', goldenEgg: true, orchardStacks: 2 } });
    const gooseBaseEcho = resolveLabMatch(
      gooseBaseStart.run,
      { ...gooseBaseStart.fight, board: eggBoard, goldenEggSlot: 0, goldenEggCardId: eggBoard[0].id, foeHp: 99999, foeMaxHp: 99999 },
      [eggBoard[0], eggBoard[1], eggBoard[2]],
      { isEcho: true }
    );
    expect(gooseBaseEcho.fight.board.some(c => c.orchardKind === 'golden_egg')).toBe(true);

    const gooseBStart = startLabFloor({
      ...base,
      weapons: ['golden-goose'],
      evolvedWeapons: ['golden-goose'],
      evolvedBranches: { 'golden-goose': 'B' },
      weaponSlots: [{ uid: 'g', id: 'golden-goose', evolvedBranch: 'B' }],
      relics: [],
    });
    const eggBoardB = makeCleanBoard({ 0: { orchardKind: 'golden_egg', goldenEgg: true, orchardStacks: 5 } });
    const gooseBEcho = resolveLabMatch(
      gooseBStart.run,
      { ...gooseBStart.fight, board: eggBoardB, goldenEggSlot: 0, goldenEggCardId: eggBoardB[0].id, foeHp: 99999, foeMaxHp: 99999 },
      [eggBoardB[0], eggBoardB[1], eggBoardB[2]],
      { isEcho: true }
    );
    const replantedB = gooseBEcho.fight.board.find(c => c.orchardKind === 'golden_egg');
    expect(replantedB?.orchardStacks).toBe(5);

    // 3. Wild Card +15 flat bonus deals full +15 on base 2T Match (NOT halved to +8!)
    const wcStart = startLabFloor({ ...base, weapons: ['wild-card'], relics: [] });
    const wcBoard = makeCleanBoard({ 0: { isWild: true } });
    const wcRes = resolveLabMatch(
      wcStart.run,
      { ...wcStart.fight, activeAttributes: ['shape', 'number'], baseAttributes: ['shape', 'number'], board: wcBoard, foeHp: 99999, foeMaxHp: 99999 },
      [wcBoard[0], wcBoard[1], wcBoard[2]]
    );
    expect(wcRes.steps.find(s => s.sourceRef === 'weapon:wild-card')?.damageDelta).toBe(15);

    // 4. summarizeLabBuild omits waived base tradeoffs on evolved weapons & expired prism-veil
    const sumRun: LabRunState = {
      ...base,
      weapons: ['golden-goose', 'wild-card', 'understudy'],
      evolvedWeapons: ['golden-goose', 'wild-card', 'understudy'],
      evolvedBranches: { 'golden-goose': 'B', 'wild-card': 'A', understudy: 'A' },
      weaponSlots: [
        { uid: 'w0', id: 'golden-goose', evolvedBranch: 'B' },
        { uid: 'w1', id: 'wild-card', evolvedBranch: 'A' },
        { uid: 'w2', id: 'understudy', evolvedBranch: 'A' },
      ],
      relics: ['prism-veil'],
      prismVeilNextFloor: -1,
    };
    const sum = summarizeLabBuild(sumRun, null);
    expect(sum.modifiers.some(m => m.id === 'to-w-golden-goose')).toBe(false);
    expect(sum.modifiers.some(m => m.id === 'to-w-wild-card')).toBe(false);
    expect(sum.modifiers.some(m => m.id === 'to-w-understudy')).toBe(false);
    expect(sum.modifiers.some(m => m.id === 'to-r-prism-veil')).toBe(false);

    // 5. Coupon Clip discounts mid-Shop locked offers!
    const shopBase = generateLabShop({ ...base, floor: 3, coins: 200 }, 0).run;
    const withLocked: LabRunState = {
      ...shopBase,
      shop: {
        ...shopBase.shop!,
        offers: [
          { id: 'cc', kind: 'relic', itemId: 'coupon-clip', rarity: 1, price: 20, sold: false },
          { id: 'lk', kind: 'relic', itemId: 'hot-spot', rarity: 2, price: 30, preLockPrice: 30, locked: true, sold: false },
        ],
      },
    };
    const afterCoupon = buyLabShopOffer(withLocked, 0);
    expect(afterCoupon.shop!.offers[1].price).toBe(27);
    expect(afterCoupon.shop!.offers[1].preLockPrice).toBe(27);

    // 6. Clarity Lens maps trait keys to friendly names ('Count', 'Shape', 'Color', 'Shading' — never 'number'!)
    const clStart = startLabFloor({ ...base, floor: 4, weapons: [], relics: ['clarity-lens'] });
    const clBoard = makeCleanBoard();
    const clRes = resolveLabMatch(
      clStart.run,
      {
        ...clStart.fight,
        matches: 2,
        activeAttributes: ['shape', 'color', 'number'],
        baseAttributes: ['shape', 'color', 'number'],
        board: clBoard,
        foeHp: 99999,
        foeMaxHp: 99999,
      },
      [clBoard[0], clBoard[1], clBoard[2]]
    );
    const clStep = clRes.steps.find(s => s.sourceRef === 'relic:clarity-lens');
    expect(clStep).toBeTruthy();
    expect(clStep!.causeText).not.toMatch(/\b(number|shading|shape|color)\b/);
    expect(clStep!.causeText).toMatch(/\b(Count|Shading|Shape|Color)\b/);
  });

  it('P1 arc-conductor 2-stack, harvest-scythe Chrysalis credit, March Hare 0-weapon, Corgi tell, deckChanges, bigBrain paused & hourglass cleanup', () => {
    const base = createLabRunForFighter('Corgi', 914);

    // 1. Arc Conductor 2-stack: pluralizes "2 free Bounces" & puts 4+ bolts on board via Phase E
    const arcStart = startLabFloor({ ...base, weapons: [], relics: ['arc-conductor', 'arc-conductor'] });
    const boltBoard = makeCleanBoard({
      0: { shape: 'squiggle', color: 'red', number: 1 },
      1: { shape: 'squiggle', color: 'green', number: 2 },
      2: { shape: 'squiggle', color: 'purple', number: 3 },
      3: { shape: 'oval' },
      4: { shape: 'oval' },
      5: { shape: 'oval' },
      6: { shape: 'diamond' },
      7: { shape: 'diamond' },
      8: { shape: 'diamond' },
      9: { shape: 'oval' },
      10: { shape: 'diamond' },
      11: { shape: 'oval' },
    });
    const arcRes = resolveLabMatch(
      arcStart.run,
      { ...arcStart.fight, activeAttributes: ['shape', 'color', 'number'], baseAttributes: ['shape', 'color', 'number'], board: boltBoard, foeHp: 99999, foeMaxHp: 99999 },
      [boltBoard[0], boltBoard[1], boltBoard[2]]
    );
    const arcStep = arcRes.steps.find(s => s.sourceRef === 'relic:arc-conductor');
    expect(arcStep?.causeText).toContain('2 free Bounces');
    expect(arcRes.fight.board.filter(c => c.shape === 'squiggle').length).toBeGreaterThanOrEqual(4);

    // 2. Harvest Scythe gets separate credit on Prism Chrysalis ×15
    const scStart = startLabFloor({ ...base, weapons: [], relics: ['prism-chrysalis', 'harvest-scythe'] });
    const chrysBoard = makeCleanBoard({ 0: { orchardKind: 'chrysalis', orchardStacks: 3 } });
    const scRes = resolveLabMatch(
      scStart.run,
      { ...scStart.fight, board: chrysBoard, foeHp: 99999, foeMaxHp: 99999 },
      [chrysBoard[0], chrysBoard[1], chrysBoard[2]]
    );
    const coreBoosts = scRes.steps[0].story?.boosts ?? [];
    expect(coreBoosts.some(b => b.ref === 'relic:prism-chrysalis' && b.say === '×3')).toBe(true);
    expect(coreBoosts.some(b => b.ref === 'relic:harvest-scythe' && b.say === `×${ITEM.harvestScythe.times}`)).toBe(true);

    // 3. March Hare 0-weapon Beat 3 fires ZERO phantom Echoes
    const hareStart = startLabFloor({ ...createLabRunForFighter('March Hare', 915), weapons: [], relics: [] });
    const hareBoard = makeCleanBoard();
    const hareRes = resolveLabMatch(
      hareStart.run,
      { ...hareStart.fight, matches: 2, board: hareBoard, foeHp: 99999, foeMaxHp: 99999 },
      [hareBoard[0], hareBoard[1], hareBoard[2]]
    );
    expect(hareRes.fight.echoesThisFight).toBe(0);
    expect(hareRes.steps.some(s => s.kind === 'echo')).toBe(false);

    // 4. Corgi Golden Fetch burst emits story breakdown (+150 -> ×4 = +600)
    const corgiStart = startLabFloor({ ...base, weapons: [], relics: [] });
    const ballBoard = makeCleanBoard({ 0: { isGoldenBall: true } });
    const corgiRes = resolveLabMatch(
      corgiStart.run,
      { ...corgiStart.fight, activeAttributes: ['shape', 'number'], baseAttributes: ['shape', 'number'], board: ballBoard, goldenBallSlot: 0, goldenBallCardId: ballBoard[0].id, foeHp: 99999, foeMaxHp: 99999 },
      [ballBoard[0], ballBoard[1], ballBoard[2]]
    );
    const fetchStep = corgiRes.steps.find(s => s.sourceRef === 'fighter:Corgi');
    expect(fetchStep?.damageDelta).toBe(HERO.corgiFetchBurst * HERO.corgiBallMult);
    expect(fetchStep?.story?.from).toBe(HERO.corgiFetchBurst);
    expect(fetchStep?.story?.boosts.some(b => b.ref === 'fighter:Corgi' && b.say === `×${HERO.corgiBallMult}`)).toBe(true);

    // 5. deckChanges honest Replay copy & Bombed Chest icon/copy
    const replayChanges = deckCardChanges({
      id: 'd-rep', shape: 'oval', color: 'red', number: 1, shading: 'solid', retriggerCount: 2, isBombedChest: true,
    });
    const rep = replayChanges.find(c => c.id === 'replay');
    expect(rep?.says).not.toMatch(/weapons and all/i);
    const timed = replayChanges.find(c => c.id === 'timed_chest');
    expect(timed?.icon).toBe('lorc/locked-chest');
    expect(timed?.says).not.toContain('15 seconds');

    // 6. getBigBrainHudPips paused status & clean breather copy
    const bbPips = getBigBrainHudPips(
      { relics: ['color-waltz', 'shape-carousel', 'ascending-ladder'], challengeProgress: {} },
      { mistakes: 0, hintsUsed: 0, challengeProgress: {}, activeAttributes: ['shape', 'number'], simplifiedTrait: null }
    );
    expect(bbPips.find(p => p.id === 'color_waltz')?.status).toBe('paused');
    expect(bbPips.find(p => p.id === 'ascending_ladder')?.status).toBe('paused');
    expect(bbPips.find(p => p.id === 'shape_carousel')?.status).toBe('active');
    expect(bbPips.find(p => p.id === 'shape_carousel')?.breatherLabel).toBe('3 different shapes safe');

    // 7. Glass Vow Shop Shields preview is 0 while queued, and War Drum streak climbs past 12!
    const gvAct = activateCrimsonDare({ ...base, coins: 100, weapons: ['aegis-ward'] }, 'glass_vow', 'standard', createCrimsonDareRuntimeState());
    expect(computeLabLiveStats({ ...gvAct.run, dareRuntime: gvAct.dareRuntime } as RunWithDare, null).shields).toBe(0);

    const wdStart = startLabFloor({ ...base, weapons: ['war-drum'], relics: [] });
    const wdBoard = makeCleanBoard();
    const wdRes = resolveLabMatch(
      wdStart.run,
      { ...wdStart.fight, streak: 12, elapsedMs: 2000, lastMatchAtMs: 0, board: wdBoard, foeHp: 99999, foeMaxHp: 99999 },
      [wdBoard[0], wdBoard[1], wdBoard[2]]
    );
    expect(wdRes.fight.streak).toBe(13);

    // 8. Bonsai Sapling:A caps at 2 stacks & Miracle Fertilizer doesn't falsely trigger on already-maxed crops!
    const bonStart = startLabFloor({
      ...base,
      weapons: ['bonsai-sapling'],
      evolvedWeapons: ['bonsai-sapling'],
      evolvedBranches: { 'bonsai-sapling': 'A' },
      weaponSlots: [{ uid: 'b', id: 'bonsai-sapling', evolvedBranch: 'A' }],
      relics: ['miracle-fertilizer'],
    });
    const bonBoard = makeCleanBoard({ 5: { orchardKind: 'bonsai', orchardStacks: 2 } });
    const bonRes = resolveLabMatch(
      bonStart.run,
      { ...bonStart.fight, board: bonBoard, foeHp: 99999, foeMaxHp: 99999 },
      [bonBoard[0], bonBoard[1], bonBoard[2]]
    );
    expect(bonRes.fight.board[5].orchardStacks).toBe(2);
    expect(bonRes.steps.some(s => s.sourceRef === 'relic:miracle-fertilizer')).toBe(false);
  });
});

describe('Round 4 Engine, AutoBuy, Co-Op, Save & Notes Regressions', () => {
  it('P0-1: Phase D Echo avoids armed Dare/Hazard traps (isBombedChest/isTrapBomb/isCursedChest/isTrapSpike)', () => {
    const base = createLabRunForFighter('Axolotl', 4001, { difficulty: 'challenging' });
    const started = startLabFloor({
      ...base,
      weapons: ['echo-stone'],
      relics: ['mirror-echo'],
      attrs: { ...base.attrs, bonusEchoPct: 200 },
    });
    // Mark every non-opening card on the board with a hazard flag so NO safe Echo Match exists after Wave-0 clears slots 0,1,2
    const board = makeCleanBoard({
      3: { isBombedChest: true },
      4: { isTrapBomb: true },
      5: { isCursedChest: true },
      6: { isTrapSpike: true },
      7: { isBombedChest: true },
      8: { isTrapBomb: true },
      9: { isCursedChest: true },
      10: { isTrapSpike: true },
      11: { isBombedChest: true },
    });
    const res = resolveLabMatch(
      started.run,
      { ...started.fight, board, foeHp: 99999, foeMaxHp: 99999 },
      [board[0], board[1], board[2]]
    );
    // Every armed trap card that wasn't in the manual match stayed intact — Echo never ate any trap!
    for (const trapId of [board[3].id, board[4].id, board[5].id, board[6].id]) {
      expect(res.fight.board.some(c => c.id === trapId)).toBe(true);
    }
  });

  it('P0-2: sanitizeLabRun preserves pendingTreasure.mapBonusCoins across save/reload', () => {
    const base = createLabRunForFighter('Corgi', 4002);
    const runWithTreasure: LabRunState = {
      ...base,
      relics: ['treasure-map'],
      phase: 'shop',
      pendingTreasure: {
        id: 'chest-2-4',
        floor: 2,
        slotIndex: 4,
        peakRarity: 3,
        choices: [{ id: 'c1', kind: 'relic', itemId: 'hot-spot', rarity: 2 }],
        skipCoins: 18,
        mapBonusCoins: 20,
      },
    };
    const reloaded = sanitizeLabRun({ v: 1, savedAt: Date.now(), run: runWithTreasure, fight: null });
    expect(reloaded?.run.pendingTreasure?.mapBonusCoins).toBe(20);
  });

  it('P1 pure-optics-rig blocks pure Blast/Fire relics, weapons, and crafts in Shop and Auto-Buy while keeping dual-output relics', () => {
    const base = createLabRunForFighter('Emperor Penguin', 4003);
    const run: LabRunState = {
      ...base,
      coins: 200,
      weapons: ['prismatic-ray'],
      relics: ['pure-optics-rig'],
      floor: 4,
      phase: 'shop',
    };
    for (const blockedRelic of ['copper-coil', 'inferno-core', 'shrapnel-loom', 'smelters-echo', 'pinball-bombs', 'eternal-flame', 'cramped-dynamite', 'gilded-ember', 'unique-snowball', 'smelt-hammer']) {
      const score = scoreAutoBuyOffer(run, { id: `o-${blockedRelic}`, kind: 'relic', itemId: blockedRelic, rarity: 2, price: 15, sold: false });
      expect(Number.isFinite(score.score)).toBe(false);
    }
    for (const blockedWep of ['blast-powder', 'flint-spark', 'oil-canister', 'proximity-mine']) {
      const score = scoreAutoBuyOffer(run, { id: `o-${blockedWep}`, kind: 'weapon', itemId: blockedWep, rarity: 2, price: 15, sold: false });
      expect(Number.isFinite(score.score)).toBe(false);
    }
    for (const blockedCraft of ['craft-oil-3', 'craft-powder-3']) {
      const score = scoreAutoBuyOffer(run, { id: `o-${blockedCraft}`, kind: 'craft', itemId: blockedCraft, rarity: 2, price: 15, sold: false });
      expect(Number.isFinite(score.score)).toBe(false);
    }
    // Dual-output relics remain live
    const chroma = scoreAutoBuyOffer(run, { id: 'o-cs', kind: 'relic', itemId: 'chroma-supernova', rarity: 4, price: 40, sold: false });
    expect(Number.isFinite(chroma.score)).toBe(true);
    // Shop rolls never offer pure Blast/Fire relics/crafts under pure-optics-rig
    for (let s = 1; s <= 15; s++) {
      const shop = generateLabShop({ ...run, seed: 4100 + s, rngState: 4100 + s });
      for (const o of shop.shop?.offers ?? []) {
        if (o.kind === 'relic') expect(['inferno-core', 'eternal-flame', 'cramped-dynamite', 'shrapnel-loom', 'smelters-echo', 'gilded-ember']).not.toContain(o.itemId);
        if (o.kind === 'craft') expect(['craft-oil-3', 'craft-powder-3']).not.toContain(o.itemId);
      }
    }
  });

  it('P1 neat-freak remaps slot-indexed Links (fight.connections) across board sort', () => {
    const base = createLabRunForFighter('Orange Tabby', 4004);
    const started = startLabFloor({ ...base, weapons: ['neat-freak', 'link-stone'], relics: [] });
    const board = makeCleanBoard({
      3: { color: 'purple', shape: 'squiggle', number: 3 },
      4: { color: 'red', shape: 'oval', number: 2 },
      5: { color: 'green', shape: 'diamond', number: 1 },
      6: { color: 'purple', shape: 'oval', number: 1 },
    });
    const idA = board[3].id;
    const idB = board[6].id;
    const res = resolveLabMatch(
      started.run,
      {
        ...started.fight,
        board,
        connections: [{ id: 'L1', positionA: 3, positionB: 6, createdAt: 0 }],
        foeHp: 99999,
        foeMaxHp: 99999,
      },
      [board[0], board[1], board[2]]
    );
    const idxA = res.fight.board.findIndex(c => c.id === idA);
    const idxB = res.fight.board.findIndex(c => c.id === idB);
    expect(idxA).toBeGreaterThanOrEqual(0);
    expect(idxB).toBeGreaterThanOrEqual(0);
    expect(res.fight.connections.some(e => (e.positionA === Math.min(idxA, idxB) && e.positionB === Math.max(idxA, idxB)))).toBe(true);
  });

  it('P1 golden-goose Phase C hatch survives bowling-ball AoE & always deals damage when eligiblePool is empty', () => {
    const base = createLabRunForFighter('Corgi', 4005);
    const run: LabRunState = {
      ...base,
      weapons: ['golden-goose'],
      relics: [],
    };
    const started = startLabFloor(run);
    // Tiny 6-card board where ALL remaining slots are Steel/Orchard (empty eligiblePool!)
    const tightBoard: LabCard[] = [
      mkCard('b0', 'oval', 'red', 1),
      mkCard('b1', 'oval', 'red', 1),
      mkCard('b2', 'oval', 'red', 1),
      mkCard('b3', 'diamond', 'green', 2, 'solid', { material: 'steel' }),
      mkCard('b4', 'squiggle', 'purple', 3, 'solid', { material: 'steel' }),
      mkCard('b5', 'diamond', 'purple', 1, 'solid', { orchardKind: 'golden_egg', goldenEgg: true, orchardStacks: 0 }),
    ];
    // Fill deck with Steel so Wave-0 refilled slots are also Steel
    const steelDeck = (started.run.deck ?? []).map(d => ({ ...d, material: 'steel' as const }));
    const res = resolveLabMatch(
      { ...started.run, deck: steelDeck },
      { ...started.fight, board: tightBoard, deckState: { deck: steelDeck, drawPile: steelDeck.map(d => d.id), discardPile: [] }, foeHp: 99999, foeMaxHp: 99999 } as LabFightState,
      [tightBoard[0], tightBoard[1], tightBoard[2]]
    );
    const gooseStep = res.steps.find(s => s.sourceRef === 'weapon:golden-goose');
    expect(gooseStep).toBeTruthy();
    expect(gooseStep!.damageDelta).toBeGreaterThanOrEqual(68);
    expect(gooseStep!.causeText).not.toContain('0 ');
  });

  it('P1 twin-seed requires cardsMatchActive, clears twinOf on paint, and union-twin-kaleidoscope links live board partners', () => {
    const base = createLabRunForFighter('Corgi', 4006);
    const started = startLabFloor({ ...base, weapons: ['twin-seed'], relics: [] });
    // Stale twinOf pointing to a visually DIFFERENT card must NOT pop!
    const board = makeCleanBoard({
      0: { color: 'red', shape: 'oval', number: 1 },
      1: { color: 'red', shape: 'oval', number: 1 },
      2: { color: 'red', shape: 'oval', number: 1 },
      5: { color: 'purple', shape: 'diamond', number: 3, twinOf: 'c0' },
    });
    // Stale twinOf pointing to a visually DIFFERENT card must NOT pop slot 5!
    const staleId = board[5].id;
    const res = resolveLabMatch(
      started.run,
      { ...started.fight, board, foeHp: 99999, foeMaxHp: 99999 },
      [board[0], board[1], board[2]]
    );
    expect(res.fight.board.some(c => c.id === staleId)).toBe(true);

    // union-twin-kaleidoscope (promoted standalone relic): without twin-seed emits 0 inert twinOf badges; with twin-seed links live board partners!
    const tkStandaloneRun: LabRunState = {
      ...base,
      weapons: ['clone-mirror'],
      evolvedWeapons: ['clone-mirror'],
      evolvedBranches: { 'clone-mirror': 'A' },
      weaponSlots: [{ uid: 'w-cm', id: 'clone-mirror', evolvedBranch: 'A' }],
      relics: ['union-twin-kaleidoscope'],
    };
    const tkStandaloneStart = startLabFloor(tkStandaloneRun);
    const tkStandaloneBoard = makeCleanBoard();
    const tkStandaloneRes = resolveLabMatch(
      tkStandaloneStart.run,
      { ...tkStandaloneStart.fight, board: tkStandaloneBoard, foeHp: 99999, foeMaxHp: 99999 },
      [tkStandaloneBoard[0], tkStandaloneBoard[1], tkStandaloneBoard[2]]
    );
    expect(tkStandaloneRes.fight.board.filter(c => Boolean(c.twinOf))).toHaveLength(0);

    const tkRun: LabRunState = {
      ...base,
      weapons: ['clone-mirror', 'twin-seed'],
      evolvedWeapons: ['clone-mirror'],
      evolvedBranches: { 'clone-mirror': 'A' },
      weaponSlots: [
        { uid: 'w-cm', id: 'clone-mirror', evolvedBranch: 'A' },
        { uid: 'w-ts', id: 'twin-seed', level: 1 },
      ],
      relics: ['union-twin-kaleidoscope'],
    };
    const tkStart = startLabFloor(tkRun);
    const tkBoard = makeCleanBoard();
    const removedAnchorId = tkBoard[2].id;
    const tkRes = resolveLabMatch(
      tkStart.run,
      { ...tkStart.fight, board: tkBoard, foeHp: 99999, foeMaxHp: 99999 },
      [tkBoard[0], tkBoard[1], tkBoard[2]]
    );
    const twinnedCards = tkRes.fight.board.filter(c => Boolean(c.twinOf));
    expect(twinnedCards.length).toBeGreaterThanOrEqual(2);
    const liveIds = new Set(tkRes.fight.board.map(c => c.id));
    for (const tc of twinnedCards) {
      expect(tc.twinOf).not.toBe(removedAnchorId);
      expect(liveIds.has(tc.twinOf!)).toBe(true);
    }
  });

  it('P1 smelt-hammer skips Steel in Field Stone:B, bypasses sticky on smeltable Steel, emits tell +600 -> ×1.3, and includes blast in catalog.from', () => {
    expect(LAB_RELIC_MAP.get('smelt-hammer')?.from).toEqual(['blast', 'board']);
    const base = createLabRunForFighter('Corgi', 4007);
    // Field Stone:B skips Steel cards on floor start AND stamps Sticky after openingSolv
    const fsRun: LabRunState = {
      ...base,
      weapons: ['field-stone'],
      evolvedWeapons: ['field-stone'],
      evolvedBranches: { 'field-stone': 'B' },
      weaponSlots: [{ uid: 'w-fs', id: 'field-stone', evolvedBranch: 'B' }],
      deck: (base.deck ?? []).map((d, i) => (i < 4 ? { ...d, material: 'steel' as const } : d)),
    };
    const fsStart = startLabFloor(fsRun);
    for (const c of fsStart.fight.board) {
      if (c.material === 'steel') {
        expect(c.stickyCharges ?? 0).toBe(0);
      } else if (!c.orchardKind && !c.isCrystalLocked) {
        expect(c.stickyCharges ?? 0).toBeGreaterThanOrEqual(2);
      }
    }

    // Even if a Steel card somehow has stickyCharges: 2, Smelt Hammer destroys it in 1 Blast and emits tell story
    const smRun: LabRunState = {
      ...base,
      weapons: ['blast-powder'],
      evolvedWeapons: ['blast-powder'],
      evolvedBranches: { 'blast-powder': 'B' },
      weaponSlots: [{ uid: 'w-bp', id: 'blast-powder', evolvedBranch: 'B' }],
      relics: ['smelt-hammer'],
      attrs: { ...base.attrs, bonusBlastPct: 100 },
    };
    const smStart = startLabFloor(smRun);
    const smBoard = makeCleanBoard({
      0: { shape: 'oval', color: 'red', number: 1 },
      1: { shape: 'oval', color: 'green', number: 2 },
      2: { shape: 'oval', color: 'purple', number: 3 },
      4: { material: 'steel', stickyCharges: 2, health: 2 },
    });
    const steelId = smBoard[4].id;
    const smRes = resolveLabMatch(
      smStart.run,
      { ...smStart.fight, board: smBoard, foeHp: 99999, foeMaxHp: 99999 },
      [smBoard[0], smBoard[1], smBoard[2]]
    );
    const smeltStep = smRes.steps.find(s => s.sourceRef === 'relic:smelt-hammer');
    expect(smeltStep).toBeTruthy();
    expect(smeltStep!.story?.from).toBe(ITEM.smeltHammer.damage);
    expect(smeltStep!.story?.boosts.some(b => b.ref === 'card:steel')).toBe(true);
    // Destroyed Steel card must NOT remain on the board!
    expect(smRes.fight.board.some(c => c.id === steelId)).toBe(false);
  });

  it('P1 prism-chrysalis omits redundant 0-dmg beat, arc-conductor defers all bolts to Phase E, and Fire sourceName uses whoIs', () => {
    const base = createLabRunForFighter('Corgi', 4008);
    // 1. Prism Chrysalis emits no duplicate 0-dmg step
    const chStart = startLabFloor({ ...base, weapons: [], relics: ['prism-chrysalis'] });
    const chBoard = makeCleanBoard({ 0: { orchardKind: 'chrysalis', orchardStacks: 3 } });
    const chRes = resolveLabMatch(
      chStart.run,
      { ...chStart.fight, board: chBoard, foeHp: 99999, foeMaxHp: 99999 },
      [chBoard[0], chBoard[1], chBoard[2]]
    );
    expect(chRes.steps.filter(s => s.sourceRef === 'relic:prism-chrysalis' && s.damageDelta === 0)).toEqual([]);

    // 2. Arc Conductor x1 defers both bolts to Phase E past its own Bounce!
    const arcStart = startLabFloor({ ...base, weapons: [], relics: ['arc-conductor'] });
    const boltBoard = makeCleanBoard({
      0: { shape: 'squiggle', color: 'red', number: 1 },
      1: { shape: 'squiggle', color: 'green', number: 2 },
      2: { shape: 'squiggle', color: 'purple', number: 3 },
      3: { shape: 'oval' },
      4: { shape: 'oval' },
      5: { shape: 'oval' },
      6: { shape: 'diamond' },
      7: { shape: 'diamond' },
      8: { shape: 'diamond' },
      9: { shape: 'oval' },
      10: { shape: 'diamond' },
      11: { shape: 'oval' },
    });
    const arcRes = resolveLabMatch(
      arcStart.run,
      { ...arcStart.fight, activeAttributes: ['shape', 'color', 'number'], baseAttributes: ['shape', 'color', 'number'], board: boltBoard, foeHp: 99999, foeMaxHp: 99999 },
      [boltBoard[0], boltBoard[1], boltBoard[2]]
    );
    expect(arcRes.fight.board.filter(c => c.shape === 'squiggle').length).toBeGreaterThanOrEqual(2);

    // 3. Fire wave owned by gilded-ember / speed-sparks uses whoIs name (not 'Flint Spark' or 'Wildfire')
    const fireStart = startLabFloor({
      ...base,
      weapons: [],
      relics: ['gilded-ember'],
      attrs: { ...base.attrs, totalCoinsEarned: 600 },
    });
    const fBoard = makeCleanBoard();
    const fireRes = resolveLabMatch(
      fireStart.run,
      { ...fireStart.fight, board: fBoard, foeHp: 99999, foeMaxHp: 99999 },
      [fBoard[0], fBoard[1], fBoard[2]]
    );
    const fireStep = fireRes.steps.find(s => s.kind === 'fire' && s.sourceRef === 'relic:gilded-ember');
    expect(fireStep?.sourceName).toBe('Gilded Ember');
  });

  it('P1 tardigrade-shell emits spike_hit ChainStep & partial-block banner, and hourglass_hoard clears activeDares', () => {
    const base = createLabRunForFighter('Corgi', 4009, { difficulty: 'challenging' });
    // 1. Tardigrade Ward blocks 1 Spike -> emits ChainStep with sourceRef 'relic:tardigrade-shell'
    const tStart = startLabFloor({ ...base, weapons: [], relics: ['tardigrade-shell'] });
    const sBoard = makeCleanBoard({ 0: { isTrapSpike: true } });
    const tRes = resolveLabMatch(
      tStart.run,
      { ...tStart.fight, shields: 1, board: sBoard, foeHp: 99999, foeMaxHp: 99999 },
      [sBoard[0], sBoard[1], sBoard[2]]
    );
    const blockStep = tRes.steps.find(s => s.sourceRef === 'relic:tardigrade-shell');
    expect(blockStep?.badge).toBe('Blocked!');

    // 2. Partial block (2 Spikes vs 1 Shield) must NOT lie "Your Shield blocked the spikes!"
    const pBoard = makeCleanBoard({ 0: { isTrapSpike: true }, 1: { isTrapSpike: true } });
    const pRes = resolveLabMatch(
      tStart.run,
      { ...tStart.fight, shields: 1, board: pBoard, foeHp: 99999, foeMaxHp: 99999 },
      [pBoard[0], pBoard[1], pBoard[2]]
    );
    const partialEvt = pRes.foeEvents?.find(e => e.type === 'spike_hit');
    expect(partialEvt?.message).not.toBe('Your Shield blocked the spikes!');
    expect(partialEvt?.message).toContain('Shield blocked 1');
    // Non-spike_trapper fight with tardigrade-shell attributes the unshielded spike loss to relic:tardigrade-shell
    expect(pRes.steps.some(s => s.sourceRef === 'relic:tardigrade-shell' && s.bad)).toBe(true);

    // 3. Hourglass Hoard clears 'hourglass_hoard' from run.activeDares when the final Cursed Chest is opened
    const hgStart = startLabFloor({
      ...base,
      activeDares: ['hourglass_hoard'],
      deck: (base.deck ?? []).map(d => ({ ...d, isCursedChest: false })),
    });
    const hgBoard = makeCleanBoard({ 0: { isCursedChest: true } });
    const hgRes = resolveLabMatch(
      hgStart.run,
      {
        ...hgStart.fight,
        board: hgBoard,
        deckState: { deck: hgStart.run.deck!, drawPile: hgStart.run.deck!.map(d => d.id), discardPile: [] },
        foeHp: 99999,
        foeMaxHp: 99999,
      } as LabFightState,
      [hgBoard[0], hgBoard[1], hgBoard[2]]
    );
    expect(hgRes.run.activeDares ?? []).not.toContain('hourglass_hoard');
  });

  it('P1 Orange Tabby Blood Shop weapon upgrade heart floor, union-avalanche-peak counts Blast lane, and union-sonic-boom guards +0/+1 second', () => {
    const tabby = createLabRunForFighter('Orange Tabby', 4010);
    const upgradeOffer = { id: 'o-up', kind: 'weapon' as const, itemId: 'blast-powder', rarity: 1 as const, price: 20, sold: false, upgradeFromLevel: 1 };
    expect(canPayTabbyBloodShop({ ...tabby, hearts: 1, maxHearts: 8 }, upgradeOffer)).toBe(false);
    expect(canPayTabbyBloodShop({ ...tabby, hearts: 5, maxHearts: 5 }, upgradeOffer)).toBe(true);

    // union-avalanche-peak (promoted standalone relic) counts as Blast lane in laneCardCount & autoBuy
    const avRun: LabRunState = {
      ...createLabRunForFighter('Corgi', 4011),
      weapons: ['falling-tiles'],
      evolvedWeapons: ['falling-tiles'],
      evolvedBranches: { 'falling-tiles': 'A' },
      weaponSlots: [{ uid: 'w-ft', id: 'falling-tiles', evolvedBranch: 'A' }],
      relics: ['union-avalanche-peak'],
    };
    expect(laneCardCount(avRun, 'blast')).toBe(1);
    const copperScore = scoreAutoBuyOffer(avRun, { id: 'o-cc', kind: 'relic', itemId: 'copper-coil', rarity: 1, price: 12, sold: false });
    expect(Number.isFinite(copperScore.score)).toBe(true);

    // union-sonic-boom (promoted standalone relic): +0s headroom emits NO step; +1s headroom emits singular "+1 second"
    const sbRun: LabRunState = {
      ...createLabRunForFighter('Axolotl', 4012),
      weapons: ['war-drum'],
      evolvedWeapons: ['war-drum'],
      evolvedBranches: { 'war-drum': 'A' },
      weaponSlots: [{ uid: 'w-wd', id: 'war-drum', evolvedBranch: 'A' }],
      relics: ['union-sonic-boom'],
    };
    const sbStart = startLabFloor(sbRun);
    const sbBoard = makeCleanBoard();
    const zeroRes = resolveLabMatch(
      sbStart.run,
      { ...sbStart.fight, timeLeftMs: sbStart.fight.timerTotalMs - 200, board: sbBoard, foeHp: 99999, foeMaxHp: 99999 },
      [sbBoard[0], sbBoard[1], sbBoard[2]],
      { isEcho: true }
    );
    expect(zeroRes.steps.some(s => s.sourceRef === 'relic:union-sonic-boom')).toBe(false);

    const oneSecRes = resolveLabMatch(
      sbStart.run,
      { ...sbStart.fight, timeLeftMs: sbStart.fight.timerTotalMs - 1000, board: sbBoard, foeHp: 99999, foeMaxHp: 99999 },
      [sbBoard[0], sbBoard[1], sbBoard[2]],
      { isEcho: true }
    );
    const oneStep = oneSecRes.steps.find(s => s.sourceRef === 'relic:union-sonic-boom');
    expect(oneStep?.causeText).toContain('+1 second ');
    expect(oneStep?.badge).toBe('+1 second');
  });

  it('P2 regressions: autoBuyNotes, war-drum streak-1, rally-horn:B tell/mult, understudyCopiedSlotIndices, crit-echo/jackpot-crown, nine-lives, March Hare, autoBuy & catalog icons', () => {
    const base = createLabRunForFighter('Corgi', 4013);
    // 1. autoBuyNotes copy hygiene
    for (let idx = 0; idx < 4; idx++) {
      const ewNote = formatAutoBuyNote({ run: base, action: { type: 'buy', offerIndex: 0, score: 40, meta: { reason: 'tile_forge', craftId: 'craft-echo-well' } }, itemName: 'Echo Well', stepIndex: idx });
      expect(ewNote).not.toMatch(/\bEcho\b/i);
      const gcNote = formatAutoBuyNote({ run: base, action: { type: 'buy', offerIndex: 0, score: 40, meta: { reason: 'deck_craft', craftId: 'craft-gold-card' } }, itemName: 'Golden Ticket', stepIndex: idx });
      expect(gcNote).not.toMatch(/Gold card/i);
      const mirNote = formatAutoBuyNote({ run: createLabRunForFighter('Monkey', 4015), action: { type: 'buy', offerIndex: 0, score: 40, meta: { reason: 'deck_craft', craftId: 'craft-mirror-3' } }, itemName: 'Copy Stamp', stepIndex: idx });
      expect(mirNote).not.toMatch(/mirrored|Holo/i);
    }

    // 2. Catalog icons synced (clarity-lens, prism-shard, Emperor Penguin)
    expect(LAB_RELIC_MAP.get('clarity-lens')?.icon).toBe('lorc/magnifying-glass');
    expect(LAB_RELIC_MAP.get('prism-shard')?.icon).toBe('delapouite/prism');
    expect(getLabFighterPassive('Emperor Penguin').icon).toBe('lorc/laser-blast');

    // 3. War Drum streak-1 copy omits "in a row"
    const wdStart = startLabFloor({ ...base, weapons: ['war-drum'], relics: [] });
    const wdBoard = makeCleanBoard();
    const wdRes = resolveLabMatch(
      wdStart.run,
      { ...wdStart.fight, streak: 0, elapsedMs: 1000, lastMatchAtMs: 0, board: wdBoard, foeHp: 99999, foeMaxHp: 99999 },
      [wdBoard[0], wdBoard[1], wdBoard[2]]
    );
    const wdStep = wdRes.steps.find(s => s.sourceRef === 'weapon:war-drum');
    expect(wdStep?.causeText).toMatch(/^1 fast Match: /);

    // 4. Rally Horn:B exposes boltEffectMult & emits story tell on Overvolt Coil
    const rhRun: LabRunState = {
      ...base,
      weapons: ['rally-horn', 'overvolt-coil'],
      evolvedWeapons: ['rally-horn'],
      evolvedBranches: { 'rally-horn': 'B' },
      weaponSlots: [
        { uid: 'w-rh', id: 'rally-horn', evolvedBranch: 'B' },
        { uid: 'w-oc', id: 'overvolt-coil' },
      ],
      relics: [],
    };
    expect(computeLabLiveStats(rhRun, null).boltEffectMult).toBe(2);
    expect(summarizeLabBuild(rhRun).modifiers.some(m => m.id === 'bolt-fx-mult')).toBe(true);
    const rhStart = startLabFloor(rhRun);
    const boltBoard = makeCleanBoard({
      0: { shape: 'squiggle', color: 'red', number: 1 },
      1: { shape: 'squiggle', color: 'green', number: 2 },
      2: { shape: 'squiggle', color: 'purple', number: 3 },
    });
    const rhRes = resolveLabMatch(
      rhStart.run,
      { ...rhStart.fight, activeAttributes: ['shape', 'color', 'number'], baseAttributes: ['shape', 'color', 'number'], board: boltBoard, foeHp: 99999, foeMaxHp: 99999 },
      [boltBoard[0], boltBoard[1], boltBoard[2]]
    );
    const coilStep = rhRes.steps.find(s => s.sourceRef === 'weapon:overvolt-coil');
    expect(coilStep?.story?.boosts.some(b => b.ref === 'weapon:rally-horn' && b.say === '×2')).toBe(true);

    // 5. understudyCopiedSlotIndices highlights both adjacent slots for Understudy:A (unique weapons on v0.1.535)
    const usCopied = understudyCopiedSlotIndices({
      weapons: ['blast-powder', 'understudy', 'flint-spark'],
      evolvedWeapons: ['understudy'],
      evolvedBranches: { understudy: 'A' },
      weaponSlots: [
        { uid: 's0', id: 'blast-powder' },
        { uid: 's1', id: 'understudy', evolvedBranch: 'A' },
        { uid: 's2', id: 'flint-spark' },
      ],
    });
    expect([...usCopied].sort()).toEqual([0, 2]);

    // 6. crit-echo isolated from echo-stone:B & jackpot-crown guarded on luck < 10
    const ceStart = startLabFloor({ ...base, weapons: ['echo-stone'], evolvedWeapons: ['echo-stone'], evolvedBranches: { 'echo-stone': 'B' }, relics: ['crit-echo', 'jackpot-crown'], attrs: { ...base.attrs, luck: 5 } });
    expect(giverOf('echo', 0, ceStart.run, { ...ceStart.fight, tempEchoBonusPct: 9, critEchoBonusPct: 0 }, id => ceStart.run.weapons.includes(id))).not.toBe('relic:crit-echo');
    expect(giverOf('blast', 0, ceStart.run, ceStart.fight, id => ceStart.run.weapons.includes(id), { luck: 5 })).not.toBe('relic:jackpot-crown');

    // 7. nine-lives badge is audible in sayStep & enemy tick revive emits revive message (not "-1 heart!")
    expect(sayStep({ id: 'x', kind: 'heal', sourceRef: 'relic:nine-lives', sourceName: 'Nine Lives', icon: 'lorc/cat', accent: '#DC2626', causeText: '', badge: '1 ♥ · ×2 damage!', damageDelta: 0, coinsDelta: 0, affectedSlots: [], vfx: 'sparkle', sound: 'shield' })).toBe('1 ♥ · ×2 damage!');
    const nlStart = startLabFloor({ ...base, hearts: 1, relics: ['nine-lives'] });
    const stallEnemy = { ...nlStart.fight.enemy, abilityId: 'stall_striker' as const };
    const nlTick = tickEnemyAbilities(
      { ...nlStart.fight, shields: 0, enemy: stallEnemy, enemyAbilityId: 'stall_striker', enemyRuntime: createEnemyRuntimeState(stallEnemy, 'standard'), lastMatchAtMs: 0, elapsedMs: 0 } as Parameters<typeof tickEnemyAbilities>[0],
      30_000,
      'standard',
      'Corgi',
      () => 0.5,
      { run: nlStart.run }
    );
    const stallEvt = nlTick.events.find(e => e.type === 'stall_strike');
    expect(stallEvt?.message).toMatch(/Nine Lives/i);

    // 8. trash-compactor:A keeps its honest red board-shrink tradeoff in summarizeLabBuild
    const accRun: LabRunState = {
      ...base,
      weapons: ['trash-compactor'],
      evolvedWeapons: ['trash-compactor'],
      evolvedBranches: { 'trash-compactor': 'A' },
      weaponSlots: [{ uid: 'w-tc', id: 'trash-compactor', evolvedBranch: 'A' }],
      relics: ['union-accordion-grid'],
    };
    expect(summarizeLabBuild(accRun).modifiers.some(m => m.id === 'to-w-trash-compactor')).toBe(true);

    // 9. March Hare stacked Replay caps Hare Salvo at HERO.hareSalvoReplays (5/5) and labels extra pass Replay ×6!
    const mhStart = startLabFloor({ ...createLabRunForFighter('March Hare', 4014), weapons: [], relics: [] });
    const mhBoard = makeCleanBoard({ 0: { retriggerCount: 1 } });
    const mhRes = resolveLabMatch(
      mhStart.run,
      { ...mhStart.fight, matches: HERO.hareOnBeat - 1, board: mhBoard, foeHp: 99999, foeMaxHp: 99999 },
      [mhBoard[0], mhBoard[1], mhBoard[2]]
    );
    expect(mhRes.steps.some(s => s.sourceName === `Hare Salvo ${HERO.hareSalvoReplays}/${HERO.hareSalvoReplays}!`)).toBe(true);
    expect(mhRes.steps.some(s => s.sourceName === `Hare Salvo ${HERO.hareSalvoReplays + 1}/${HERO.hareSalvoReplays}!`)).toBe(false);
    expect(mhRes.steps.some(s => s.sourceName === `Replay ×${HERO.hareSalvoReplays + 1}!` && s.sourceRef === 'card:replay')).toBe(true);

    // 10. autoBuy fixes: Prism stamp bumpLane, harvest-scythe dead on base Goose, iron-bamboo power_gem, black-market 0¢ no free-roll burn, gilded-deck countUpgradedDeckCards
    const markedDeck = (base.deck ?? []).map((d, i) => (i < 6 ? { ...d, marked: true } : d));
    expect(countUpgradedDeckCards(markedDeck)).toBe(6);
    const gildedScore = scoreAutoBuyOffer({ ...base, deck: markedDeck }, { id: 'o-gd', kind: 'relic', itemId: 'gilded-deck', rarity: 3, price: 30, sold: false });
    expect(Number.isFinite(gildedScore.score)).toBe(true);

    const prismDeck = (base.deck ?? []).map((d, i) => (i < 3 ? { ...d, stamps: ['prism' as const] } : d));
    const opticScore = scoreAutoBuyOffer({ ...base, weapons: [], deck: prismDeck }, { id: 'o-of', kind: 'relic', itemId: 'optic-focus', rarity: 2, price: 20, sold: false });
    expect(Number.isFinite(opticScore.score)).toBe(true);

    const baseGooseRun: LabRunState = { ...base, weapons: ['golden-goose'], weaponSlots: [{ uid: 'w-gg', id: 'golden-goose' }], relics: [] };
    expect(Number.isFinite(scoreAutoBuyOffer(baseGooseRun, { id: 'o-hs', kind: 'relic', itemId: 'harvest-scythe', rarity: 2, price: 20, sold: false }).score)).toBe(false);

    const ibEval = scoreAutoBuyOffer({ ...base, weapons: ['blast-powder'], relics: [] }, { id: 'o-ib', kind: 'relic', itemId: 'iron-bamboo', rarity: 3, price: 25, sold: false });
    expect(ibEval.meta?.reason).toBe('power_gem');

    const bmBroke: LabRunState = {
      ...base,
      phase: 'shop',
      coins: 0,
      relics: ['black-market'],
      shop: {
        rerolls: 0,
        rerollCost: 0,
        freeRerollsLeft: 1,
        baseFreeRerolls: 1,
        rarityOdds: [60, 30, 10, 0],
        slotForgeCount: 0,
        linkForgeCount: 0,
        offers: [{ id: 'o-1', kind: 'relic', itemId: 'hot-spot', rarity: 2, price: 25, sold: false }],
      },
    };
    expect(chooseNextAutoBuyAction(bmBroke, { paidRollsUsed: 0, stepsTaken: 0, stage: 2 })).toBeNull();
  });
});

describe('Round 5 Engine, AutoBuy, Co-Op & Catalog Truth Regressions', () => {
  it('P0 money-cannon deducts post-set HP, skips dead foes, and fires on !defer reactive Phoenix wipe coins', () => {
    const base = createLabRunForFighter('Corgi', 5001, { difficulty: 'challenging' });
    // 1. Post-set coins (Bombed Chest +25¢ fallback while pendingTreasure occupied) actually deduct foeHp!
    const dareRt = createCrimsonDareRuntimeState();
    const chestBoard = makeCleanBoard({ 0: { isBombedChest: true, isTrapBomb: true } });
    dareRt.bombedChest = { slot: 0, cardId: chestBoard[0].id, armedAtMs: 0, fuseMs: 15_000 };
    const start1 = startLabFloor({
      ...base,
      weapons: [],
      relics: ['money-cannon'],
      activeDares: ['bombed_chest'],
    });
    const runWithPending: RunWithDare = {
      ...start1.run,
      pendingTreasure: createLabTreasurePreview(start1.run, 1),
      dareRuntime: dareRt,
    };
    const fightLive: FightWithDare = {
      ...start1.fight,
      board: chestBoard,
      foeHp: 500,
      foeMaxHp: 500,
      moneyCannonCarry: 0,
      dareRuntime: dareRt,
    };
    const resLive = resolveLabMatch(runWithPending, fightLive, [chestBoard[0], chestBoard[1], chestBoard[2]]);
    const mcSteps = resLive.steps.filter(s => s.sourceRef === 'relic:money-cannon');
    expect(mcSteps.length).toBeGreaterThanOrEqual(1);
    const totalStepDmg = resLive.steps.reduce((s, st) => s + st.damageDelta, 0);
    expect(resLive.fight.foeHp).toBe(500 - totalStepDmg);
    expect((resLive.fight as FightWithDare).dareRuntime?.bombedChestDefused).toBe(true);

    // 2. When the foe is ALREADY KO'd before post-set coins settle, Money Cannon advances carry without phantom dmg!
    const dareRt2 = createCrimsonDareRuntimeState();
    const chestBoard2 = makeCleanBoard({ 0: { isBombedChest: true, isTrapBomb: true } });
    dareRt2.bombedChest = { slot: 0, cardId: chestBoard2[0].id, armedAtMs: 0, fuseMs: 15_000 };
    const fightLowHp: FightWithDare = {
      ...start1.fight,
      board: chestBoard2,
      foeHp: 5,
      foeMaxHp: 500,
      moneyCannonCarry: 0,
      dareRuntime: dareRt2,
    };
    const runWithPending2: RunWithDare = { ...runWithPending, dareRuntime: dareRt2 };
    const resKo = resolveLabMatch(runWithPending2, fightLowHp, [
      chestBoard2[0],
      chestBoard2[1],
      chestBoard2[2],
    ]);
    // Post-set Money Cannon must not fire onto a dead 0-HP foe
    const postCannonStep = resKo.steps.find(
      s => s.sourceRef === 'relic:money-cannon' && /25 coins earned/.test(s.causeText)
    );
    expect(postCannonStep).toBeUndefined();
    expect(resKo.fight.foeHp).toBe(0);

    // 3. !defer reactive Phoenix wipe with Gold cards fires Money Cannon and deducts foeHp!
    const phxStart = startLabFloor({
      ...base,
      hearts: 1,
      weapons: [],
      relics: ['phoenix-feather', 'money-cannon'],
    });
    const goldBoard = makeCleanBoard({
      0: { material: 'gold' },
      1: { material: 'gold' },
      2: { material: 'gold' },
      3: { material: 'gold' },
      4: { material: 'gold' },
      5: { material: 'gold' },
    });
    const mistakeRes = applyLabMistake(phxStart.run, {
      ...phxStart.fight,
      shields: 0,
      board: goldBoard,
      foeHp: 500,
      foeMaxHp: 500,
      moneyCannonCarry: 0,
    });
    expect(mistakeRes.phoenixSaved).toBe(true);
    const phxMc = mistakeRes.fight.lastChain.find(s => s.sourceRef === 'relic:money-cannon');
    expect(phxMc).toBeDefined();
    expect(phxMc!.damageDelta).toBeGreaterThan(0);
    expect(mistakeRes.fight.moneyCannonCarry).toBe(24 % ITEM.moneyCannon.coins);
    expect(mistakeRes.fight.foeHp).toBe(500 - mistakeRes.fight.lastChainTotalDamage);
  });

  it('P1 pure-optics-rig lockout parity across autoBuy, prism-compass, oil-canister, tar-detonator, and summarizeLabBuild', () => {
    const base = createLabRunForFighter('Ember Tiger', 5002);
    const lockedRun: LabRunState = {
      ...base,
      coins: 200,
      weapons: ['flint-spark', 'oil-canister', 'prismatic-ray', 'chaos-shard'],
      weaponSlots: undefined,
      relics: ['pure-optics-rig', 'copper-coil', 'inferno-core'],
      floor: 4,
      phase: 'shop',
    };
    // 1. Auto-Buy clears blast/fire under pure-optics-rig so Laser staples are NOT rejected as price_clash!
    for (const [kind, itemId] of [
      ['relic', 'coin-beam'],
      ['relic', 'prism-shard'],
      ['relic', 'super-ball'],
      ['weapon', 'mirror-splitter'],
      ['weapon', 'sniper-lens'],
    ] as const) {
      const res = scoreAutoBuyOffer(lockedRun, { id: `po-${itemId}`, kind, itemId, rarity: 2, price: 20, sold: false });
      expect(res.rejectReason).not.toBe('price_clash');
      expect(Number.isFinite(res.score)).toBe(true);
    }

    // 2. tar-detonator is dead under pure-optics-rig without a non-Blast Sticky payoff, and live with amber-hammer!
    expect(hasNonBlastStickyPayoff(lockedRun)).toBe(false);
    expect(
      scoreAutoBuyOffer(lockedRun, { id: 'po-td', kind: 'relic', itemId: 'tar-detonator', rarity: 2, price: 20, sold: false })
        .rejectReason
    ).toBe('dead_relic');
    const withStickyPayoff: LabRunState = { ...lockedRun, relics: [...lockedRun.relics, 'amber-hammer'] };
    expect(hasNonBlastStickyPayoff(withStickyPayoff)).toBe(true);
    expect(
      Number.isFinite(
        scoreAutoBuyOffer(withStickyPayoff, {
          id: 'po-td2',
          kind: 'relic',
          itemId: 'tar-detonator',
          rarity: 2,
          price: 20,
          sold: false,
        }).score
      )
    ).toBe(true);

    // 3. summarizeLabBuild hides Blast & Fire mult lines while pureOpticsLocked
    const summary = summarizeLabBuild(lockedRun);
    expect(summary.modifiers.some(m => m.id === 'blast-mult' || m.id === 'blast-dn')).toBe(false);
    expect(summary.modifiers.some(m => m.id === 'fire-mult' || m.id === 'fire-dn')).toBe(false);

    // 4. oil-canister seeds 0 Oil badges at floor start and Phase E under pure-optics-rig
    const oilStart = startLabFloor({ ...base, weapons: ['oil-canister'], relics: ['pure-optics-rig'] });
    expect(oilStart.fight.board.some(c => c.stamps?.includes('oil'))).toBe(false);
    const oilBoard = makeCleanBoard();
    const oilRes = resolveLabMatch(
      oilStart.run,
      { ...oilStart.fight, board: oilBoard, oiledSlots: [], foeHp: 99999, foeMaxHp: 99999 },
      [oilBoard[0], oilBoard[1], oilBoard[2]]
    );
    expect(oilRes.fight.board.some(c => c.stamps?.includes('oil'))).toBe(false);

    // 5. prism-compass does NOT mutate bonusBlastPct or emit a phantom blast gain under pure-optics-rig
    const pcStart = startLabFloor({ ...base, weapons: ['prism-compass'], relics: ['pure-optics-rig'] });
    const uniqBoard = makeCleanBoard({
      0: { color: 'red', shape: 'oval', number: 1, shading: 'solid' },
      1: { color: 'green', shape: 'diamond', number: 2, shading: 'striped' },
      2: { color: 'purple', shape: 'squiggle', number: 3, shading: 'open' },
    });
    const pcRes = resolveLabMatch(
      pcStart.run,
      {
        ...pcStart.fight,
        activeAttributes: ['color', 'shape', 'number'],
        baseAttributes: ['color', 'shape', 'number'],
        board: uniqBoard,
        foeHp: 99999,
        foeMaxHp: 99999,
      },
      [uniqBoard[0], uniqBoard[1], uniqBoard[2]]
    );
    expect(pcRes.run.attrs.bonusLaserPct).toBeGreaterThan(0);
    expect(pcRes.run.attrs.bonusBlastPct).toBe(0);
    const pcStep = pcRes.steps.find(s => s.sourceRef === 'weapon:prism-compass');
    expect(pcStep?.gains?.some(g => g.id === 'blast')).toBeFalsy();
  });

  it('P1 black-market + cursed-hook prefers unlocked paid offers, clears preLockPrice, and preserves 0¢ on unlock', () => {
    const base = createLabRunForFighter('Bandit Raccoon', 5003);
    const run: LabRunState = {
      ...base,
      floor: 3,
      phase: 'shop',
      relics: ['black-market', 'cursed-hook'],
      lockedShopOffers: [
        { id: 'locked-1', kind: 'relic', itemId: 'hot-spot', rarity: 2, price: 30, sold: false, locked: true },
      ],
    };
    const gen = generateLabShop(run, 0, run.lockedShopOffers, { carryLocksFromPrevShop: true });
    const offers = gen.shop.offers;
    const giftOffer = offers.find(o => o.gift);
    expect(giftOffer).toBeDefined();
    expect(giftOffer!.locked).toBeFalsy();
    expect(giftOffer!.price).toBe(0);
    expect(giftOffer!.preLockPrice).toBeUndefined();

    // Even when ALL offers are locked, Black Market clears preLockPrice and unlocking keeps price === 0!
    const allLockedRun: LabRunState = {
      ...run,
      lockedShopOffers: [
        { id: 'l1', kind: 'relic', itemId: 'hot-spot', rarity: 2, price: 30, sold: false, locked: true },
        { id: 'l2', kind: 'relic', itemId: 'silver-bullet', rarity: 2, price: 30, sold: false, locked: true },
        { id: 'l3', kind: 'relic', itemId: 'piggy-bank', rarity: 2, price: 30, sold: false, locked: true },
      ],
    };
    const genAll = generateLabShop(allLockedRun, 0, allLockedRun.lockedShopOffers, { carryLocksFromPrevShop: true });
    const giftIdx = genAll.shop.offers.findIndex(o => o.gift);
    expect(giftIdx).toBeGreaterThanOrEqual(0);
    expect(genAll.shop.offers[giftIdx].preLockPrice).toBeUndefined();
    const unlocked = toggleLabShopLock(genAll.run, giftIdx);
    expect(unlocked.shop!.offers[giftIdx].locked).toBe(false);
    expect(unlocked.shop!.offers[giftIdx].price).toBe(0);
    expect(unlocked.shop!.offers[giftIdx].gift).toBe(true);
  });

  it('P1 hasMultiMarkSource gates chain-bounty and target-surge off 1-Mark-cap builds and onto multi-Mark builds', () => {
    for (const fighter of ['Plump Pig', 'Corgi', 'March Hare'] as const) {
      const r = createLabRunForFighter(fighter, 5004);
      expect(hasMultiMarkSource(r)).toBe(false);
      for (const rid of ['chain-bounty', 'target-surge'] as const) {
        expect(
          scoreAutoBuyOffer(r, { id: `mm-${rid}`, kind: 'relic', itemId: rid, rarity: 3, price: 30, sold: false }).rejectReason
        ).toBe('dead_relic');
      }
    }
    const pigBase = createLabRunForFighter('Plump Pig', 5005);
    expect(hasMultiMarkSource({ ...pigBase, weapons: ['magnet'], weaponSlots: [{ uid: 'w1', id: 'magnet' }] })).toBe(true);
    expect(
      hasMultiMarkSource({
        ...pigBase,
        evolvedWeapons: ['greedy-chest'],
        evolvedBranches: { 'greedy-chest': 'A' },
      })
    ).toBe(true);
    expect(hasMultiMarkSource({ ...pigBase, relics: ['mark-spread'] })).toBe(true);
    expect(
      hasMultiMarkSource({
        ...pigBase,
        relics: ['union-bounty-corral'],
      })
    ).toBe(true);
    const twoMarkedDeck = (pigBase.deck ?? []).map((c, i) => (i < 2 ? { ...c, marked: true } : c));
    expect(hasMultiMarkSource({ ...pigBase, deck: twoMarkedDeck })).toBe(true);
  });

  it('P1 rally-horn:A/:B defers +2 bolts to Phase E past own Laser and clears twinOf', () => {
    const base = createLabRunForFighter('Chill Capybara', 5006);
    for (const branch of ['A', 'B'] as const) {
      const rhRun: LabRunState = {
        ...base,
        weapons: ['rally-horn'],
        evolvedWeapons: ['rally-horn'],
        evolvedBranches: { 'rally-horn': branch },
        weaponSlots: [{ uid: 'w-rh', id: 'rally-horn', evolvedBranch: branch }],
        relics: [],
      };
      const started = startLabFloor(rhRun);
      // Only 3 bolts on board (slots 0,1,2 — same row!); rest are ovals with twinOf
      const board = makeCleanBoard({
        0: { shape: 'squiggle', color: 'red', number: 1 },
        1: { shape: 'squiggle', color: 'green', number: 2 },
        2: { shape: 'squiggle', color: 'purple', number: 3 },
        3: { shape: 'oval', color: 'red', number: 1, twinOf: 'c4' },
        4: { shape: 'oval', color: 'red', number: 1, twinOf: 'c3' },
        5: { shape: 'oval', color: 'green', number: 2 },
        6: { shape: 'oval', color: 'purple', number: 3 },
        7: { shape: 'diamond', color: 'red', number: 2 },
        8: { shape: 'diamond', color: 'green', number: 3 },
        9: { shape: 'diamond', color: 'purple', number: 1 },
        10: { shape: 'oval', color: 'green', number: 1 },
        11: { shape: 'diamond', color: 'purple', number: 2 },
      });
      const res = resolveLabMatch(
        started.run,
        {
          ...started.fight,
          activeAttributes: ['shape', 'color', 'number'],
          baseAttributes: ['shape', 'color', 'number'],
          board,
          foeHp: 99999,
          foeMaxHp: 99999,
        },
        [board[0], board[1], board[2]]
      );
      expect(res.steps.some(s => s.kind === 'laser' && s.sourceRef === 'weapon:rally-horn')).toBe(true);
      const afterBolts = res.fight.board.filter(c => c.shape === 'squiggle').length;
      expect(afterBolts).toBeGreaterThanOrEqual(2);
      // Any converted bolt card has its stale twinOf cleared
      for (const c of res.fight.board) {
        if (c.shape === 'squiggle' && c.twinOf) {
          const partner = res.fight.board.find(o => o.id === c.twinOf);
          expect(partner?.shape).toBe('squiggle');
        }
      }
    }
  });

  it('P1 purist trait gating, 0.25 cap, and Echo setParts parity (rainbow-focus, volt-purist, chroma-supernova, paint-roller:B, unique-purist, chameleon-crown)', () => {
    const base = createLabRunForFighter('Corgi', 5007);
    // 1. Color inactive -> rainbow-focus & chroma-supernova do NOT penalize!
    const noColorStart = startLabFloor({ ...base, weapons: [], relics: ['rainbow-focus', 'chroma-supernova'] });
    const plainStart = startLabFloor({ ...base, weapons: [], relics: [] });
    const bNoColor = makeCleanBoard();
    const resNoColorPurist = resolveLabMatch(
      noColorStart.run,
      {
        ...noColorStart.fight,
        activeAttributes: ['shape', 'number'],
        baseAttributes: ['shape', 'number'],
        board: bNoColor,
        foeHp: 99999,
        foeMaxHp: 99999,
      },
      [bNoColor[0], bNoColor[1], bNoColor[2]]
    );
    const resNoColorPlain = resolveLabMatch(
      plainStart.run,
      {
        ...plainStart.fight,
        activeAttributes: ['shape', 'number'],
        baseAttributes: ['shape', 'number'],
        board: bNoColor,
        foeHp: 99999,
        foeMaxHp: 99999,
      },
      [bNoColor[0], bNoColor[1], bNoColor[2]]
    );
    expect(resNoColorPurist.totalDamage).toBe(resNoColorPlain.totalDamage);
    expect(resNoColorPurist.steps[0].story?.boosts.some(b => b.ref === 'relic:rainbow-focus')).toBeFalsy();

    // 2. Shape inactive -> volt-purist does NOT penalize!
    const noShapeStart = startLabFloor({ ...base, weapons: [], relics: ['volt-purist'] });
    const resNoShapePurist = resolveLabMatch(
      noShapeStart.run,
      {
        ...noShapeStart.fight,
        activeAttributes: ['color', 'number'],
        baseAttributes: ['color', 'number'],
        board: bNoColor,
        foeHp: 99999,
        foeMaxHp: 99999,
      },
      [bNoColor[0], bNoColor[1], bNoColor[2]]
    );
    const resNoShapePlain = resolveLabMatch(
      plainStart.run,
      {
        ...plainStart.fight,
        activeAttributes: ['color', 'number'],
        baseAttributes: ['color', 'number'],
        board: bNoColor,
        foeHp: 99999,
        foeMaxHp: 99999,
      },
      [bNoColor[0], bNoColor[1], bNoColor[2]]
    );
    expect(resNoShapePurist.totalDamage).toBe(resNoShapePlain.totalDamage);

    // 3. 3x rainbow-focus + chroma-supernova caps penalty at 0.25 (story.from stays honest!)
    const capStart = startLabFloor({
      ...base,
      weapons: [],
      relics: ['rainbow-focus', 'rainbow-focus', 'rainbow-focus', 'chroma-supernova'],
    });
    const resCap = resolveLabMatch(
      capStart.run,
      {
        ...capStart.fight,
        activeAttributes: ['color', 'shape'],
        baseAttributes: ['color', 'shape'],
        board: bNoColor,
        foeHp: 99999,
        foeMaxHp: 99999,
      },
      [bNoColor[0], bNoColor[1], bNoColor[2]]
    );
    expect(resCap.steps[0].story?.from).toBe(12);
    expect(resCap.steps[0].story?.boosts.some(b => b.ref === 'relic:chroma-supernova')).toBe(false);

    // 4. Echo setParts includes paint-roller:B, unique-purist, chameleon-crown, rainbow-focus, volt-purist
    const echoRun: LabRunState = {
      ...base,
      weapons: ['paint-roller'],
      evolvedWeapons: ['paint-roller'],
      evolvedBranches: { 'paint-roller': 'B' },
      weaponSlots: [{ uid: 'pr', id: 'paint-roller', evolvedBranch: 'B' }],
      relics: ['rainbow-focus', 'volt-purist', 'unique-purist', 'chameleon-crown'],
    };
    const echoStart = startLabFloor(echoRun);
    const echoRes = resolveLabMatch(
      echoStart.run,
      {
        ...echoStart.fight,
        activeAttributes: ['color', 'shape', 'number'],
        baseAttributes: ['color', 'shape', 'number'],
        board: bNoColor,
        foeHp: 99999,
        foeMaxHp: 99999,
      },
      [bNoColor[0], bNoColor[1], bNoColor[2]],
      { isEcho: true }
    );
    const echoBoostRefs = new Set(echoRes.steps[0].story?.boosts.map(b => b.ref) ?? []);
    expect(echoBoostRefs.has('weapon:paint-roller')).toBe(true);
    expect(echoBoostRefs.has('relic:rainbow-focus')).toBe(true);
    expect(echoBoostRefs.has('relic:volt-purist')).toBe(true);
    expect(echoBoostRefs.has('relic:unique-purist')).toBe(true);
    expect(echoBoostRefs.has('relic:chameleon-crown')).toBe(true);
  });

  it('P1 twin-seed icon/prune, field-stone:B post-finalize Sticky, and bingo-card shrunk-board bounds', () => {
    // 1. twin-seed uses trioevo/twin-seed icon
    expect(LAB_WEAPON_MAP.get('twin-seed')?.icon).toBe('trioevo/twin-seed');

    // 2. field-stone:B stamps Sticky on 100% of opening non-Orchard/Steel/Crystal cards even on tight/constrained boards
    const base = createLabRunForFighter('Cairn Turtle', 5008, { difficulty: 'challenging' });
    const fsRun: LabRunState = {
      ...base,
      weapons: ['field-stone', 'trash-compactor'],
      evolvedWeapons: ['field-stone'],
      evolvedBranches: { 'field-stone': 'B' },
      weaponSlots: [
        { uid: 'fs', id: 'field-stone', evolvedBranch: 'B' },
        { uid: 'tc', id: 'trash-compactor' },
      ],
      relics: ['double-dip-sap'],
      activeDares: ['bombed_chest'],
    };
    for (let s = 1; s <= 25; s++) {
      const started = startLabFloor({ ...fsRun, seed: 5100 + s, rngState: 5100 + s });
      for (const c of started.fight.board) {
        if (c.isBombedChest || c.isTrapBomb) {
          expect(c.stickyCharges).toBeUndefined();
        } else if (!c.orchardKind && c.material !== 'steel' && !c.isCrystalLocked) {
          expect(c.stickyCharges ?? 0).toBeGreaterThanOrEqual(3);
        }
      }
    }

    // 3. bingo-card shrunk 10-card board prunes OOB stamped slots & avoids phantom [3,7,11] diagonal, deduplicates intersection clears
    const bgStart = startLabFloor({ ...base, weapons: [], relics: ['bingo-card'] });
    const board10 = makeCleanBoard().slice(0, 10);
    const res10 = resolveLabMatch(
      bgStart.run,
      {
        ...bgStart.fight,
        board: board10,
        bingoStampedSlots: [3, 7, 11],
        foeHp: 99999,
        foeMaxHp: 99999,
      },
      [board10[0], board10[1], board10[2]]
    );
    expect(res10.fight.bingoStampedSlots?.every(s => s < 10)).toBe(true);
    // Only row [0,1,2] completed (NOT phantom diagonal [3,7,11]!)
    const bgStep = res10.steps.find(s => s.sourceRef === 'relic:bingo-card');
    expect(bgStep?.causeText).toContain('a line');

    // Multi-line Bingo intersection (slot 4 shared by row [3,4,5] and col [1,4,7], gold card at 4 cleared once!)
    const board12 = makeCleanBoard({ 4: { material: 'gold' } });
    const resMulti = resolveLabMatch(
      bgStart.run,
      {
        ...bgStart.fight,
        board: board12,
        bingoStampedSlots: [3, 4, 5, 7, 10],
        foeHp: 99999,
        foeMaxHp: 99999,
      },
      [board12[0], board12[1], board12[2]]
    );
    // Slot 4 is in both [3,4,5] and [1,4,7]: should not pay double gold
    const bgMulti = resMulti.steps.find(s => s.sourceRef === 'relic:bingo-card');
    expect(bgMulti?.causeText).toContain('3 lines');
    expect(bgMulti?.coinsDelta).toBe(4);
  });

  it('P1 LAB_UNION_GRANTED_LANES, powder-purse, bare Ember Tiger, mirror stamp & autoBuyNotes', () => {
    expect(LAB_UNION_GRANTED_LANES['union-painted-pinata']).toContain('holo');
    expect(LAB_UNION_GRANTED_LANES['union-gilded-dragon']).toContain('holo');
    expect(LAB_UNION_GRANTED_LANES['union-gilded-canvas']).toContain('coins');

    // union-gilded-canvas (promoted standalone relic) + golden-goose:B does NOT leak false 'holo'
    const base = createLabRunForFighter('Plump Pig', 5009);
    const canvasRun: LabRunState = {
      ...base,
      weapons: ['paint-roller', 'golden-goose'],
      evolvedWeapons: ['golden-goose'],
      evolvedBranches: { 'golden-goose': 'B' },
      weaponSlots: [
        { uid: 'w-pr', id: 'paint-roller' },
        { uid: 'w-gg', id: 'golden-goose', evolvedBranch: 'B' },
      ],
      relics: ['union-gilded-canvas'],
    };
    expect(
      scoreAutoBuyOffer(canvasRun, { id: 'hf-1', kind: 'relic', itemId: 'holo-mint', rarity: 2, price: 20, sold: false })
        .rejectReason
    ).toBe('dead_relic');

    // powder-purse counts as a real Blast source -> rejects pure-optics-rig
    const ppRun: LabRunState = {
      ...createLabRunForFighter('Emperor Penguin', 5011),
      weapons: ['prismatic-ray'],
      relics: ['powder-purse'],
    };
    expect(
      scoreAutoBuyOffer(ppRun, { id: 'po-1', kind: 'relic', itemId: 'pure-optics-rig', rarity: 4, price: 40, sold: false })
        .rejectReason
    ).toBe('purist_clash');

    // Bare Ember Tiger (flint-spark + oil-canister, zero Blast gear) rejects dead copper-coil
    const bareTiger = createLabRunForFighter('Ember Tiger', 5012);
    expect(
      scoreAutoBuyOffer(bareTiger, { id: 'cc-1', kind: 'relic', itemId: 'copper-coil', rarity: 2, price: 20, sold: false })
        .rejectReason
    ).toBe('dead_relic');

    // Deck mirror stamp enables clones lane (`mirror-echo`)
    const mirrorDeck = (bareTiger.deck ?? []).map((c, i) => (i === 0 ? { ...c, stamps: ['mirror' as const] } : c));
    expect(
      Number.isFinite(
        scoreAutoBuyOffer(
          { ...createLabRunForFighter('Corgi', 5013), weapons: [], relics: [], deck: mirrorDeck },
          { id: 'me-1', kind: 'relic', itemId: 'mirror-echo', rarity: 2, price: 20, sold: false }
        ).score
      )
    ).toBe(true);

    // autoBuyNotes truth: craft-retrigger (3 cards, Replay Match scoring) & lucky_bunny (Clover Bunny, no false Luck)
    for (let idx = 0; idx < 4; idx++) {
      const rtNote = formatAutoBuyNote({
        run: base,
        action: { type: 'buy', offerIndex: 0, score: 40, meta: { reason: 'deck_craft', craftId: 'craft-retrigger' } },
        itemName: 'Replay Pack',
        stepIndex: idx,
      });
      expect(rtNote).not.toMatch(/fire twice|double-fire|one lucky card/i);
      expect(rtNote).toMatch(/3|Three/i);
      const lbNote = formatAutoBuyNote({
        run: base,
        action: { type: 'buy', offerIndex: 0, score: 40, meta: { reason: 'lucky_bunny' } },
        itemName: 'Clover Bunny',
        stepIndex: idx,
      });
      expect(lbNote).not.toMatch(/Lucky Bunny|More luck|lucky bunny/i);
    }
  });

  it('P2 precision regressions: growth, retry carries, Hare/Monkey guaranteed triggers, executioners-crown, Replay split, harvest-scythe, living-mountain, wild-card:B, clone-mirror:B, steel-2, coupon-clip, clarity-lens, count-cadence, dread-banner & Co-Op union parity', () => {
    const base = createLabRunForFighter('Corgi', 5014);

    // 1. growth.ts tracks chainReactionEchoPct and bonusRicochetDmgPct ('bounce_damage')
    const gStart = startLabFloor(base);
    const beforeG = raisedNow(gStart.run, gStart.fight);
    const afterRun = {
      ...gStart.run,
      attrs: {
        ...gStart.run.attrs,
        chainReactionEchoPct: (gStart.run.attrs.chainReactionEchoPct ?? 0) + 4,
        bonusRicochetDmgPct: (gStart.run.attrs.bonusRicochetDmgPct ?? 0) + 15,
      },
    };
    const gains = gainsBetween(beforeG, raisedNow(afterRun, gStart.fight));
    expect(gains).toEqual(
      expect.arrayContaining([
        { id: 'echo', amount: 4 },
        { id: 'bounce_damage', amount: 15 },
      ])
    );

    // 2. floorEntrySnapshot / prepareRetryLabFloorRun persists burnedCardsCarry & horizonStickyCleared
    const carryRun = Object.assign({ ...base }, { burnedCardsCarry: 7, horizonStickyCleared: 2 });
    const startedCarry = startLabFloor(carryRun);
    expect(startedCarry.run.floorEntrySnapshot?.burnedCardsCarry).toBe(7);
    expect(startedCarry.run.floorEntrySnapshot?.horizonStickyCleared).toBe(2);
    const mutated = Object.assign({ ...startedCarry.run }, { burnedCardsCarry: 1, horizonStickyCleared: 0 });
    const retried = prepareRetryLabFloorRun(mutated) as (LabRunState & { burnedCardsCarry?: number; horizonStickyCleared?: number }) | null;
    expect(retried?.burnedCardsCarry).toBe(7);
    expect(retried?.horizonStickyCleared).toBe(2);

    // 3. bombedChestDefused resets on floor clear & new floor
    const dr0 = createCrimsonDareRuntimeState();
    dr0.bombedChestDefused = true;
    const cleared = completeCrimsonDaresOnFloorClear(base, dr0);
    expect(cleared.dareRuntime.bombedChestDefused).toBe(false);
    const armTest = armBombedChestDare(gStart.fight, 'challenging', () => 0.5, 'Corgi', dr0, 0);
    expect(armTest.armed).toBe(true);

    // 4. March Hare Match #3 fires prismatic-ray / blast-powder additive guaranteed + passive % procs (at least HERO.hareSalvoReplays waves!)
    const hareRay = startLabFloor({
      ...createLabRunForFighter('March Hare', 5015),
      weapons: ['prismatic-ray'],
      relics: [],
    });
    const rainbowBoard = makeCleanBoard({
      0: { color: 'red', shape: 'oval', number: 1 },
      1: { color: 'green', shape: 'diamond', number: 2 },
      2: { color: 'purple', shape: 'squiggle', number: 3 },
    });
    const hareRayRes = resolveLabMatch(
      hareRay.run,
      { ...hareRay.fight, matches: HERO.hareOnBeat - 1, activeAttributes: ['color', 'shape'], baseAttributes: ['color', 'shape'], board: rainbowBoard, foeHp: 99999, foeMaxHp: 99999 },
      [rainbowBoard[0], rainbowBoard[1], rainbowBoard[2]]
    );
    expect(hareRayRes.steps.filter(s => s.kind === 'laser').length).toBeGreaterThanOrEqual(HERO.hareSalvoReplays);

    const hareBlast = startLabFloor({
      ...createLabRunForFighter('March Hare', 5016),
      weapons: ['blast-powder'],
      relics: [],
    });
    const circleBoard = makeCleanBoard({
      0: { color: 'red', shape: 'oval', number: 1 },
      1: { color: 'red', shape: 'oval', number: 2 },
      2: { color: 'red', shape: 'oval', number: 3 },
    });
    const hareBlastRes = resolveLabMatch(
      hareBlast.run,
      { ...hareBlast.fight, matches: HERO.hareOnBeat - 1, activeAttributes: ['color', 'shape', 'number'], baseAttributes: ['color', 'shape', 'number'], board: circleBoard, foeHp: 99999, foeMaxHp: 99999 },
      [circleBoard[0], circleBoard[1], circleBoard[2]]
    );
    expect(hareBlastRes.steps.filter(s => s.kind === 'blast').length).toBeGreaterThanOrEqual(HERO.hareSalvoReplays);

    // 5. executioners-crown doubles xbowMarkedCritMultBonus ((2.0 + 1.25) * 2 = 6.5x)
    const xbRun: LabRunState = {
      ...base,
      weapons: ['crossbow-sight'],
      evolvedWeapons: ['crossbow-sight'],
      evolvedBranches: { 'crossbow-sight': 'A' },
      weaponSlots: [{ uid: 'xb', id: 'crossbow-sight', evolvedBranch: 'A' }],
      relics: ['executioners-crown'],
    };
    const xbStart = startLabFloor(xbRun);
    const xbBoard = makeCleanBoard({ 0: { marked: true, magnet: true } });
    const xbRes = resolveLabMatch(
      xbStart.run,
      { ...xbStart.fight, board: xbBoard, foeHp: 99999, foeMaxHp: 99999 },
      [xbBoard[0], xbBoard[1], xbBoard[2]]
    );
    expect(xbRes.steps[0].causeText).toContain('CRIT ×6.5!');

    // 6. Multi-source Replay splits credit between card:replay and relic:count-cadence
    const ccStart = startLabFloor({
      ...base,
      weapons: [],
      relics: ['count-cadence'],
      challengeProgress: { count_cadence: 2 },
    });
    const ccBoard = makeCleanBoard({
      0: { color: 'red', shape: 'oval', number: 3, retriggerCount: 1 },
      1: { color: 'green', shape: 'diamond', number: 3 },
      2: { color: 'purple', shape: 'squiggle', number: 3 },
    });
    const ccRes = resolveLabMatch(
      ccStart.run,
      {
        ...ccStart.fight,
        activeAttributes: ['color', 'shape', 'number'],
        baseAttributes: ['color', 'shape', 'number'],
        challengeProgress: { count_cadence: 2 },
        board: ccBoard,
        foeHp: 99999,
        foeMaxHp: 99999,
      },
      [ccBoard[0], ccBoard[1], ccBoard[2]]
    );
    expect(ccRes.steps.some(s => s.sourceRef === 'card:replay')).toBe(true);
    expect(ccRes.steps.some(s => s.sourceRef === 'relic:count-cadence' && s.damageDelta > 0)).toBe(true);

    // 7. harvest-scythe attaches tell StoryPart on greedy_chest and golden-goose:B harvests
    const hsStart = startLabFloor({
      ...base,
      weapons: ['greedy-chest', 'golden-goose'],
      evolvedWeapons: ['golden-goose'],
      evolvedBranches: { 'golden-goose': 'B' },
      relics: ['harvest-scythe'],
    });
    const hsBoard = makeCleanBoard({
      0: { orchardKind: 'greedy_chest', chest: 68, chestCoins: 6 },
      1: { orchardKind: 'golden_egg', orchardStacks: 2 },
    });
    const hsRes = resolveLabMatch(
      hsStart.run,
      { ...hsStart.fight, board: hsBoard, foeHp: 99999, foeMaxHp: 99999 },
      [hsBoard[0], hsBoard[1], hsBoard[2]]
    );
    const chestStep = hsRes.steps.find(s => s.sourceRef === 'weapon:greedy-chest');
    const gooseStep = hsRes.steps.find(s => s.sourceRef === 'weapon:golden-goose');
    expect(chestStep?.story?.boosts.some(b => b.ref === 'relic:harvest-scythe')).toBe(true);
    expect(gooseStep?.story?.boosts.some(b => b.ref === 'relic:harvest-scythe')).toBe(true);

    // 8. living-mountain mirrors Replay, Crit, Holo, and Echo!
    const lmStart = startLabFloor({
      ...base,
      weapons: [],
      relics: ['living-mountain'],
      slotPower: [40, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    });
    const lmBoard = makeCleanBoard({ 0: { retriggerCount: 1, holo: true } });
    const lmRes = resolveLabMatch(
      lmStart.run,
      { ...lmStart.fight, board: lmBoard, foeHp: 99999, foeMaxHp: 99999 },
      [lmBoard[0], lmBoard[1], lmBoard[2]]
    );
    expect(lmRes.steps.filter(s => s.sourceRef === 'relic:living-mountain')).toHaveLength(2);
    const lmEchoRes = resolveLabMatch(
      lmStart.run,
      { ...lmStart.fight, board: lmBoard, foeHp: 99999, foeMaxHp: 99999 },
      [lmBoard[0], lmBoard[1], lmBoard[2]],
      { isEcho: true }
    );
    expect(lmEchoRes.steps.some(s => s.sourceRef === 'relic:living-mountain')).toBe(true);

    // 9. wild-card:B does NOT double-dip wildJokerNextDouble on a wildMask Match!
    const wcRun: LabRunState = {
      ...base,
      weapons: ['wild-card'],
      evolvedWeapons: ['wild-card'],
      evolvedBranches: { 'wild-card': 'B' },
      relics: [],
    };
    const wcStart = startLabFloor(wcRun);
    const wcBoard = makeCleanBoard({ 0: { wildMask: { color: true } } });
    const wcRes = resolveLabMatch(
      wcStart.run,
      { ...wcStart.fight, board: wcBoard, foeHp: 99999, foeMaxHp: 99999, wildJokerNextDouble: true } as LabFightState,
      [wcBoard[0], wcBoard[1], wcBoard[2]]
    );
    expect(wcRes.steps[0].story?.boosts.some(b => b.ref === 'weapon:wild-card')).toBeFalsy();

    // 10. clone-mirror:B Lv 3 guarantees permanent deck duplication (4 copies at Lv 3) and ×3.1 damage on 3 identical cards
    const cmRun: LabRunState = {
      ...base,
      weapons: ['clone-mirror'],
      evolvedWeapons: ['clone-mirror'],
      evolvedBranches: { 'clone-mirror': 'B' },
      weaponSlots: [{ uid: 'w-cm', id: 'clone-mirror', evolvedBranch: 'B', level: 3 }],
      relics: [],
    };
    const cmStart = startLabFloor(cmRun);
    const cmDeckBefore = cmStart.run.deck?.length ?? 81;
    const cmBoard = makeCleanBoard({
      0: { color: 'red', shape: 'oval', number: 1, shading: 'solid' },
      1: { color: 'red', shape: 'oval', number: 1, shading: 'solid' },
      2: { color: 'red', shape: 'oval', number: 1, shading: 'solid', holo: true, bonusPoints: 12 },
    });
    const cmRes = resolveLabMatch(
      cmStart.run,
      { ...cmStart.fight, board: cmBoard, foeHp: 99999, foeMaxHp: 99999 },
      [cmBoard[0], cmBoard[1], cmBoard[2]]
    );
    const cmStep = cmRes.steps.find(s => s.sourceRef === 'weapon:clone-mirror');
    expect(cmStep?.causeText).toContain('4 permanent copies');
    expect((cmRes.run.deck?.length ?? 0) - cmDeckBefore).toBe(4);
    const cmAdded = (cmRes.run.deck ?? []).slice(cmDeckBefore);
    expect(cmAdded.every(c => c.holo === true && c.bonusPoints === 12)).toBe(true);
    expect(cmRes.steps[0].story?.boosts.some(b => b.ref === 'weapon:clone-mirror' && /×3\.1/.test(b.say))).toBe(true);

    // 11. craft-steel-2 canDuplicateShopOffer matches buyLabShopOffer at plain === 3
    const threePlainDeck: LabDeckCard[] = [
      { id: 'd1', shape: 'oval', color: 'red', number: 1, shading: 'solid' },
      { id: 'd2', shape: 'diamond', color: 'green', number: 2, shading: 'solid' },
      { id: 'd3', shape: 'squiggle', color: 'purple', number: 3, shading: 'solid' },
    ];
    expect(
      canDuplicateShopOffer(
        { ...base, deck: threePlainDeck, attrs: { ...base.attrs, nextRelicDuplicate: 1 } },
        { kind: 'craft', itemId: 'craft-steel-2', sold: false }
      )
    ).toBe(true);

    // 12. coupon-clip claimed from Treasure Chest discounts carried lockedShopOffers x0.9
    const ccChestRun: LabRunState = {
      ...base,
      floor: 3,
      phase: 'shop',
      lockedShopOffers: [{ id: 'lk', kind: 'relic', itemId: 'hot-spot', rarity: 2, price: 30, sold: false, locked: true }],
      pendingTreasure: {
        id: 't-cc',
        floor: 2,
        slotIndex: 4,
        peakRarity: 2,
        skipCoins: 20,
        choices: [{ id: 'ch-0', kind: 'relic', itemId: 'coupon-clip', rarity: 2 }],
      },
    };
    const claimed = claimLabTreasureChoice(ccChestRun, 0);
    const carriedOffer = claimed.run.shop?.offers.find(o => o.itemId === 'hot-spot');
    expect(carriedOffer?.price).toBe(27);

    // 13. clarity-lens folds x0.8 into baseDamageMult & damageParts without double-applying
    const clRun: LabRunState = { ...base, weapons: [], relics: ['clarity-lens'] };
    expect(computeLabLiveStats(clRun, null).baseDamageMult).toBeCloseTo(0.8, 4);
    expect(summarizeLabBuild(clRun).modifiers.some(m => m.id === 'dmg-dn' && m.value === '×0.8')).toBe(true);
    const clStart = startLabFloor(clRun);
    const clBoard = makeCleanBoard();
    const clRes = resolveLabMatch(
      clStart.run,
      { ...clStart.fight, activeAttributes: ['color', 'shape'], baseAttributes: ['color', 'shape'], board: clBoard, foeHp: 99999, foeMaxHp: 99999 },
      [clBoard[0], clBoard[1], clBoard[2]]
    );
    // Base 12 * 0.8 = 10 (not 12 * 0.64 = 8!)
    expect(clRes.totalDamage).toBe(10);

    // 14. dread-banner shows 0% (Boss floor) on Floor 6 in summarizeLabBuild
    const dbBossSummary = summarizeLabBuild({ ...base, floor: 6, relics: ['dread-banner'] });
    expect(dbBossSummary.modifiers.find(m => m.id === 'hidden-chest')?.value).toBe('0% (Boss floor)');

    // 15. count-cadence uses non-bunny pendulum-swing icon
    expect(LAB_RELIC_MAP.get('count-cadence')?.icon).toBe('delapouite/pendulum-swing');

    // 16. understudy:A parity + resolveLabCoopVfxSource + protocol parseWeaponSlots (v0.1.535 Lv 1–5)
    const usRun: LabRunState = {
      ...base,
      weapons: ['blast-powder', 'understudy', 'flint-spark'],
      evolvedWeapons: ['understudy'],
      evolvedBranches: { understudy: 'A' },
      weaponSlots: [
        { uid: 's0', id: 'blast-powder', level: 2 },
        { uid: 's1', id: 'understudy', evolvedBranch: 'A', level: 3 },
        { uid: 's2', id: 'flint-spark', level: 1 },
      ],
    };
    // At Lv 3, understudy:A copies each adjacent weapon twice (evoACopyCount[2] === 2)
    expect(getUnderstudyTargets(usRun)).toEqual(['blast-powder', 'blast-powder', 'flint-spark', 'flint-spark']);
    expect(understudyStatus(usRun, 1)?.text).toContain('Blast Powder');
    expect(understudyStatus(usRun, 1)?.text).toContain('Flint Spark');
    expect(resolveLabCoopVfxSource('weapon:rally-horn')).toBe('weapon:rally-horn');

    const parsedWire = parseClientMessage({
      type: 'SYNC_PLAYER_STATE',
      build: {
        fighter: 'Corgi',
        act: 1,
        floor: 3,
        hearts: 8,
        maxHearts: 8,
        coins: 50,
        startingHints: 3,
        weapons: ['understudy'],
        weaponLevels: { understudy: 3 },
        weaponSlots: [
          {
            uid: 's1',
            id: 'understudy',
            evolvedBranch: 'A',
            level: 3,
          },
        ],
      },
    });
    expect(parsedWire?.type).toBe('SYNC_PLAYER_STATE');
    if (parsedWire?.type === 'SYNC_PLAYER_STATE') {
      expect(parsedWire.build.weaponSlots?.[0]?.evolvedBranch).toBe('A');
      expect(parsedWire.build.weaponSlots?.[0]?.level).toBe(3);
    }
  });
});


describe('Round 6 Engine Truth Regressions', () => {
  const firstSet = (f: LabFightState) => findValidLabSets(f.board, f.activeAttributes)[0];
  const playN = (run: LabRunState, fight: LabFightState, n: number, see: (r: ReturnType<typeof resolveLabMatch>) => void) => {
    let r = run;
    let f: LabFightState = { ...fight, foeHp: 1e8, foeMaxHp: 1e8 };
    for (let i = 0; i < n && f.status === 'playing'; i++) {
      const set = firstSet(f);
      if (!set) break;
      const res = resolveLabMatch(r, f, set);
      see(res);
      r = res.run;
      f = { ...res.fight, foeHp: 1e8, foeMaxHp: 1e8 };
    }
  };

  it('P1 proximity-mine plants no dead Mines and reports no Marks under pure-optics-rig', () => {
    for (const branch of [null, 'A', 'B'] as const) {
      const base = createLabRunForFighter('Panda', 6101);
      const run: LabRunState = {
        ...base,
        weapons: ['proximity-mine'],
        weaponSlots: undefined,
        evolvedWeapons: branch ? ['proximity-mine'] : [],
        evolvedBranches: branch ? { 'proximity-mine': branch } : {},
        relics: ['pure-optics-rig'],
      };
      expect(computeLabLiveStats(run, null).marksCount).toBe(0);
      expect(hasMultiMarkSource(run)).toBe(false);
      const started = startLabFloor(run, { foeMaxHpOverride: 1e8 });
      expect(started.fight.board.some(c => c.stamps?.includes('powder'))).toBe(false);
      playN(started.run, started.fight, 4, res => {
        expect(res.fight.board.some(c => c.stamps?.includes('powder'))).toBe(false);
      });
      // Without the Rig, Mines still land.
      const live = startLabFloor({ ...run, relics: [] }, { foeMaxHpOverride: 1e8 });
      expect(live.fight.board.filter(isLabCardMarked).length).toBeGreaterThan(0);
    }
  });

  it('P1 Crystal locks never cover opening Mirror Splitter / Oil Canister cards on F2 and F6', () => {
    for (const [floor, slug] of [[2, 'dr-web-plunger'], [6, 'viceroy-quill-star']] as const) {
      for (let seed = 1; seed <= 12; seed++) {
        const made = createLabRunForFighter('Panda', 6200 + seed);
        const run: LabRunState = {
          ...made,
          floor,
          floorEnemySlugs: { ...made.floorEnemySlugs, [floor]: slug },
          selectedBossSlug: slug,
          weapons: ['mirror-splitter', 'oil-canister'],
          weaponSlots: undefined,
          evolvedWeapons: ['mirror-splitter', 'oil-canister'],
          evolvedBranches: { 'mirror-splitter': 'A', 'oil-canister': 'A' },
          relics: [],
        };
        const { fight } = startLabFloor(run, { foeMaxHpOverride: 1e8 });
        expect(fight.board.some(c => c.isCrystalLocked)).toBe(true);
        for (const c of fight.board) {
          if (!c.isCrystalLocked) continue;
          expect(Boolean(c.isMirrorSplitter)).toBe(false);
          expect(Boolean(c.stamps?.includes('oil'))).toBe(false);
        }
        // Oil slots only ever point at live (unlocked) Oil cards.
        for (const idx of fight.oiledSlots ?? []) expect(Boolean(fight.board[idx]?.isCrystalLocked)).toBe(false);
      }
    }
  });

  it('P1 Twin Seed marks both Twin partners and never pairs onto Orchard or Trait-Wild cards', () => {
    let sawPair = false;
    for (let seed = 1; seed <= 6; seed++) {
      const base = createLabRunForFighter('Panda', 6300 + seed);
      const run: LabRunState = {
        ...base,
        weapons: ['twin-seed', 'golden-goose'],
        weaponSlots: undefined,
        evolvedWeapons: ['twin-seed'],
        evolvedBranches: { 'twin-seed': 'A' },
        relics: [],
      };
      const started = startLabFloor(run, { foeMaxHpOverride: 1e8 });
      playN(started.run, started.fight, 8, res => {
        const board = res.fight.board;
        for (const c of board) {
          if (!c.twinOf) continue;
          expect(Boolean(c.orchardKind || c.goldenEgg)).toBe(false);
          expect(Boolean(c.wildMask && Object.values(c.wildMask).some(Boolean))).toBe(false);
          const partner = board.find(o => o.id === c.twinOf);
          if (partner) {
            sawPair = true;
            expect(Boolean(partner.twinOf)).toBe(true);
          }
        }
      });
    }
    expect(sawPair).toBe(true);
  });

  it('P1 Overvolt Coil bolts land after Phase-B AoE (Storm Battery Laser no longer wipes them)', () => {
    const base = createLabRunForFighter('Corgi', 6401);
    const ovalDeck = createInitialRunDeck(() => 0.37).map(c => ({ ...c, shape: 'oval' as const }));
    const run: LabRunState = { ...base, weapons: ['overvolt-coil'], weaponSlots: undefined, relics: ['storm-capacitor'], deck: ovalDeck };
    const st = startLabFloor(run, { foeMaxHpOverride: 1e8 });
    const board = [...st.fight.board];
    board[0] = mkCard('b0', 'squiggle', 'red');
    board[1] = mkCard('b1', 'squiggle', 'green');
    board[2] = mkCard('b2', 'squiggle', 'purple');
    const res = resolveLabMatch(st.run, { ...st.fight, board, activeAttributes: ['shape', 'color'], baseAttributes: ['shape', 'color'] }, [board[0], board[1], board[2]]);
    expect(res.steps.some(s => s.sourceRef === 'relic:storm-capacitor')).toBe(true);
    expect(res.fight.board.filter(c => c.shape === 'squiggle').length).toBeGreaterThanOrEqual(2);
    expect([0, 1, 2].filter(i => res.fight.board[i].shape === 'squiggle').length).toBeGreaterThanOrEqual(2);
  });

  it('P1 World Brush paints after Echoes (one color left) and never fires on a KO Match', () => {
    let painted = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const base = createLabRunForFighter('Panda', 6500 + seed);
      const run: LabRunState = {
        ...base,
        weapons: ['world-brush', 'echo-stone'],
        weaponSlots: undefined,
        evolvedWeapons: ['world-brush'],
        evolvedBranches: { 'world-brush': 'A' },
        relics: [],
        attrs: { ...base.attrs, bonusEchoPct: 100 },
      };
      const started = startLabFloor(run, { foeMaxHpOverride: 1e8 });
      if (!started.fight.activeAttributes.includes('color')) continue;
      playN(started.run, started.fight, 3, res => {
        if (!res.steps.some(s => s.sourceRef === 'weapon:world-brush' && /Painted/.test(s.causeText))) return;
        painted += 1;
        const colors = new Set(
          res.fight.board.filter(c => !c.isWild && !c.orchardKind && !c.goldenEgg && c.material !== 'steel' && !c.locked && !c.isCrystalLocked).map(c => c.color)
        );
        expect(colors.size).toBe(1);
        expect(res.steps.some(s => /Turned 0 cards/.test(s.causeText))).toBe(false);
      });
      // KO Match: the foe dies on the Match itself, so the brush must stay quiet.
      const ko = resolveLabMatch(started.run, { ...started.fight, foeHp: 1, foeMaxHp: 1 }, firstSet(started.fight));
      expect(ko.steps.some(s => s.sourceRef === 'weapon:world-brush')).toBe(false);
    }
    expect(painted).toBeGreaterThan(0);
  });

  it('P1 Wild Card refills never stamp Wilds on Steel cards', () => {
    for (const [branch, seed] of [[null, 6600], [null, 6601], [null, 6602], ['A', 6603], ['A', 6604]] as const) {
      const base = createLabRunForFighter('Panda', seed);
      const steelDeck = createInitialRunDeck(() => 0.41).map((c, i) => (i % 2 === 0 ? { ...c, material: 'steel' as const } : c));
      const run: LabRunState = {
        ...base,
        weapons: ['wild-card'],
        weaponSlots: [{ uid: 'w-wc', id: 'wild-card', ...(branch ? { evolvedBranch: branch } : {}), level: 5 }],
        evolvedWeapons: branch ? ['wild-card'] : [],
        evolvedBranches: branch ? { 'wild-card': branch } : {},
        relics: [],
        deck: steelDeck,
      };
      const started = startLabFloor(run, { foeMaxHpOverride: 1e8 });
      playN(started.run, started.fight, 20, res => {
        for (const c of res.fight.board) {
          if (c.material !== 'steel') continue;
          expect(Boolean(c.isWild)).toBe(false);
          expect(Boolean(c.wildMask && Object.values(c.wildMask).some(Boolean))).toBe(false);
        }
      });
    }
  });

  it('P1 Greedy Chest counts Iron Bamboo once: spawn, growth and payout all match the badge', () => {
    const base = createLabRunForFighter('Panda', 6700);
    const run: LabRunState = { ...base, weapons: ['greedy-chest'], weaponSlots: undefined, relics: ['iron-bamboo'] };
    const started = startLabFloor(run, { foeMaxHpOverride: 1e8 });
    const chest = started.fight.board.find(c => c.orchardKind === 'greedy_chest');
    expect(chest?.chest).toBe(WEAPON_UPGRADES['greedy-chest'].growDmg[0] * 2);
    expect(chest?.chestCoins).toBe(WEAPON_UPGRADES['greedy-chest'].growCoins[0] * 2);
  });

  it('P1 Plump Pig savings live in computeLabLiveStats so Money Cannon / Build Drawer include it', () => {
    const base = createLabRunForFighter('Plump Pig', 6800);
    const rich = { ...base, coins: 300, relics: [] as string[] };
    const stats = computeLabLiveStats(rich, null);
    const pigPct = Math.floor(300 / HERO.pigCoinsPerPct);
    expect(stats.baseDamageMult).toBeCloseTo(1 + pigPct * 0.01, 5);
    expect(stats.damageParts.some(p => p.ref === 'fighter:Plump Pig')).toBe(true);
    expect(computeLabLiveStats({ ...rich, coins: 0 }, null).baseDamageMult).toBe(1);
  });

  it('P1 Phoenix wipe keeps deck identity, updates the Corgi Golden Ball id, and respects the Boss Phase-2 floor', () => {
    const base = createLabRunForFighter('Corgi', 6900);
    const st = startLabFloor({ ...base, hearts: 1, weapons: [], weaponSlots: undefined, relics: ['phoenix-feather'] }, { foeMaxHpOverride: 500 });
    const res = applyLabMistake(st.run, { ...st.fight, shields: 0 });
    expect(res.phoenixSaved).toBe(true);
    for (const c of res.fight.board as LabBoardCard[]) {
      if (c.ephemeral) continue;
      expect(typeof c.deckCardId).toBe('string');
    }
    const ballIdx = res.fight.board.findIndex(c => c.isGoldenBall);
    if (ballIdx >= 0) {
      expect(res.fight.goldenBallSlot).toBe(ballIdx);
      expect(res.fight.goldenBallCardId).toBe(res.fight.board[ballIdx].id);
    }

    // Peak Boss still in Phase 1: the wipe cannot push HP below the Phase-2 floor.
    const made = createLabRunForFighter('Panda', 6901);
    const bossRun: LabRunState = {
      ...made,
      floor: 6,
      hearts: 1,
      weapons: [],
      weaponSlots: undefined,
      relics: ['phoenix-feather'],
      floorEnemySlugs: { ...made.floorEnemySlugs, 6: 'viceroy-quill-star' },
      selectedBossSlug: 'viceroy-quill-star',
    };
    const boss = startLabFloor(bossRun, { foeMaxHpOverride: 100 });
    if (boss.fight.enemy.isBoss && boss.fight.enemy.shiftAtHpPct !== undefined && boss.fight.enemy.shiftTraits) {
      const floorHp = Math.max(1, Math.floor(100 * Math.min(boss.fight.enemy.shiftAtHpPct, 0.5)));
      const hit = applyLabMistake(boss.run, { ...boss.fight, shields: 0, foeHp: 100, foeMaxHp: 100 });
      expect(hit.phoenixSaved).toBe(true);
      expect(hit.fight.foeHp).toBeGreaterThanOrEqual(floorHp);
      expect(hit.fight.status).not.toBe('won');
    }
  });

  it('P1 Floor-3 Signature slot never forces a relic that Pure Optics Rig makes dead', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const base = createLabRunForFighter('Ember Tiger', 7000 + seed);
      const shop = generateLabShop({ ...base, floor: 3, coins: 200, relics: ['pure-optics-rig'] }, 0).run.shop!;
      expect(shop.offers.some(o => o.signature && o.itemId === 'eternal-flame')).toBe(false);
    }
  });

  it('P1 Duplicator Mirror on Repaint paints the second batch the SAME color', () => {
    const base = createLabRunForFighter('Corgi', 7100);
    const deck = createInitialRunDeck(() => 0.53);
    const shopRun = generateLabShop({ ...base, floor: 3, coins: 200, deck, attrs: { ...base.attrs, nextRelicDuplicate: 1 } }, 0).run;
    const withOffer: LabRunState = {
      ...shopRun,
      shop: { ...shopRun.shop!, offers: [{ id: 'rp-0', kind: 'craft', itemId: 'craft-repaint-8', rarity: 2, price: 10, sold: false }] },
    };
    const before = new Map((withOffer.deck ?? []).map(c => [c.id, c.color]));
    const after = buyLabShopOffer(withOffer, 0);
    const changed = (after.deck ?? []).filter(c => before.has(c.id) && before.get(c.id) !== c.color);
    expect(changed.length).toBeGreaterThan(8);
    expect(new Set(changed.map(c => c.color)).size).toBe(1);
    expect(after.attrs.nextRelicDuplicate).toBe(0);
  });

  it('P2 hasNonBlastStickyPayoff counts Double-Dip Sap, Storm Battery doubles All-Bolt effects, and Avalanche Peak stacks', () => {
    const base = createLabRunForFighter('Corgi', 7200);
    expect(hasNonBlastStickyPayoff({ ...base, relics: ['pure-optics-rig', 'double-dip-sap'] })).toBe(true);
    expect(computeLabLiveStats({ ...base, relics: ['storm-capacitor'] }, null).boltEffectMult).toBe(2);
    expect(
      computeLabLiveStats({ ...base, weapons: ['rally-horn'], evolvedWeapons: ['rally-horn'], evolvedBranches: { 'rally-horn': 'B' }, relics: ['storm-capacitor'] }, null).boltEffectMult
    ).toBe(4);
  });
});

describe('Round 7 Engine, AutoBuy, Deck, Enemy, BigBrain & Story Truth Fixes', () => {
  it('P0 Phoenix Feather triggers Mid-Fight Trait Shift when reactive wipe crosses shiftAtHpPct, collects Hidden Chest, and applies Silver Bullet', () => {
    const made = createLabRunForFighter('Panda', 7701);
    const bossRun: LabRunState = {
      ...made,
      floor: 6,
      hearts: 1,
      weapons: [],
      weaponSlots: undefined,
      relics: ['phoenix-feather', 'silver-bullet'],
      floorEnemySlugs: { ...made.floorEnemySlugs, 6: 'viceroy-quill-star' },
      selectedBossSlug: 'viceroy-quill-star',
    };
    const boss = startLabFloor(bossRun, { foeMaxHpOverride: 100 });
    expect(boss.fight.enemy.isBoss).toBe(true);
    expect(boss.fight.enemy.shiftAtHpPct).toBeDefined();
    expect(boss.fight.enemy.shiftTraits).toBeDefined();

    // Place a Hidden Chest on a wipeable slot to verify reactive Phoenix wipe collects it too!
    const chestBoard = makeCleanBoard();
    const hit = applyLabMistake(boss.run, {
      ...boss.fight,
      board: chestBoard,
      shields: 0,
      foeHp: 100,
      foeMaxHp: 100,
      hiddenChestSlot: 0,
      hiddenChestFound: false,
    });
    expect(hit.phoenixSaved).toBe(true);
    expect(hit.fight.traitShifted).toBe(true);
    expect(hit.fight.lastChain.some(s => s.sourceRef === 'card:traits')).toBe(true);
    expect(hit.fight.hiddenChestFound).toBe(true);
    expect(hit.fight.hiddenChestSlot).toBeNull();
    expect(hit.run.pendingTreasure).not.toBeNull();
    const chestStep = hit.fight.lastChain.find(s => s.sourceName === 'Hidden Treasure!');
    expect(chestStep?.icon).toBe('lorc/locked-chest');

    // Silver Bullet increases reactive Phoenix wipe damage vs Boss and reduces it vs regular foe
    const regularBase = createLabRunForFighter('Corgi', 7702);
    const regClean = startLabFloor({ ...regularBase, floor: 1, hearts: 1, weapons: [], weaponSlots: undefined, relics: ['phoenix-feather'] }, { foeMaxHpOverride: 99999 });
    const regSB = startLabFloor({ ...regularBase, floor: 1, hearts: 1, weapons: [], weaponSlots: undefined, relics: ['phoenix-feather', 'silver-bullet'] }, { foeMaxHpOverride: 99999 });
    const wipeNoSB = applyLabMistake(regClean.run, { ...regClean.fight, board: makeCleanBoard(), shields: 0 });
    const wipeWithSB = applyLabMistake(regSB.run, { ...regSB.fight, board: makeCleanBoard(), shields: 0 });
    expect(wipeWithSB.fight.damageDealt).toBeLessThan(wipeNoSB.fight.damageDealt);
  });

  it('P0 Locked/Frozen Mines never count as Marks, never detonate under union-chain-crater, never starve replenishment, and Frost/Crystal protect stamps & wilds', () => {
    const lockedMine = mkCard('lm', 'oval', 'red', 1, 'solid', { stamps: ['powder'], frozen: 2 });
    const liveMine = mkCard('ok', 'oval', 'red', 1, 'solid', { stamps: ['powder'] });
    expect(isLabCardMarked(lockedMine)).toBe(false);
    expect(isLabCardMarked(liveMine)).toBe(true);

    // Chain Crater must NOT detonate a locked Mine
    const base = createLabRunForFighter('Corgi', 7703);
    const st = startLabFloor(
      { ...base, weapons: ['blast-powder'], relics: ['union-chain-crater'] },
      { foeMaxHpOverride: 99999 }
    );
    const b = makeCleanBoard({
      0: { shape: 'oval', color: 'red', number: 1 },
      1: { shape: 'oval', color: 'green', number: 2 },
      2: { shape: 'oval', color: 'purple', number: 3 },
      5: { stamps: ['powder'], locked: true, isCrystalLocked: true, crystalHitsLeft: 3 },
    });
    const res = resolveLabMatch(
      st.run,
      { ...st.fight, board: b, activeAttributes: ['shape', 'color'], baseAttributes: ['shape', 'color'] },
      [b[0], b[1], b[2]]
    );
    // Locked Mine must NOT detonate (`damageDelta > 0`), while Phase-E still plants a fresh live Mine!
    expect(res.steps.some(s => s.sourceRef === 'relic:union-chain-crater' && s.damageDelta > 0)).toBe(false);
    expect(res.steps.some(s => s.sourceRef === 'relic:union-chain-crater' && s.causeText.includes('Planted 1 fresh Mine'))).toBe(true);

    // Frost Locker skips cards with powder/prism/retrigger/isWild/wildMask
    const frostBoard = makeCleanBoard({
      0: { stamps: ['powder'] },
      1: { stamps: ['prism'] },
      2: { retriggerCount: 1 },
      3: { isWild: true },
      4: { wildMask: { color: true } },
    });
    const frostEnemy = { ...st.fight.enemy, abilityId: 'frost_locker' as const };
    const frostRt = createEnemyRuntimeState(frostEnemy, 'challenging');
    frostRt.activeAbilities = ['frost_locker'];
    frostRt.lastFrostAtMs = 0;
    const frostTick = tickEnemyAbilities(
      { ...st.fight, enemy: frostEnemy, enemyRuntime: frostRt, board: frostBoard, activeAttributes: ['shape', 'color'], baseAttributes: ['shape', 'color'] },
      30_000,
      'challenging',
      'Corgi',
      () => 0.01
    );
    for (const protectedIdx of [0, 1, 2, 3, 4]) {
      expect(frostTick.fight.board[protectedIdx].frozen ?? 0).toBe(0);
    }
  });

  it('P1 LAB_MAX_SHIELDS = 8 preserved in runSave.sanitizeLabRun and applyCoopLabGift', () => {
    const base = createLabRunForFighter('Corgi', 7704);
    const st = startLabFloor({ ...base, weapons: ['aegis-ward'] }, { foeMaxHpOverride: 9999 });
    const with8: LabFightState = { ...st.fight, shields: LAB_MAX_SHIELDS };
    const sanitized = sanitizeLabRun({ v: 1, run: st.run, fight: with8 });
    expect(sanitized?.fight?.shields).toBe(LAB_MAX_SHIELDS);

    const with6: LabFightState = { ...st.fight, shields: 6 };
    const giftedCleanse = applyCoopLabGift(st.run, with6, 'cleanse');
    expect(giftedCleanse.fight.shields).toBe(7);
    const giftedHealOver = applyCoopLabGift({ ...st.run, hearts: st.run.maxHearts }, giftedCleanse.fight, 'heal');
    expect(giftedHealOver.fight.shields).toBe(LAB_MAX_SHIELDS);
  });

  it('P1 Phase-E deferrals: chaos-shard:A Lv 5, mirror-splitter:B KO guard, pinata:A lock/KO guard, shrapnel-loom + falling-tiles, mark-spread/twin-mint/promoted relics', () => {
    const base = createLabRunForFighter('Corgi', 7705);

    // chaos-shard:A Lv 5 (12 bounce hits clears all 12 cards) STILL produces Holo cards in Phase E!
    const csRun: LabRunState = {
      ...base,
      weapons: ['chaos-shard'],
      evolvedWeapons: ['chaos-shard'],
      evolvedBranches: { 'chaos-shard': 'A' },
      weaponSlots: [{ uid: 'w-cs', id: 'chaos-shard', evolvedBranch: 'A', level: 5 }],
      relics: [],
      attrs: { ...base.attrs, bonusRicochetPct: 200 },
    };
    const csStart = startLabFloor(csRun, { foeMaxHpOverride: 99999 });
    const csBoard = makeCleanBoard();
    const csRes = resolveLabMatch(
      csStart.run,
      { ...csStart.fight, board: csBoard, activeAttributes: ['shape', 'color'], baseAttributes: ['shape', 'color'] },
      [csBoard[0], csBoard[1], csBoard[2]]
    );
    expect(csRes.fight.board.filter(c => c.holo).length).toBeGreaterThanOrEqual(1);
    expect(csRes.steps.some(s => s.sourceRef === 'weapon:chaos-shard' && s.kind === 'holo')).toBe(true);

    // mirror-splitter:B emits ZERO phantom Holo steps on KO
    const msRun: LabRunState = {
      ...base,
      weapons: ['mirror-splitter', 'prismatic-ray'],
      evolvedWeapons: ['mirror-splitter'],
      evolvedBranches: { 'mirror-splitter': 'B' },
      weaponSlots: [
        { uid: 'w-ms', id: 'mirror-splitter', evolvedBranch: 'B', level: 3 },
        { uid: 'w-pr', id: 'prismatic-ray', level: 1 },
      ],
      relics: [],
      attrs: { ...base.attrs, bonusLaserPct: 200 },
    };
    const msStart = startLabFloor(msRun, { foeMaxHpOverride: 1 });
    const msBoard = makeCleanBoard({ 1: { isMirrorSplitter: true } });
    const msRes = resolveLabMatch(
      msStart.run,
      { ...msStart.fight, board: msBoard, activeAttributes: ['shape', 'color'], baseAttributes: ['shape', 'color'] },
      [msBoard[0], msBoard[1], msBoard[2]]
    );
    expect(msRes.foeDefeated).toBe(true);
    expect(msRes.steps.some(s => s.sourceRef === 'weapon:mirror-splitter' && s.kind === 'holo')).toBe(false);

    // pinata:A skips Crystal-locked neighbors and does not announce Holo on KO
    const pinRun: LabRunState = {
      ...base,
      weapons: ['pinata'],
      evolvedWeapons: ['pinata'],
      evolvedBranches: { pinata: 'A' },
      weaponSlots: [{ uid: 'w-pin', id: 'pinata', evolvedBranch: 'A', level: 1 }],
      relics: [],
    };
    const pinStart = startLabFloor(pinRun, { foeMaxHpOverride: 99999 });
    const pinBoard = makeCleanBoard({
      1: { bounty: 200, stickyCharges: 1, health: 1 },
      4: { isCrystalLocked: true, locked: true, crystalHitsLeft: 3, holo: false },
    });
    const pinRes = resolveLabMatch(
      pinStart.run,
      { ...pinStart.fight, board: pinBoard, activeAttributes: ['shape', 'color'], baseAttributes: ['shape', 'color'] },
      [pinBoard[0], pinBoard[1], pinBoard[2]]
    );
    expect(pinRes.fight.board[4].holo).toBeFalsy();
    const pinHoloStep = pinRes.steps.find(s => s.sourceRef === 'weapon:pinata' && s.kind === 'holo');
    expect(pinHoloStep).toBeDefined();
    expect(pinHoloStep?.affectedSlots).not.toContain(4);

    // union-painted-pinata never emits "0 Holo!" when all cards are already Holo
    const ppStart = startLabFloor(
      { ...base, weapons: [], weaponSlots: undefined, relics: ['union-painted-pinata'] },
      { foeMaxHpOverride: 99999 }
    );
    const allHoloBoard = makeCleanBoard(
      Object.fromEntries(Array.from({ length: 12 }, (_, i) => [i, { holo: true, ...(i === 0 ? { stickyCharges: 1, health: 1 } : {}) }]))
    );
    const ppRes = resolveLabMatch(
      ppStart.run,
      { ...ppStart.fight, board: allHoloBoard, activeAttributes: ['shape', 'color'], baseAttributes: ['shape', 'color'] },
      [allHoloBoard[0], allHoloBoard[1], allHoloBoard[2]]
    );
    for (const s of ppRes.steps) {
      expect(s.causeText).not.toContain('0 card');
      expect(s.badge).not.toBe('0 Holo!');
    }
  });

  it('P1 Paint Roller Lv 5 spills past orthogonal neighbors, Keen Dagger:A scales Crit overflow > 200%, and Understudy slot 0 / world-brush / :B status', () => {
    const base = createLabRunForFighter('Corgi', 7706);

    // Paint Roller:A Lv 5 paints 10 cards on a 12-card board (spilling beyond orthogonal neighbors) and prioritizes !holo
    const prRun: LabRunState = {
      ...base,
      weapons: ['paint-roller'],
      evolvedWeapons: ['paint-roller'],
      evolvedBranches: { 'paint-roller': 'A' },
      weaponSlots: [{ uid: 'w-pr', id: 'paint-roller', evolvedBranch: 'A', level: 5 }],
      relics: [],
    };
    const prStart = startLabFloor(prRun, { foeMaxHpOverride: 99999 });
    const prBoard = makeCleanBoard({ 3: { holo: true }, 4: { holo: true } });
    const prRes = resolveLabMatch(
      prStart.run,
      { ...prStart.fight, board: prBoard, activeAttributes: ['shape', 'color'], baseAttributes: ['shape', 'color'] },
      [prBoard[0], prBoard[1], prBoard[2]]
    );
    const prStep = prRes.steps.find(s => s.sourceRef === 'weapon:paint-roller');
    expect(prStep?.affectedSlots.length).toBe(10);
    expect(prStep?.causeText).toContain('6 Holo');

    // Keen Dagger:A + Iron Bamboo: Lv 5 (480% Crit) > Lv 4 (330% Crit) > Lv 3 (240% Crit)
    const dmgAtLv = (lv: 3 | 4 | 5) => {
      const kdRun: LabRunState = {
        ...base,
        weapons: ['keen-dagger'],
        evolvedWeapons: ['keen-dagger'],
        evolvedBranches: { 'keen-dagger': 'A' },
        weaponSlots: [{ uid: 'w-kd', id: 'keen-dagger', evolvedBranch: 'A', level: lv }],
        relics: ['iron-bamboo'],
      };
      const kdStart = startLabFloor(kdRun, { foeMaxHpOverride: 99999 });
      const b = makeCleanBoard();
      const res = resolveLabMatch(
        kdStart.run,
        { ...kdStart.fight, board: b, activeAttributes: ['shape', 'color'], baseAttributes: ['shape', 'color'] },
        [b[0], b[1], b[2]]
      );
      return res.steps[0].damageDelta;
    };
    expect(dmgAtLv(5)).toBeGreaterThan(dmgAtLv(4));
    expect(dmgAtLv(4)).toBeGreaterThan(dmgAtLv(3));

    // Understudy Base in slot 0 deals 0 flat bonus damage
    const uSlot0: LabRunState = {
      ...base,
      weapons: ['understudy'],
      weaponSlots: [{ uid: 'u0', id: 'understudy', level: 5 }],
      relics: [],
    };
    const uStart = startLabFloor(uSlot0, { foeMaxHpOverride: 99999 });
    const uBoard = makeCleanBoard();
    const uRes = resolveLabMatch(
      uStart.run,
      { ...uStart.fight, board: uBoard, activeAttributes: ['shape', 'color'], baseAttributes: ['shape', 'color'] },
      [uBoard[0], uBoard[1], uBoard[2]]
    );
    expect(uRes.steps[0].story?.boosts.some(b => b.ref === 'weapon:understudy')).toBeFalsy();

    // Understudy:B status uses unified "← COPIES ..." (not off-by-one "← FIRES ... ×(times+1)")
    const uB: LabRunState = {
      ...base,
      weapons: ['world-brush', 'understudy'],
      evolvedWeapons: ['understudy'],
      evolvedBranches: { understudy: 'B' },
      weaponSlots: [
        { uid: 'w0', id: 'world-brush', level: 1 },
        { uid: 'w1', id: 'understudy', evolvedBranch: 'B', level: 1 },
      ],
      relics: [],
    };
    expect(understudyStatus(uB)?.text).toBe('← COPIES World Brush ×2');

    // Understudy copying World Brush receives damage credit on alternating Matches!
    const wbRun: LabRunState = {
      ...base,
      weapons: ['world-brush', 'understudy'],
      weaponSlots: [
        { uid: 'w0', id: 'world-brush', level: 5 },
        { uid: 'w1', id: 'understudy', level: 1 },
      ],
      relics: [],
    };
    const wbStart = startLabFloor(wbRun, { foeMaxHpOverride: 99999 });
    let understudyCredit = 0;
    let curR = wbStart.run;
    let curF = { ...wbStart.fight, activeAttributes: ['shape', 'color'] as LabFightState['activeAttributes'], baseAttributes: ['shape', 'color'] as LabFightState['baseAttributes'] };
    for (let m = 0; m < 8; m++) {
      const b = makeCleanBoard();
      const res = resolveLabMatch(curR, { ...curF, board: b }, [b[0], b[1], b[2]]);
      understudyCredit += res.fight.sourceDamage['weapon:understudy'] ?? 0;
      curR = res.run;
      curF = res.fight;
    }
    expect(understudyCredit).toBeGreaterThan(0);
  });

  it('P1 Wild Card + Twin Joker preserves Full Wilds, Crossbow:B uses evolved name, and Echo setPrices/setParts include Panda, Platypus & Silver Bullet', () => {
    const base = createLabRunForFighter('Corgi', 7707);

    // Crossbow Sight:B uses evolved name "Piercing Bolt" in causeText
    const xbRun: LabRunState = {
      ...base,
      weapons: ['crossbow-sight'],
      evolvedWeapons: ['crossbow-sight'],
      evolvedBranches: { 'crossbow-sight': 'B' },
      weaponSlots: [{ uid: 'w-xb', id: 'crossbow-sight', evolvedBranch: 'B', level: 1 }],
      relics: [],
    };
    const xbStart = startLabFloor(xbRun, { foeMaxHpOverride: 99999 });
    const xbBoard = makeCleanBoard({ 0: { marked: true, magnet: true } });
    const xbRes = resolveLabMatch(
      xbStart.run,
      { ...xbStart.fight, board: xbBoard, activeAttributes: ['shape', 'color'], baseAttributes: ['shape', 'color'] },
      [xbBoard[0], xbBoard[1], xbBoard[2]]
    );
    const xbStep = xbRes.steps.find(s => s.sourceRef === 'weapon:crossbow-sight');
    expect(xbStep?.sourceName).toBe('Piercing Bolt');
    expect(xbStep?.causeText).not.toContain('Crossbow Sight');

    // Panda ×2.6 is in computeLabLiveStats().baseDamageMult & damageParts
    const pandaRun = { ...createLabRunForFighter('Panda', 7708), weapons: [], weaponSlots: undefined, relics: [] as string[] };
    const pandaStats = computeLabLiveStats(pandaRun, null);
    expect(pandaStats.baseDamageMult).toBeCloseTo(HERO.pandaAllDmgMult, 5);
    expect(pandaStats.damageParts.some(p => p.ref === 'fighter:Panda')).toBe(true);

    // Echo setParts includes Crafty Platypus, Silver Bullet, and re-evaluated rainbow setPrices
    const platRun: LabRunState = {
      ...createLabRunForFighter('Crafty Platypus', 7709),
      floor: 3,
      weapons: ['echo-stone'],
      weaponSlots: [{ uid: 'w-e', id: 'echo-stone', level: 1 }],
      relics: ['silver-bullet', 'mirror-echo'],
      attrs: { ...createLabRunForFighter('Crafty Platypus', 7709).attrs, bonusEchoPct: 100 },
    };
    const platStart = startLabFloor(platRun, { foeMaxHpOverride: 99999 });
    const pBoard = makeCleanBoard();
    const pRes = resolveLabMatch(
      platStart.run,
      { ...platStart.fight, board: pBoard, activeAttributes: ['shape', 'color'], baseAttributes: ['shape', 'color'] },
      [pBoard[0], pBoard[1], pBoard[2]]
    );
    const echoMatchStep = pRes.steps.find(s => s.kind === 'echo' && s.story);
    if (echoMatchStep?.story) {
      expect(echoMatchStep.story.boosts.some(b => b.ref === 'fighter:Crafty Platypus')).toBe(true);
      expect(echoMatchStep.story.boosts.some(b => b.ref === 'relic:silver-bullet')).toBe(true);
    }

    // Wild Card Base + union-twin-joker still generates Full Wilds on refill (not hijacked into wildMask!)
    let sawFullWild = false;
    for (let seed = 1; seed <= 30 && !sawFullWild; seed++) {
      const wcRun: LabRunState = {
        ...createLabRunForFighter('Corgi', 7710 + seed),
        weapons: ['wild-card'],
        weaponSlots: [{ uid: 'w-wc', id: 'wild-card', level: 5 }],
        relics: ['union-twin-joker'],
      };
      const st = startLabFloor(wcRun, { foeMaxHpOverride: 99999 });
      const b = makeCleanBoard();
      const res = resolveLabMatch(
        st.run,
        { ...st.fight, board: b, activeAttributes: ['shape', 'color'], baseAttributes: ['shape', 'color'] },
        [b[0], b[1], b[2]]
      );
      if (res.fight.board.some(c => Boolean(c.isWild))) sawFullWild = true;
    }
    expect(sawFullWild).toBe(true);

    // Corgi Golden Ball stays conserved on a matchable non-Steel non-Orchard slot after tickLabFightEnemy
    const corgiTickStart = startLabFloor(createLabRunForFighter('Corgi', 7725), { foeMaxHpOverride: 99999 });
    const corgiNoBallBoard = corgiTickStart.fight.board.map(c => ({ ...c, isGoldenBall: false }));
    const corgiTicked = tickLabFightEnemy(
      { ...corgiTickStart.fight, board: corgiNoBallBoard, goldenBallSlot: null, goldenBallCardId: null },
      corgiTickStart.run,
      1000
    );
    const liveBallIdx = corgiTicked.fight.board.findIndex(c => Boolean(c.isGoldenBall));
    expect(liveBallIdx).toBeGreaterThanOrEqual(0);
    expect(corgiTicked.fight.board[liveBallIdx].material).not.toBe('steel');
  });

  it('P1 Promoted relics: frostbite-shiv dedicated attr unhalved on mistake, ironwood-grove doubles greedy-chest:B, crushed-bulwark before bulwark-anvil, prism-veil coins/4T guard, double-dip-sap mid-fight solvency', () => {
    const base = createLabRunForFighter('Corgi', 7740);

    // union-frostbite-shiv uses frostbiteShivDmg and is NEVER halved on mistakes
    const fsRun: LabRunState = {
      ...base,
      weapons: ['snowball', 'keen-dagger'],
      relics: ['union-frostbite-shiv'],
      attrs: { ...base.attrs, bonusCritPct: 100, snowballDmg: 40, frostbiteShivDmg: 24 },
    };
    const fsStart = startLabFloor(fsRun, { foeMaxHpOverride: 99999 });
    const afterMistake = applyLabMistake(fsStart.run, { ...fsStart.fight, shields: 0 });
    expect(afterMistake.run.attrs.snowballDmg).toBe(20);
    expect(afterMistake.run.attrs.frostbiteShivDmg).toBe(24);
    expect(summarizeLabBuild(afterMistake.run, afterMistake.fight).modifiers.some(m => m.id === 'frostbite-shiv-dmg')).toBe(true);
    expect(summarizeLabBuild(afterMistake.run, afterMistake.fight).modifiers.some(m => m.id === 'snowball-dmg')).toBe(true);

    // union-ironwood-grove doubles greedy-chest:B on reused spots
    const igRun: LabRunState = {
      ...base,
      weapons: ['greedy-chest'],
      evolvedWeapons: ['greedy-chest'],
      evolvedBranches: { 'greedy-chest': 'B' },
      weaponSlots: [{ uid: 'w-gc', id: 'greedy-chest', evolvedBranch: 'B', level: 1 }],
      relics: ['union-ironwood-grove'],
    };
    const igStart = startLabFloor(igRun, { foeMaxHpOverride: 99999 });
    const igBoard = makeCleanBoard({
      6: { orchardKind: 'greedy_chest', chest: 100, chestCoins: 10, orchardStacks: 0 },
    });
    const igRes = resolveLabMatch(
      igStart.run,
      { ...igStart.fight, board: igBoard, lastMatchedSlots: [0, 1, 2], activeAttributes: ['shape', 'color'], baseAttributes: ['shape', 'color'] },
      [igBoard[0], igBoard[1], igBoard[2]]
    );
    // Normal growth doubles 100 -> 200, Ironwood Grove doubles 200 -> 400!
    expect(igRes.fight.board[6].chest).toBe(400);

    // union-crushed-bulwark grants Match #3 Shield BEFORE union-bulwark-anvil
    const cbRun: LabRunState = {
      ...base,
      weapons: [],
      weaponSlots: undefined,
      relics: ['union-crushed-bulwark', 'union-bulwark-anvil'],
    };
    const cbStart = startLabFloor(cbRun, { foeMaxHpOverride: 99999 });
    const cbBoard = makeCleanBoard();
    const cbRes = resolveLabMatch(
      cbStart.run,
      { ...cbStart.fight, board: cbBoard, matches: 2, shields: 0, slotPower: new Array(18).fill(0), activeAttributes: ['shape', 'color'], baseAttributes: ['shape', 'color'] },
      [cbBoard[0], cbBoard[1], cbBoard[2]]
    );
    expect(cbRes.fight.shields).toBe(1);
    expect(cbRes.steps.some(s => s.sourceRef === 'relic:union-bulwark-anvil')).toBe(true);
    expect(cbRes.fight.slotPower[0]).toBe(5);

    // prism-veil credits sourceCoins['relic:prism-veil'] & sourceTriggers['relic:prism-veil']
    const pvStart = startLabFloor({ ...base, weapons: [], weaponSlots: undefined, relics: ['prism-veil'] }, { foeMaxHpOverride: 99999 });
    const pvBoard = makeCleanBoard();
    const pvRes = resolveLabMatch(
      pvStart.run,
      { ...pvStart.fight, board: pvBoard, activeAttributes: ['shape', 'color'], baseAttributes: ['shape', 'color'] },
      [pvBoard[0], pvBoard[1], pvBoard[2]]
    );
    expect(pvRes.fight.sourceCoins['relic:prism-veil']).toBeGreaterThan(0);
    expect(pvRes.fight.sourceTriggers['relic:prism-veil']).toBeGreaterThan(0);

    // Silver Bullet shows green Elites & Bosses multiplier in summarizeLabBuild
    const sbSummary = summarizeLabBuild({ ...base, relics: ['silver-bullet'] }, null);
    expect(sbSummary.modifiers.some(m => m.id === 'boss-hunter-up' && m.tone === 'good')).toBe(true);

    // Double-Dip Sap applies +sapBonus to mid-fight solvency-swapped Sticky cards without double-adding on startLabFloor
    const stickyDeck = createInitialRunDeck(() => 0.42).map(c => ({ ...c, stickyCharges: 2, stamps: ['sticky' as const] }));
    const sapRun: LabRunState = { ...base, weapons: [], weaponSlots: undefined, relics: ['double-dip-sap'], deck: stickyDeck };
    const sapStart = startLabFloor(sapRun, { foeMaxHpOverride: 99999 });
    // Opening board sticky cards should be 2 + 1 = 3 (NOT 4!)
    expect(sapStart.fight.board.every(c => c.stickyCharges === 3)).toBe(true);
    // Force a mid-fight solvency swap by putting an unsolvable non-sticky board
    const unsolvable: LabBoardCard[] = [
      mkCard('u0', 'oval', 'red', 1),
      mkCard('u1', 'oval', 'green', 1),
      mkCard('u2', 'diamond', 'red', 1),
      mkCard('u3', 'diamond', 'green', 1),
    ];
    const midFight: LabFightState = {
      ...sapStart.fight,
      board: unsolvable,
      activeAttributes: ['shape', 'color'],
      baseAttributes: ['shape', 'color'],
    };
    const finalized = finalizeLabBoardState(midFight, sapStart.run, () => 0.5);
    const swappedSticky = finalized.fight.board.filter(c => (c.stickyCharges ?? 0) > 0);
    expect(swappedSticky.length).toBeGreaterThan(0);
    for (const sc of swappedSticky) {
      expect(sc.stickyCharges).toBe(3);
    }
  });

  it('P1 Shop / Auto-Buy / Craft gating: Pure Optics dead crafts, owned weapon upgrades bypass price_clash/shrink, Duplicator Mirror Lv 3->5 capstone, Bone Dice multi-stack & free-roll cap, Big Brain hitNext-before-breather & Trap #2 fallback', () => {
    const base = createLabRunForFighter('Corgi', 7750);

    // Pure Optics blocks craft-oil-3 / craft-powder-3 across ALL predicates
    const poRun: LabRunState = {
      ...base,
      fighter: 'Orange Tabby',
      bloodShopHearts: true,
      maxHearts: 9,
      hearts: 9,
      coins: 200,
      relics: ['pure-optics-rig'],
      attrs: { ...base.attrs, nextRelicDuplicate: 1 },
      shop: {
        offers: [{ id: 'co', kind: 'craft', itemId: 'craft-oil-3', rarity: 2, price: 20, sold: false }],
        rarityOdds: [60, 30, 10, 0],
        rerollCost: 5,
        rerolls: 0,
        freeRerollsLeft: 0,
        slotForgeCount: 0,
        linkForgeCount: 0,
      },
    };
    expect(canDuplicateShopOffer(poRun, poRun.shop!.offers[0])).toBe(false);
    expect(canPayTabbyBloodShop(poRun, poRun.shop!.offers[0])).toBe(false);
    expect(buyLabShopOffer(poRun, 0).coins).toBe(200);
    expect(buyLabCraftAction(poRun, { kind: 'pop_off_stamp', stamp: 'oil_slick', count: 3 }).applied).toBe(false);

    // crit-shrapnel is blocked by Pure Optics even if its `to` includes 'crit'
    expect(isRelicBlockedByPureOptics({ id: 'crit-shrapnel', from: ['crit'], to: ['crit', 'blast'] })).toBe(true);

    // Owned weapon upgrade bypasses price_clash & BOARD_SHRINK_DELTA in autoBuy
    const pandaRun: LabRunState = {
      ...createLabRunForFighter('Panda', 7751),
      weapons: ['trash-compactor', 'blast-powder', 'prismatic-ray'],
      weaponSlots: [
        { uid: 'p0', id: 'trash-compactor', level: 1 },
        { uid: 'p1', id: 'blast-powder', level: 1 },
        { uid: 'p2', id: 'prismatic-ray', level: 1 },
      ],
      relics: [],
    };
    const tcScore = scoreAutoBuyOffer(pandaRun, { id: 'o-tc', kind: 'weapon', itemId: 'trash-compactor', rarity: 2, price: 25, sold: false });
    expect(Number.isFinite(tcScore.score)).toBe(true);
    const bpScore = scoreAutoBuyOffer(pandaRun, { id: 'o-bp', kind: 'weapon', itemId: 'blast-powder', rarity: 2, price: 25, sold: false });
    expect(Number.isFinite(bpScore.score)).toBe(true);

    // Duplicator Mirror Lv 3 -> Lv 5 upgrade scores as weapon_capstone
    const dupRun: LabRunState = {
      ...base,
      weapons: ['prismatic-ray'],
      weaponSlots: [{ uid: 'w-pr', id: 'prismatic-ray', level: 3 }],
      attrs: { ...base.attrs, nextRelicDuplicate: 1 },
    };
    const dupScore = scoreAutoBuyOffer(dupRun, { id: 'o-pr', kind: 'weapon', itemId: 'prismatic-ray', rarity: 2, price: 30, sold: false });
    expect(dupScore.meta?.reason).toBe('weapon_capstone');
    expect(dupScore.meta?.upgradeToLevel).toBe(5);

    // Auto-Buy rejects union-painted-pinata on Emperor Penguin, union-frostbite-shiv on 0%-Crit Sly Fox, and master-anvil when unevolved <= freeEvoTokens
    const pengRun = { ...createLabRunForFighter('Emperor Penguin', 7752), relics: ['tar-detonator'] };
    expect(scoreAutoBuyOffer(pengRun, { id: 'o-pp', kind: 'relic', itemId: 'union-painted-pinata', rarity: 3, price: 30, sold: false }).rejectReason).toBe('destroys_rainbow');

    const foxNoCrit = { ...createLabRunForFighter('Sly Fox', 7753), weapons: ['war-drum'], weaponSlots: [{ uid: 'f0', id: 'war-drum', level: 1 as const }], relics: [] };
    expect(scoreAutoBuyOffer(foxNoCrit, { id: 'o-fs', kind: 'relic', itemId: 'union-frostbite-shiv', rarity: 3, price: 40, sold: false }).rejectReason).toBe('dead_relic');

    const freeEvoFull: LabRunState = { ...base, floor: 4, weapons: ['prismatic-ray'], weaponSlots: [{ uid: 'w0', id: 'prismatic-ray', level: 1 }], freeEvoTokens: 1 };
    expect(scoreAutoBuyOffer(freeEvoFull, { id: 'o-ma', kind: 'relic', itemId: 'master-anvil', rarity: 4, price: 40, sold: false }).rejectReason).toBe('dead_relic');

    // Bone Dice 2-stack at 6 hearts blocks rolling (6 - 2 = 4 < 5) AND blocks rolling after 1 free roll
    const bdRun: LabRunState = {
      ...base,
      phase: 'shop',
      hearts: 6,
      maxHearts: 8,
      coins: 100,
      relics: ['bone-dice', 'bone-dice'],
      shop: {
        offers: [{ id: 's0', kind: 'relic', itemId: 'tardigrade-shell', rarity: 2, price: 30, sold: false }],
        rarityOdds: [60, 30, 10, 0],
        rerollCost: 5,
        rerolls: 0,
        freeRerollsLeft: 1,
        slotForgeCount: 0,
        linkForgeCount: 0,
      },
    };
    expect(chooseNextAutoBuyAction(bdRun, { paidRollsUsed: 0, stepsTaken: 0, stage: 2 })).toBeNull();
    const bdAfterFree = { ...bdRun, hearts: 8, relics: ['bone-dice'], shop: { ...bdRun.shop!, rerolls: 1, freeRerollsLeft: 1 } };
    expect(chooseNextAutoBuyAction(bdAfterFree, { paidRollsUsed: 0, stepsTaken: 1, stage: 2 })).toBeNull();

    // Big Brain: color-waltz advances 0->1 when both allOrange AND isRainbow are true (1 Orange + 2 color-Wilds)
    const cwStart = startLabFloor({ ...base, relics: ['color-waltz'] }, { foeMaxHpOverride: 99999 });
    const cwRes = advanceBigBrainChallenges(cwStart.run, cwStart.fight, {
      matchedCards: [cwStart.fight.board[0], cwStart.fight.board[1], cwStart.fight.board[2]],
      activeAttributes: ['shape', 'color'],
      differingTraitCount: 1,
      isRainbow: true,
      isAllUnique: false,
      isAllDiffShapes: false,
      isAllDiffNumbers: false,
      allOrange: true,
      allBlue: false,
      allPurple: false,
      allCircles: false,
      allTriangles: false,
      allBolts: false,
      all1s: false,
      all2s: false,
      all3s: false,
      isEcho: false,
      hinted: false,
      usedFullWild: false,
      usedSingleTraitWild: true,
      foeDefeated: false,
      lastChameleonPattern: null,
    });
    expect(cwRes.run.challengeProgress?.color_waltz).toBe(1);
    expect(cwRes.breathersTriggered).not.toContain('color_waltz');

    // Big Brain: Trap #2 arm failure still awards defusal reward instead of dangling
    const bbBase = createLabRunForFighter('Corgi', 7755, { difficulty: 'big_brain' });
    const bbStart = startLabFloor({ ...bbBase, activeDares: ['guillotine_crown'] }, { foeMaxHpOverride: 99999 });
    const lockedBoard = makeCleanBoard(
      Object.fromEntries(Array.from({ length: 12 }, (_, i) => [i, { material: 'steel' as const }]))
    );
    const trapRt: LabCrimsonDareRuntimeState = {
      ...createCrimsonDareRuntimeState(),
      armedLethalDares: ['guillotine_crown'],
      lethalTrap: {
        dareId: 'guillotine_crown',
        slot: 0,
        cardId: 'c0',
        armedAtMs: 0,
        fuseMs: 12_000,
        defusesRequired: 2,
        defusesCompleted: 0,
      },
    };
    const trapRes = resolveCrimsonDareOnMatch(
      bbStart.run,
      { ...bbStart.fight, board: lockedBoard, activeAttributes: ['shape', 'color'], baseAttributes: ['shape', 'color'] },
      trapRt,
      {
        matchedSlots: [0, 1, 2],
        matchedCards: [lockedBoard[0], lockedBoard[1], lockedBoard[2]],
        isEcho: false,
        foeDefeated: false,
        heroId: 'Corgi',
      },
      'big_brain',
      () => 0.5
    );
    expect(trapRes.dareRuntime.lethalTrap).toBeNull();
    expect(trapRes.trapsDefused).toContain('guillotine_crown');
    expect(trapRes.bonusDmgPctGranted).toBe(45);
  });

  it('Round 8 P1: Boss Phase-2 floor snapshot across Phoenix + Money Cannon and deferred Match revives', () => {
    // Path A: Reactive mistake -> Phoenix wipe + Money Cannon must NOT skip Phase 2 on a Peak Boss
    const bossRun: LabRunState = {
      ...createLabRunForFighter('Corgi', 8801),
      floor: 6,
      hearts: 1,
      maxHearts: 8,
      relics: ['phoenix-feather', 'money-cannon', 'money-cannon', 'money-cannon', 'money-cannon'],
    };
    const started = startLabFloor(bossRun, { foeMaxHpOverride: 2000 });
    const goldBoard = started.fight.board.map(c => ({ ...c, material: 'gold' as const }));
    const phase1BossFight: LabFightState = {
      ...started.fight,
      enemy: {
        ...started.fight.enemy,
        isBoss: true,
        shiftAtHpPct: 0.85,
        shiftTraits: ['color', 'shape', 'number', 'shading'],
      },
      foeHp: 1750,
      foeMaxHp: 2000,
      traitShifted: false,
      shields: 0,
      moneyCannonCarry: 18,
      board: goldBoard,
    };
    const mistakeRes = applyLabMistake(started.run, phase1BossFight);
    expect(mistakeRes.phoenixSaved).toBe(true);
    expect(mistakeRes.fight.status).toBe('playing');
    expect(mistakeRes.fight.foeHp).toBeGreaterThanOrEqual(1000);
    expect(mistakeRes.fight.traitShifted).toBe(true);

    // Path B: Deferred Match -> drops Boss <= 85% -> Spike kills player -> Phoenix revive keeps Phase-2 floor
    const matchBossRun: LabRunState = {
      ...createLabRunForFighter('Crafty Platypus', 8802),
      floor: 6,
      hearts: 1,
      maxHearts: 8,
      weapons: ['blast-powder'],
      weaponSlots: [{ uid: 'w-bp', id: 'blast-powder', level: 5 }],
      relics: ['phoenix-feather', 'tardigrade-shell'],
    };
    const startedB = startLabFloor(matchBossRun, { foeMaxHpOverride: 1000 });
    const spikeBoard = makeCleanBoard({ 0: { isTrapSpike: true } });
    const matchBossFight: LabFightState = {
      ...startedB.fight,
      enemy: {
        ...startedB.fight.enemy,
        isBoss: true,
        shiftAtHpPct: 0.85,
        shiftTraits: ['color', 'shape', 'number', 'shading'],
      },
      foeHp: 860,
      foeMaxHp: 1000,
      traitShifted: false,
      shields: 0,
      board: spikeBoard,
      activeAttributes: ['shape', 'color', 'number'],
      baseAttributes: ['shape', 'color', 'number'],
    };
    const matchRes = resolveLabMatch(startedB.run, matchBossFight, [spikeBoard[0], spikeBoard[1], spikeBoard[2]]);
    expect(matchRes.fight.phoenixUsedThisFight).toBe(true);
    expect(matchRes.fight.status).toBe('playing');
    expect(matchRes.fight.foeHp).toBeGreaterThanOrEqual(500);
    expect(matchRes.fight.traitShifted).toBe(true);
  });

  it('Round 8 P1: Crimson Dare pre-Match pointers prevent phantom defuse under Neat Freak & clearIdx protects unrelated Enemy Bombs', () => {
    const base = createLabRunForFighter('Corgi', 8810, { difficulty: 'challenging' });
    const nfRun: LabRunState = {
      ...base,
      weapons: ['neat-freak'],
      weaponSlots: [{ uid: 'w-nf', id: 'neat-freak', level: 1 }],
      activeDares: ['bombed_chest'],
      hearts: 8,
      maxHearts: 8,
    };
    const started = startLabFloor(nfRun, { foeMaxHpOverride: 99999 });
    // Put a valid Match on [0,1,2] (purple/squiggle so sort shifts red/oval trap at slot 11 into slot 0!)
    const board = makeCleanBoard({
      0: { shape: 'squiggle', color: 'purple', number: 1 },
      1: { shape: 'squiggle', color: 'purple', number: 2 },
      2: { shape: 'squiggle', color: 'purple', number: 3 },
      11: { shape: 'oval', color: 'red', number: 1, isBombedChest: true, isTrapBomb: true },
    });
    const dareRt: LabCrimsonDareRuntimeState = {
      ...createCrimsonDareRuntimeState(),
      bombedChest: { slot: 11, cardId: board[11].id, armedAtMs: 0, fuseMs: 15_000 },
    };
    const fightWithDare: FightWithDare = {
      ...started.fight,
      board,
      activeAttributes: ['shape', 'color', 'number'],
      baseAttributes: ['shape', 'color', 'number'],
      dareRuntime: dareRt,
    };
    const res = resolveLabMatch(
      { ...started.run, dareRuntime: dareRt } as RunWithDare,
      fightWithDare,
      [board[0], board[1], board[2]]
    );
    expect(res.run.pendingTreasure).toBeFalsy();
    expect(res.run.hearts).toBe(8);
    expect((res.fight as FightWithDare).dareRuntime?.bombedChestDefused).not.toBe(true);

    // clearIdx guard: matching Bombed Chest at slot 0 when slot 0 now holds an unrelated live Enemy Bomb keeps Enemy Bomb intact!
    const postBoard = makeCleanBoard({
      0: { isTrapBomb: true }, // unrelated bomb_trapper Enemy Bomb that slid into slot 0
    });
    const clearedRes = resolveCrimsonDareOnMatch(
      started.run,
      { ...started.fight, board: postBoard },
      {
        ...createCrimsonDareRuntimeState(),
        bombedChest: { slot: 0, cardId: 'old-bombed-chest-id', armedAtMs: 0, fuseMs: 15_000 },
      },
      {
        matchedSlots: [0, 1, 2],
        matchedCards: [mkCard('old-bombed-chest-id', 'oval', 'red', 1, 'solid', { isBombedChest: true, isTrapBomb: true }), postBoard[1], postBoard[2]],
        isEcho: false,
        foeDefeated: false,
        heroId: 'Corgi',
      },
      'challenging',
      () => 0.5
    );
    expect(clearedRes.dareRuntime.bombedChest).toBeNull();
    expect(clearedRes.fight.board[0].isTrapBomb).toBe(true);
  });

  it('Round 8 P1: superCritMultOf parity, Platypus untold merge with stepOpts.tell, and AoE Crit attribution across wave #1 and #2+', () => {
    // 1. superCritMultOf & formatLabStatValue('crit')
    expect(superCritMultOf(200, 2)).toBeCloseTo(3.0, 5);
    expect(superCritMultOf(240, 2)).toBeCloseTo(3.4, 5);
    const kdARun: LabRunState = {
      ...createLabRunForFighter('Corgi', 8820),
      weapons: ['keen-dagger'],
      evolvedWeapons: ['keen-dagger'],
      evolvedBranches: { 'keen-dagger': 'A' },
      weaponSlots: [{ uid: 'w-kd', id: 'keen-dagger', evolvedBranch: 'A', level: 5 }],
      relics: [],
    };
    const kdAStats = computeLabLiveStats(kdARun, null);
    expect(kdAStats.critPct).toBe(240);
    expect(formatLabStatValue('crit', kdAStats)).toBe('240% ×3.4!');

    const kdBRun: LabRunState = {
      ...createLabRunForFighter('Corgi', 8821),
      weapons: ['keen-dagger'],
      evolvedWeapons: ['keen-dagger'],
      evolvedBranches: { 'keen-dagger': 'B' },
      weaponSlots: [{ uid: 'w-kd', id: 'keen-dagger', evolvedBranch: 'B', level: 1 }],
      relics: [],
    };
    const kdBStats = computeLabLiveStats(kdBRun, null);
    expect(formatLabStatValue('crit', kdBStats)).toBe(`${kdBStats.critPct}% ×${kdBStats.critMult}`);

    // 2. Crafty Platypus untold merges into pre-populated stepOpts.tell (chaos-shard + bouncer-pin)
    const platRun: LabRunState = {
      ...createLabRunForFighter('Crafty Platypus', 8822),
      weapons: ['chaos-shard'],
      weaponSlots: [{ uid: 'w-cs', id: 'chaos-shard', level: 5 }],
      relics: ['bouncer-pin'],
    };
    const platStart = startLabFloor(platRun, { foeMaxHpOverride: 99999 });
    const platBoard = makeCleanBoard();
    const platRes = resolveLabMatch(
      platStart.run,
      { ...platStart.fight, board: platBoard, activeAttributes: ['shape', 'color'], baseAttributes: ['shape', 'color'] },
      [platBoard[0], platBoard[1], platBoard[2]]
    );
    const bounceStep = platRes.steps.find(s => s.kind === 'ricochet' && s.damageDelta > 0);
    expect(bounceStep?.story?.boosts.some(b => b.ref === 'fighter:Crafty Platypus')).toBe(true);
    expect(bounceStep?.story?.boosts.some(b => b.ref === 'relic:bouncer-pin')).toBe(true);
    const platCredits = dealtBy(platRes.run, platRes.fight);
    expect(platCredits['fighter:Crafty Platypus']).toBeGreaterThan(0);

    // 3. AoE Crits credit keen-dagger (not AoE weapon) on BOTH Laser #1 and Laser #2, while tellChain deduplicates identical beats
    const aoeCritRun: LabRunState = {
      ...createLabRunForFighter('Corgi', 8823),
      weapons: ['magnet', 'keen-dagger'],
      evolvedWeapons: ['magnet', 'keen-dagger'],
      evolvedBranches: { magnet: 'A', 'keen-dagger': 'A' },
      weaponSlots: [
        { uid: 'w-mag', id: 'magnet', evolvedBranch: 'A', level: 5 },
        { uid: 'w-kd', id: 'keen-dagger', evolvedBranch: 'A', level: 5 },
      ],
      relics: ['prism-shard'],
    };
    const aoeStart = startLabFloor(aoeCritRun, { foeMaxHpOverride: 99999 });
    const aoeBoard = makeCleanBoard({
      0: { marked: true, magnet: true },
      1: { marked: true, magnet: true },
    });
    const aoeRes = resolveLabMatch(
      aoeStart.run,
      { ...aoeStart.fight, board: aoeBoard, activeAttributes: ['shape', 'color'], baseAttributes: ['shape', 'color'] },
      [aoeBoard[0], aoeBoard[1], aoeBoard[2]]
    );
    const laserSteps = aoeRes.steps.filter(s => s.kind === 'laser' && s.damageDelta > 0);
    expect(laserSteps.length).toBeGreaterThanOrEqual(2);
    for (const ls of laserSteps) {
      expect(ls.isSuperCrit).toBe(true);
      expect(ls.story?.boosts.some(b => b.ref === 'weapon:keen-dagger' && b.say.includes('SUPER CRIT'))).toBe(true);
      expect(ls.story?.boosts.some(b => b.ref === 'relic:prism-shard')).toBe(true);
    }
    const aoeCredits = dealtBy(aoeRes.run, aoeRes.fight);
    expect(aoeCredits['weapon:keen-dagger']).toBeGreaterThan(0);
    expect(aoeCredits['relic:prism-shard']).toBeGreaterThan(0);
    // Live feed dedup in tellChain collapses identical repeated AoE wave boost beats
    const told = tellChain(laserSteps, aoeRes.run);
    expect(told.filter(s => s.kind === 'boost' && s.sourceRef === 'relic:prism-shard').length).toBe(1);
  });

  it('Round 8 P1: enemyEngine protects Marks/Piñatas (not plain Sticky), isLabCardMarked ignores frozen cards, and Phase-E Piñata respawn never starves on Mark-saturated boards', () => {
    // 1. frost_locker skips Marked/Piñata slots when non-protected slots exist
    const base = createLabRunForFighter('Corgi', 8830, { difficulty: 'challenging' });
    const started = startLabFloor(base, { foeMaxHpOverride: 99999 });
    const board = makeCleanBoard({
      0: { marked: true, magnet: true },
      1: { bounty: 200, stickyCharges: 2, health: 2 },
    });
    const frostFight: LabFightState = {
      ...started.fight,
      enemy: { ...started.fight.enemy, abilityId: 'frost_locker' },
      board,
      activeAttributes: ['shape', 'color'],
      baseAttributes: ['shape', 'color'],
    };
    (frostFight as LabFightState & { enemyRuntime?: ReturnType<typeof createEnemyRuntimeState> }).enemyRuntime =
      createEnemyRuntimeState(frostFight.enemy, 'challenging');
    for (let s = 0; s < 25; s++) {
      const ticked = tickEnemyAbilities(frostFight, 15_000, 'challenging', 'Corgi', () => ((s * 37) % 100) / 100);
      expect(ticked.fight.board[0].frozen ?? 0).toBe(0);
      expect(ticked.fight.board[1].frozen ?? 0).toBe(0);
    }

    // 2. isLabCardMarked returns false on frozen/locked Marked & Piñata cards
    expect(isLabCardMarked(mkCard('f0', 'oval', 'red', 1, 'solid', { marked: true, magnet: true, frozen: 2, locked: true }))).toBe(false);
    expect(isLabCardMarked(mkCard('f1', 'oval', 'red', 1, 'solid', { bounty: 200, frozen: 2, locked: true }))).toBe(false);
    expect(isLabCardMarked(mkCard('f2', 'oval', 'red', 1, 'solid', { marked: true, magnet: true }))).toBe(true);

    // 3. Phase-E Piñata respawn never starves on Mark-saturated boards and avoids Spikes/Wilds/Golden Ball
    const pinRun: LabRunState = {
      ...createLabRunForFighter('Corgi', 8831),
      weapons: ['pinata', 'magnet', 'crossbow-sight'],
      evolvedWeapons: ['magnet', 'crossbow-sight'],
      evolvedBranches: { magnet: 'A', 'crossbow-sight': 'A' },
      weaponSlots: [
        { uid: 'w-p', id: 'pinata', level: 1 },
        { uid: 'w-m', id: 'magnet', evolvedBranch: 'A', level: 5 },
        { uid: 'w-x', id: 'crossbow-sight', evolvedBranch: 'A', level: 5 },
      ],
      relics: [],
    };
    const pinStart = startLabFloor(pinRun, { foeMaxHpOverride: 99999 });
    // Saturate all 12 cards with Marks, put Spike at slot 9, Wild at slot 10, Golden Ball at slot 11, and pop the sole Piñata at slot 0
    const satBoard = makeCleanBoard(
      Object.fromEntries(
        Array.from({ length: 12 }, (_, i) => [
          i,
          {
            marked: true,
            magnet: true,
            ...(i === 0 ? { bounty: 195, stickyCharges: 1, health: 1 } : {}),
            ...(i === 9 ? { isTrapSpike: true } : {}),
            ...(i === 10 ? { isWild: true } : {}),
            ...(i === 11 ? { isGoldenBall: true } : {}),
          },
        ])
      )
    );
    const pinRes = resolveLabMatch(
      pinStart.run,
      { ...pinStart.fight, board: satBoard, activeAttributes: ['shape', 'color'], baseAttributes: ['shape', 'color'] },
      [satBoard[0], satBoard[1], satBoard[2]]
    );
    const spawnedPinatas = pinRes.fight.board.filter(c => Boolean(c.bounty));
    expect(spawnedPinatas.length).toBeGreaterThanOrEqual(1);
    for (const p of spawnedPinatas) {
      expect(p.isTrapSpike).toBeFalsy();
      expect(p.isWild).toBeFalsy();
      expect(p.isGoldenBall).toBeFalsy();
    }
  });

  it('Round 8 P1: Pure Optics Rig unity across Shop/Chest/Blood Shop/Mirror/lockedCarry/Wipe/Profiles/Build Drawer + SELF_ENABLING_RELIC_IDS & craft-mark-6', () => {
    const tabbyBase: LabRunState = {
      ...createLabRunForFighter('Orange Tabby', 8840),
      bloodShopHearts: true,
      maxHearts: 9,
      hearts: 9,
      coins: 300,
      relics: ['pure-optics-rig'],
      attrs: { ...createLabRunForFighter('Orange Tabby', 8840).attrs, nextRelicDuplicate: 1 },
      shop: {
        offers: [
          { id: 'o0', kind: 'weapon', itemId: 'blast-powder', rarity: 1, price: 20, sold: false, locked: true },
          { id: 'o1', kind: 'relic', itemId: 'union-nova-cannon', rarity: 3, price: 35, sold: false, locked: true },
          { id: 'o2', kind: 'relic', itemId: 'inferno-core', rarity: 2, price: 25, sold: false },
        ],
        rarityOdds: [60, 30, 10, 0],
        rerollCost: 5,
        rerolls: 0,
        freeRerollsLeft: 1,
        slotForgeCount: 0,
        linkForgeCount: 0,
      },
    };
    expect(isOfferPausedByPureOptics(tabbyBase, 'weapon', 'blast-powder')).toBe(true);
    expect(isOfferPausedByPureOptics(tabbyBase, 'relic', 'union-nova-cannon')).toBe(true);
    expect(isOfferPausedByPureOptics(tabbyBase, 'craft', 'craft-powder-3')).toBe(true);
    expect(isOfferPausedByPureOptics(tabbyBase, 'weapon', 'prismatic-ray')).toBe(false);
    expect(canPayTabbyBloodShop(tabbyBase, tabbyBase.shop!.offers[0])).toBe(false);
    expect(canDuplicateShopOffer(tabbyBase, tabbyBase.shop!.offers[0])).toBe(false);
    expect(buyLabShopOffer(tabbyBase, 0, { payWithHeart: true }).maxHearts).toBe(9);
    expect(buyLabShopOffer(tabbyBase, 1).relics).not.toContain('union-nova-cannon');
    // Cannot lock a paused offer, and lockedCarry drops paused locked offers
    expect(toggleLabShopLock(tabbyBase, 2).shop!.offers[2].locked).toBeFalsy();
    const rolled = generateLabShop(tabbyBase, 1, tabbyBase.shop!.offers);
    expect(rolled.shop.offers.some(o => isOfferPausedByPureOptics(tabbyBase, o.kind, o.itemId))).toBe(false);

    // Full-belt Panda with paused oil-canister Lv 1 + maxed Laser weapons NEVER gets offered oil-canister in Shop or Chest
    const fullBeltPanda: LabRunState = {
      ...createLabRunForFighter('Panda', 8841),
      floor: 4,
      weapons: ['oil-canister', 'prismatic-ray', 'mirror-splitter'],
      weaponSlots: [
        { uid: 'w0', id: 'oil-canister', level: 1 },
        { uid: 'w1', id: 'prismatic-ray', level: 5 },
        { uid: 'w2', id: 'mirror-splitter', level: 5 },
      ],
      relics: ['pure-optics-rig'],
    };
    for (let s = 0; s < 15; s++) {
      const sh = generateLabShop({ ...fullBeltPanda, seed: 8841 + s, rngState: 100 + s });
      expect(sh.shop.offers.some(o => o.kind === 'weapon' && o.itemId === 'oil-canister')).toBe(false);
      const ch = createLabTreasurePreview({ ...fullBeltPanda, seed: 8841 + s, rngState: 200 + s }, 4, 4);
      expect(ch.choices.some(c => c.kind === 'weapon' && c.itemId === 'oil-canister')).toBe(false);
    }

    // Disabled Blast/Fire relics do not leak lanes, consumed tags, or activeLoops under Pure Optics Rig
    const leakRun: LabRunState = {
      ...createLabRunForFighter('Emperor Penguin', 8842),
      weapons: ['prismatic-ray'],
      weaponSlots: [{ uid: 'w0', id: 'prismatic-ray', level: 1 }],
      relics: ['pure-optics-rig', 'gilded-ember', 'shrapnel-loom', 'smelters-echo', 'union-dragon-forge', 'inferno-core'],
      attrs: { ...createLabRunForFighter('Emperor Penguin', 8842).attrs, bonusBaseDmg: 24 },
    };
    expect(computeShopSynergyCallout(leakRun, 'relic', 'omega-anvil')).toBeUndefined();
    expect(computeShopSynergyCallout(leakRun, 'weapon', 'flint-spark')).toBeUndefined();
    expect(scoreAutoBuyOffer(leakRun, { id: 'oa', kind: 'relic', itemId: 'omega-anvil', rarity: 3, price: 30, sold: false }).rejectReason).toBe('dead_relic');
    expect(scoreAutoBuyOffer(leakRun, { id: 'ht', kind: 'relic', itemId: 'high-tide', rarity: 3, price: 30, sold: false }).rejectReason).toBe('dead_relic');
    expect(getAutoBuyBuildIdentity(leakRun).lane).not.toBe('slot_power');
    const summary = summarizeLabBuild(leakRun, null);
    expect(summary.activeLoops).toEqual([]);
    expect(summary.modifiers.some(m => m.id === 'avalanche-peak-dmg' && m.value === '+24')).toBe(true);
    // Banked smeltersEchoPct > 0 still preserves echo lane!
    const bankedEchoRun: LabRunState = { ...leakRun, attrs: { ...leakRun.attrs, smeltersEchoPct: 15 } };
    expect(scoreAutoBuyOffer(bankedEchoRun, { id: 'ht2', kind: 'relic', itemId: 'high-tide', rarity: 3, price: 30, sold: false }).rejectReason).toBeUndefined();

    // Smelt Hammer does NOT smelt Steel on Board Wipe under Pure Optics Rig
    const smeltOpticsRun: LabRunState = {
      ...createLabRunForFighter('Corgi', 8843),
      weapons: ['pinata'],
      evolvedWeapons: ['pinata'],
      evolvedBranches: { pinata: 'B' },
      weaponSlots: [{ uid: 'w-p', id: 'pinata', evolvedBranch: 'B', level: 1 }],
      relics: ['pure-optics-rig', 'smelt-hammer'],
    };
    const soStart = startLabFloor(smeltOpticsRun, { foeMaxHpOverride: 99999 });
    const soBoard = makeCleanBoard({
      0: { bounty: 195, stickyCharges: 1, health: 1 },
      1: { bounty: 195, stickyCharges: 1, health: 1 },
      6: { material: 'steel' },
    });
    const soRes = resolveLabMatch(
      soStart.run,
      { ...soStart.fight, board: soBoard, activeAttributes: ['shape', 'color'], baseAttributes: ['shape', 'color'] },
      [soBoard[0], soBoard[1], soBoard[2]]
    );
    expect(soRes.steps.some(s => s.sourceRef === 'relic:smelt-hammer')).toBe(false);

    // Pre-existing powder deck stamps under Pure Optics Rig still enable bounty-mint in Auto-Buy
    const powderOpticsRun: LabRunState = {
      ...createLabRunForFighter('Cairn Turtle', 8844),
      weapons: ['prismatic-ray'],
      weaponSlots: [{ uid: 'w-p', id: 'prismatic-ray', level: 1 }],
      relics: ['pure-optics-rig'],
      deck: createInitialRunDeck(() => 0.3).map((c, idx) => (idx < 3 ? { ...c, stamps: ['powder' as const] } : c)),
    };
    expect(
      scoreAutoBuyOffer(powderOpticsRun, { id: 'bm', kind: 'relic', itemId: 'bounty-mint', rarity: 2, price: 24, sold: false }).rejectReason
    ).toBeUndefined();

    // SELF_ENABLING_RELIC_IDS includes union-storm-beam & union-voltaic-tether; union-confetti-keg is NOT a Blast generator; craft-mark-6 requires a Mark payoff
    expect(SELF_ENABLING_RELIC_IDS.has('union-storm-beam')).toBe(true);
    expect(SELF_ENABLING_RELIC_IDS.has('union-voltaic-tether')).toBe(true);
    const turtleBase = createLabRunForFighter('Cairn Turtle', 8845);
    expect(scoreAutoBuyOffer(turtleBase, { id: 'sb', kind: 'relic', itemId: 'union-storm-beam', rarity: 3, price: 36, sold: false }).rejectReason).toBeUndefined();
    expect(scoreAutoBuyOffer(turtleBase, { id: 'vt', kind: 'relic', itemId: 'union-voltaic-tether', rarity: 3, price: 36, sold: false }).rejectReason).toBeUndefined();
    const kegOnlyRun: LabRunState = { ...turtleBase, weapons: ['field-stone'], weaponSlots: [{ uid: 'w0', id: 'field-stone', level: 1 }], relics: ['union-confetti-keg'] };
    expect(scoreAutoBuyOffer(kegOnlyRun, { id: 'cc', kind: 'relic', itemId: 'copper-coil', rarity: 2, price: 25, sold: false }).rejectReason).toBe('dead_relic');

    const corgiStarter = createLabRunForFighter('Corgi', 8846);
    expect(scoreAutoBuyOffer(corgiStarter, { id: 'cm6', kind: 'craft', itemId: 'craft-mark-6', rarity: 2, price: 25, sold: false }).rejectReason).toBe('no_marks_synergy');
    const corgiWithMarkPayoff: LabRunState = { ...corgiStarter, relics: ['bounty-mint'] };
    expect(scoreAutoBuyOffer(corgiWithMarkPayoff, { id: 'cm6-ok', kind: 'craft', itemId: 'craft-mark-6', rarity: 2, price: 25, sold: false }).rejectReason).toBeUndefined();
  });

  it('Round 8 P1/P2: Weapons, Relics & Crafts edge cases (card-lasso:A Echo, link-stone non-gravity prune, paint-roller/painted-pinata/world-brush Wilds & KO guards, twin-seed hazards, clone-mirror:B holo spill, understudy boosts, magnet:B final Echo, fire/blast 0-card filter)', () => {
    // 1. card-lasso:A drains pendingCardLassoA on Echoes
    const lassoRun: LabRunState = {
      ...createLabRunForFighter('Corgi', 8850),
      weapons: ['card-lasso'],
      evolvedWeapons: ['card-lasso'],
      evolvedBranches: { 'card-lasso': 'A' },
      weaponSlots: [{ uid: 'w-cl', id: 'card-lasso', evolvedBranch: 'A', level: 3 }],
      relics: [],
    };
    const lassoStart = startLabFloor(lassoRun, { foeMaxHpOverride: 99999 });
    // Match [0, 4, 8] (rows 0..2, cols 0..2 -> bounding box traps slots 1,2,3,5,6,7)
    const lassoBoard = makeCleanBoard({
      0: { shape: 'oval', color: 'red', number: 1 },
      4: { shape: 'oval', color: 'red', number: 1 },
      8: { shape: 'oval', color: 'red', number: 1 },
    });
    const lassoEchoRes = resolveLabMatch(
      lassoStart.run,
      { ...lassoStart.fight, board: lassoBoard, activeAttributes: ['shape', 'color'], baseAttributes: ['shape', 'color'] },
      [lassoBoard[0], lassoBoard[4], lassoBoard[8]],
      { isEcho: true }
    );
    expect(lassoEchoRes.steps.some(s => s.sourceRef === 'weapon:card-lasso' && s.causeText.includes('Lasso powered'))).toBe(true);
    expect(lassoEchoRes.fight.board[1].bonusPoints ?? 0).toBeGreaterThan(0);

    // 2. Non-gravity refillClearedSlots prunes stale Links attached to cleared slots (3-hop link-stone:A)
    const linkRun: LabRunState = {
      ...createLabRunForFighter('Corgi', 8851),
      weapons: ['link-stone'],
      evolvedWeapons: ['link-stone'],
      evolvedBranches: { 'link-stone': 'A' },
      weaponSlots: [{ uid: 'w-ls', id: 'link-stone', evolvedBranch: 'A', level: 1 }],
      relics: [],
    };
    const linkStart = startLabFloor(linkRun, { foeMaxHpOverride: 99999 });
    const linkBoard = makeCleanBoard();
    const linkRes = resolveLabMatch(
      linkStart.run,
      {
        ...linkStart.fight,
        board: linkBoard,
        connections: [
          { id: 'l1', positionA: 0, positionB: 3, createdAt: 0 },
          { id: 'l2', positionA: 3, positionB: 6, createdAt: 0 },
          { id: 'l3', positionA: 6, positionB: 9, createdAt: 0 },
        ],
        activeAttributes: ['shape', 'color'],
        baseAttributes: ['shape', 'color'],
      },
      [linkBoard[0], linkBoard[1], linkBoard[2]]
    );
    expect(linkRes.fight.connections.some(e => e.id === 'l3')).toBe(false);

    // 3. paint-roller skips hidden Wild color & KO guard suppresses phantom paint/falling-tiles/golden-goose steps
    const prRun: LabRunState = {
      ...createLabRunForFighter('Corgi', 8852),
      weapons: ['paint-roller', 'falling-tiles', 'golden-goose'],
      weaponSlots: [
        { uid: 'w-pr', id: 'paint-roller', level: 1 },
        { uid: 'w-ft', id: 'falling-tiles', level: 1 },
        { uid: 'w-gg', id: 'golden-goose', level: 1 },
      ],
      relics: [],
    };
    const prStart = startLabFloor(prRun, { foeMaxHpOverride: 99999 });
    const prWildBoard = makeCleanBoard({
      0: { shape: 'oval', color: 'green', number: 1 },
      1: { shape: 'oval', color: 'green', number: 1 },
      2: { shape: 'oval', color: 'red', number: 1, isWild: true },
    });
    const prRes = resolveLabMatch(
      prStart.run,
      { ...prStart.fight, board: prWildBoard, activeAttributes: ['shape', 'color'], baseAttributes: ['shape', 'color'] },
      [prWildBoard[0], prWildBoard[1], prWildBoard[2]]
    );
    const prStep = prRes.steps.find(s => s.sourceRef === 'weapon:paint-roller');
    expect(prStep?.causeText).toContain('Blue');
    expect(prStep?.causeText).not.toContain('Orange');

    // KO guard on foeHp = 5 suppresses paint-roller, falling-tiles, and golden-goose hatch steps
    const koBoard = makeCleanBoard({
      6: { goldenEgg: true, orchardKind: 'golden_egg', orchardStacks: 2 },
    });
    const koRes = resolveLabMatch(
      prStart.run,
      {
        ...prStart.fight,
        foeHp: 5,
        foeMaxHp: 5,
        board: koBoard,
        goldenEggSlot: 6,
        goldenEggCardId: koBoard[6].id,
        activeAttributes: ['shape', 'color'],
        baseAttributes: ['shape', 'color'],
      },
      [koBoard[3], koBoard[4], koBoard[5]]
    );
    expect(koRes.fight.foeHp).toBe(0);
    expect(koRes.steps.some(s => s.sourceRef === 'weapon:paint-roller')).toBe(false);
    expect(koRes.steps.some(s => s.sourceRef === 'weapon:falling-tiles')).toBe(false);
    expect(koRes.steps.some(s => s.sourceRef === 'weapon:golden-goose' && s.causeText.includes('Egg'))).toBe(false);

    // 4. twin-seed never pops isCursedChest / isTrapSpike hazards
    const tsRun: LabRunState = {
      ...createLabRunForFighter('Corgi', 8853),
      weapons: ['twin-seed'],
      weaponSlots: [{ uid: 'w-ts', id: 'twin-seed', level: 5 }],
      relics: [],
    };
    const tsStart = startLabFloor(tsRun, { foeMaxHpOverride: 99999 });
    const tsBoard = makeCleanBoard({
      3: { shape: 'oval', color: 'red', number: 1, isCursedChest: true },
      4: { shape: 'oval', color: 'red', number: 1, isTrapSpike: true },
    });
    const tsRes = resolveLabMatch(
      tsStart.run,
      { ...tsStart.fight, board: tsBoard, activeAttributes: ['shape', 'color'], baseAttributes: ['shape', 'color'] },
      [tsBoard[0], tsBoard[1], tsBoard[2]]
    );
    expect(tsRes.fight.board.some(c => c.id === tsBoard[3].id && Boolean(c.isCursedChest))).toBe(true);
    expect(tsRes.fight.board.some(c => c.id === tsBoard[4].id && Boolean(c.isTrapSpike))).toBe(true);

    // 5. clone-mirror:B (v0.1.540 deck-duplication rework) guarantees permanent deck copies on Identical Match
    const cmRun: LabRunState = {
      ...createLabRunForFighter('Corgi', 8854),
      weapons: ['clone-mirror'],
      evolvedWeapons: ['clone-mirror'],
      evolvedBranches: { 'clone-mirror': 'B' },
      weaponSlots: [{ uid: 'w-cm', id: 'clone-mirror', evolvedBranch: 'B', level: 5 }],
      relics: [],
    };
    const cmStart = startLabFloor(cmRun, { foeMaxHpOverride: 99999 });
    const cmDeckBefore = cmStart.run.deck?.length ?? 81;
    const cmBoard = makeCleanBoard({
      0: { shape: 'oval', color: 'red', number: 1 },
      1: { shape: 'oval', color: 'red', number: 1 },
      2: { shape: 'oval', color: 'red', number: 1, holo: true, bonusPoints: 15 },
    });
    const cmRes = resolveLabMatch(
      cmStart.run,
      { ...cmStart.fight, board: cmBoard, activeAttributes: ['shape', 'color'], baseAttributes: ['shape', 'color'] },
      [cmBoard[0], cmBoard[1], cmBoard[2]]
    );
    expect((cmRes.run.deck?.length ?? 0) - cmDeckBefore).toBeGreaterThanOrEqual(3);
    const addedClones = (cmRes.run.deck ?? []).slice(cmDeckBefore);
    expect(addedClones.every(c => c.holo === true && c.bonusPoints === 15)).toBe(true);

    // 6. understudy remaps non-CRIT target boosts so dealtBy credits understudy
    const usRun: LabRunState = {
      ...createLabRunForFighter('Corgi', 8855),
      weapons: ['prismatic-ray', 'understudy'],
      evolvedWeapons: ['prismatic-ray'],
      evolvedBranches: { 'prismatic-ray': 'B' },
      weaponSlots: [
        { uid: 'w-pr', id: 'prismatic-ray', evolvedBranch: 'B', level: 4 },
        { uid: 'w-us', id: 'understudy', level: 1 },
      ],
      relics: [],
    };
    const usStart = startLabFloor(usRun, { foeMaxHpOverride: 99999 });
    const usBoard = makeCleanBoard();
    const usRes = resolveLabMatch(
      usStart.run,
      { ...usStart.fight, board: usBoard, activeAttributes: ['shape', 'color'], baseAttributes: ['shape', 'color'] },
      [usBoard[0], usBoard[1], usBoard[2]]
    );
    const usStep = usRes.steps.find(s => s.sourceRef === 'weapon:understudy' && s.kind === 'laser');
    if (usStep?.story) {
      expect(usStep.story.boosts.some(b => b.ref === 'weapon:prismatic-ray' && !b.bad)).toBe(false);
    }
    const usCredit = dealtBy(usRes.run, usRes.fight);
    expect(usCredit['weapon:understudy'] ?? 0).toBeGreaterThan(0);

    // 7. magnet:B omits `& +N% Echo` on final Echo (depth >= maxEchoDepth)
    const magBRun: LabRunState = {
      ...createLabRunForFighter('Corgi', 8856),
      weapons: ['magnet'],
      evolvedWeapons: ['magnet'],
      evolvedBranches: { magnet: 'B' },
      weaponSlots: [{ uid: 'w-mag', id: 'magnet', evolvedBranch: 'B', level: 5 }],
      relics: [],
      attrs: { ...createLabRunForFighter('Corgi', 8856).attrs, bonusEchoPct: 200 },
    };
    const magBStart = startLabFloor(magBRun, { foeMaxHpOverride: 99999 });
    const magBBoard = makeCleanBoard(
      Object.fromEntries(Array.from({ length: 12 }, (_, i) => [i, { marked: true, magnet: true }]))
    );
    const magBRes = resolveLabMatch(
      magBStart.run,
      { ...magBStart.fight, board: magBBoard, activeAttributes: ['shape', 'color'], baseAttributes: ['shape', 'color'] },
      [magBBoard[0], magBBoard[1], magBBoard[2]]
    );
    const magSteps = magBRes.steps.filter(s => s.sourceRef === 'weapon:magnet');
    expect(magSteps.length).toBeGreaterThanOrEqual(3);
    expect(magSteps[magSteps.length - 1].causeText).not.toContain('Echo');

    // 8. Random Fire prefers burnable cards over Steel & never emits "Burned 0 cards!" or pays pyro-mint on 0 cards
    const fireRun: LabRunState = {
      ...createLabRunForFighter('Corgi', 8857),
      weapons: ['flint-spark'],
      weaponSlots: [{ uid: 'w-fs', id: 'flint-spark', level: 5 }],
      relics: ['pyro-mint'],
    };
    const fireStart = startLabFloor(fireRun, { foeMaxHpOverride: 99999 });
    const mostlySteelBoard = makeCleanBoard(
      Object.fromEntries(Array.from({ length: 12 }, (_, i) => [i, i >= 3 ? { material: 'steel' as const } : {}]))
    );
    const fireRes = resolveLabMatch(
      fireStart.run,
      { ...fireStart.fight, board: mostlySteelBoard, activeAttributes: ['shape', 'color'], baseAttributes: ['shape', 'color'] },
      [mostlySteelBoard[0], mostlySteelBoard[1], mostlySteelBoard[2]]
    );
    const fireSteps = fireRes.steps.filter(s => s.kind === 'fire');
    expect(fireSteps.length).toBeGreaterThan(0);
    for (const fs of fireSteps) {
      expect(fs.causeText).not.toContain('Burned 0 cards');
      expect(fs.affectedSlots.length).toBeGreaterThan(0);
    }
  });

  it('Round 8 P1/P2: Treasure Map fallback, Tardigrade Spike seat/minus, Smelt Hammer Echo copy, Ascending Ladder Wilds, giverOf guards, Overvolt Coil Steel/Wild guard, Mirror Copy Glass preference, Corgi replant, Link/DNA/EchoWell caps & Tar Detonator Spike guard', () => {
    // 1. Hidden Chest with pendingTreasure already set clears hiddenChestSlot & pays fallback coins (25 + 20 * maps)
    const tmBase = createLabRunForFighter('Corgi', 8860);
    const tmStart = startLabFloor({ ...tmBase, relics: ['treasure-map'] }, { foeMaxHpOverride: 99999, forceHiddenChestSlot: 0 });
    const tmRunWithPending: LabRunState = {
      ...tmStart.run,
      pendingTreasure: createLabTreasurePreview(tmStart.run, 2, 5),
    };
    const tmBoard = makeCleanBoard();
    const tmRes = resolveLabMatch(
      tmRunWithPending,
      { ...tmStart.fight, board: tmBoard, hiddenChestSlot: 0, activeAttributes: ['shape', 'color'], baseAttributes: ['shape', 'color'] },
      [tmBoard[0], tmBoard[1], tmBoard[2]]
    );
    expect(tmRes.fight.hiddenChestSlot).toBeNull();
    expect(tmRes.fight.hiddenChestFound).toBe(true);
    const chestBonus = tmRes.steps.find(s => s.sourceRef === 'card:chest');
    expect(chestBonus?.coinsDelta).toBe(45); // 25 + 20 * 1

    // 1b. Smelt Hammer Echo causeText matches scaled Beat 1 base (smeltBase * traitMult on 3T Echo)
    const shEchoRun: LabRunState = {
      ...tmBase,
      weapons: ['blast-powder'],
      weaponSlots: [{ uid: 'w-bp', id: 'blast-powder', level: 5 }],
      relics: ['smelt-hammer'],
      attrs: { ...tmBase.attrs, bonusBlastPct: 100 },
    };
    const shStart = startLabFloor(shEchoRun, { foeMaxHpOverride: 99999 });
    const shBoard = makeCleanBoard({
      3: { material: 'steel' },
      4: { material: 'steel' },
      5: { material: 'steel' },
    });
    const shRes = resolveLabMatch(
      shStart.run,
      { ...shStart.fight, board: shBoard, activeAttributes: ['shape', 'color', 'number'], baseAttributes: ['shape', 'color', 'number'] },
      [shBoard[0], shBoard[1], shBoard[2]],
      { isEcho: true }
    );
    const shStep = shRes.steps.find(s => s.sourceRef === 'relic:smelt-hammer');
    if (shStep?.story) {
      expect(shStep.causeText).toContain(`+${shStep.story.from} damage`);
    }

    // 2. Tardigrade unshielded spike_hit: typographic −, relic:tardigrade-shell seat on non-spike foe, no revive text on red Spike step
    const tgRun: LabRunState = {
      ...createLabRunForFighter('Corgi', 8861, { difficulty: 'standard' }),
      hearts: 1,
      maxHearts: 8,
      relics: ['tardigrade-shell', 'phoenix-feather'],
    };
    const tgStart = startLabFloor(tgRun, { foeMaxHpOverride: 99999 });
    const tgBoard = makeCleanBoard({ 0: { isTrapSpike: true } });
    const tgRes = resolveLabMatch(
      tgStart.run,
      { ...tgStart.fight, shields: 0, board: tgBoard, activeAttributes: ['shape', 'color'], baseAttributes: ['shape', 'color'] },
      [tgBoard[0], tgBoard[1], tgBoard[2]]
    );
    const spikeStep = tgRes.steps.find(s => s.bad && s.say?.includes('heart'));
    expect(spikeStep?.sourceRef).toBe('relic:tardigrade-shell');
    expect(spikeStep?.say).toBe('−1 heart');
    expect(spikeStep?.causeText).not.toContain('Phoenix');
    const spikeCombo = comboAt([spikeStep!], 0, tgRes.run);
    expect(spikeCombo.seats[0].did).toBe('−1');

    // 3. Ascending Ladder Generous Wild Law: 1 Orange + 2 Color-Wild cards w/ 3 diff shapes satisfies 1 OR 2 diff traits
    const alBase = createLabRunForFighter('Corgi', 8862);
    const alStart = startLabFloor({ ...alBase, relics: ['ascending-ladder'] }, { foeMaxHpOverride: 99999 });
    const alBoard = makeCleanBoard({
      0: { shape: 'oval', color: 'red', number: 1 },
      1: { shape: 'diamond', color: 'green', number: 1, wildMask: { color: true } },
      2: { shape: 'squiggle', color: 'purple', number: 1, wildMask: { color: true } },
    });
    const alRes = resolveLabMatch(
      alStart.run,
      { ...alStart.fight, board: alBoard, activeAttributes: ['color', 'shape', 'number'], baseAttributes: ['color', 'shape', 'number'] },
      [alBoard[0], alBoard[1], alBoard[2]]
    );
    expect(alRes.run.challengeProgress?.ascending_ladder).toBe(1);

    // 4. story.ts:giverOf guards both prism-compass and union-zenith-prism on uniqueCount <= 0
    const pcRun: LabRunState = {
      ...alBase,
      weapons: ['prismatic-ray'],
      relics: ['union-zenith-prism'],
      attrs: { ...alBase.attrs, bonusLaserPct: 25, bonusBlastPct: 25, uniqueCount: 2, rainbowCount: 0 },
    };
    const pcStart = startLabFloor(pcRun);
    expect(giverOf('laser', 1, pcStart.run, pcStart.fight, id => pcStart.run.weapons.includes(id))).toBe('relic:union-zenith-prism');
    const zpZero: LabRunState = { ...pcRun, attrs: { ...pcRun.attrs, uniqueCount: 0, rainbowCount: 2 } };
    expect(giverOf('laser', 1, zpZero, pcStart.fight, id => zpZero.weapons.includes(id))).toBe('weapon:prismatic-ray');

    // 5. overvolt-coil:A skips Steel & Shape-Wild deck cards
    const ocDeck: LabDeckCard[] = [
      { id: 'steel-1', shape: 'oval', color: 'red', number: 1, shading: 'solid', material: 'steel' },
      { id: 'swild-1', shape: 'diamond', color: 'green', number: 2, shading: 'solid', wildMask: { shape: true } },
      ...createInitialRunDeck(() => 0.4).filter(c => c.shape === 'squiggle'),
    ];
    const ocRun: LabRunState = {
      ...alBase,
      weapons: ['overvolt-coil'],
      evolvedWeapons: ['overvolt-coil'],
      evolvedBranches: { 'overvolt-coil': 'A' },
      weaponSlots: [{ uid: 'w-oc', id: 'overvolt-coil', evolvedBranch: 'A', level: 5 }],
      deck: ocDeck,
    };
    const ocStart = startLabFloor(ocRun, { foeMaxHpOverride: 99999 });
    const ocBoard = makeCleanBoard({
      0: { shape: 'squiggle', color: 'red', number: 1 },
      1: { shape: 'squiggle', color: 'green', number: 2 },
      2: { shape: 'squiggle', color: 'purple', number: 3 },
    });
    const ocRes = resolveLabMatch(
      ocStart.run,
      { ...ocStart.fight, board: ocBoard, activeAttributes: ['shape', 'color', 'number'], baseAttributes: ['shape', 'color', 'number'] },
      [ocBoard[0], ocBoard[1], ocBoard[2]]
    );
    expect(ocRes.run.deck?.find(d => d.id === 'steel-1')?.shape).toBe('oval');
    expect(ocRes.run.deck?.find(d => d.id === 'swild-1')?.shape).toBe('diamond');

    // 6. craft-mirror-3 prefers non-Glass partner over Glass partner
    const mirDeck: LabDeckCard[] = [
      { id: 'd-copy', shape: 'oval', color: 'red', number: 1, shading: 'solid', bonusPoints: 33, stamps: ['mirror'] },
      { id: 'd-glass', shape: 'oval', color: 'red', number: 1, shading: 'solid', material: 'glass' },
      { id: 'd-plain', shape: 'oval', color: 'red', number: 1, shading: 'solid', material: 'paper' },
      ...createInitialRunDeck(() => 0.5).slice(3),
    ];
    const mirStart = startLabFloor({ ...alBase, weapons: [], weaponSlots: undefined, deck: mirDeck }, { foeMaxHpOverride: 99999 });
    const mirBoard = makeCleanBoard({
      0: { deckCardId: 'd-copy', bonusPoints: 33, stamps: ['mirror'] },
      1: { deckCardId: 'd-glass', material: 'glass' },
      2: { deckCardId: 'd-plain', material: 'paper' },
    });
    const mirRes = resolveLabMatch(
      mirStart.run,
      { ...mirStart.fight, board: mirBoard, activeAttributes: ['shape', 'color'], baseAttributes: ['shape', 'color'] },
      [mirBoard[0], mirBoard[1], mirBoard[2]]
    );
    // Plain partner survived and received the copy (not lost to Glass shatter!)
    expect(mirRes.run.deck?.find(d => d.id === 'd-plain')?.bonusPoints).toBe(33);

    // 7. craft-links-2 respects maxEffectiveStartingLinks = 3 on trash-compactor:B
    const scRun: LabRunState = {
      ...alBase,
      weapons: ['trash-compactor'],
      evolvedWeapons: ['trash-compactor'],
      evolvedBranches: { 'trash-compactor': 'B' },
      weaponSlots: [{ uid: 'w-tc', id: 'trash-compactor', evolvedBranch: 'B', level: 1 }],
      attrs: { ...alBase.attrs, startingLinks: 3, nextRelicDuplicate: 1 },
    };
    expect(maxEffectiveStartingLinks(scRun)).toBe(3);
    expect(labCraftHasEffect(scRun, 'craft-links-2')).toBe(false);
    expect(computeLabLiveStats({ ...scRun, attrs: { ...scRun.attrs, startingLinks: 5 } }, null).activeLinks).toBe(3);
    const scAt2: LabRunState = { ...scRun, attrs: { ...scRun.attrs, startingLinks: 2, nextRelicDuplicate: 1 } };
    expect(canDuplicateShopOffer(scAt2, { kind: 'craft', itemId: 'craft-links-2', sold: false })).toBe(false);

    // 8. craft-bolt-8 & craft-repaint-8 honor 0.40 DNA cap in labCraftHasEffect / canDuplicateShopOffer
    const cappedDeck: LabDeckCard[] = [
      ...Array.from({ length: 6 }, (_, i) => ({ id: `sq-${i}`, shape: 'squiggle' as const, color: 'red' as const, number: 1 as const, shading: 'solid' as const })),
      ...Array.from({ length: 9 }, (_, i) => ({ id: `ov-${i}`, shape: 'oval' as const, color: 'red' as const, number: 1 as const, shading: 'solid' as const })),
    ];
    const cappedRun: LabRunState = { ...alBase, deck: cappedDeck };
    // Max identical DNA for 15 cards = floor(15 * 0.4) = 6; squiggle-red-1-solid is already at 6/6!
    expect(labCraftHasEffect(cappedRun, 'craft-bolt-8')).toBe(false);

    // 9. buyLabCraftAction rejects already-echo_well & dormant slots
    const ewRun: LabRunState = {
      ...alBase,
      coins: 200,
      boardSlotStamps: ['echo_well', 'none', 'none', 'none', 'cairn', 'none', 'none', 'none', 'none', 'none', 'none', 'none', 'none', 'none', 'none', 'none', 'none', 'none'],
    };
    expect(buyLabCraftAction(ewRun, { kind: 'pop_off_stamp', stamp: 'echo_well' }, 0).applied).toBe(false);
    expect(buyLabCraftAction(ewRun, { kind: 'pop_off_stamp', stamp: 'echo_well' }, 15).applied).toBe(false);

    // 10. tar-detonator never stamps Sticky onto Spike Trap cards
    const tarRun: LabRunState = {
      ...alBase,
      weapons: [],
      weaponSlots: undefined,
      relics: ['tar-detonator'],
    };
    const tarStart = startLabFloor(tarRun, { foeMaxHpOverride: 99999 });
    const tarBoard = makeCleanBoard(
      Object.fromEntries(Array.from({ length: 12 }, (_, i) => [i, i >= 3 ? { isTrapSpike: true } : {}]))
    );
    const tarRes = resolveLabMatch(
      tarStart.run,
      { ...tarStart.fight, matches: 1, board: tarBoard, activeAttributes: ['shape', 'color'], baseAttributes: ['shape', 'color'] },
      [tarBoard[0], tarBoard[1], tarBoard[2]]
    );
    for (const c of tarRes.fight.board) {
      if (c.isTrapSpike) expect(c.stickyCharges ?? 0).toBe(0);
    }
  });
});

describe('Round 9 engine fixes', () => {
  /** Challenging run with a live Bombed Chest Dare on slot 0 of a clean board (Match [0,1,2] is a valid Set). */
  const armBombedChest = (seed: number, relics: string[], hearts: number) => {
    const dareBase = createLabRunForFighter('Corgi', seed);
    const activated = activateCrimsonDare(
      { ...dareBase, difficulty: 'challenging', floor: 3, coins: 100, weapons: [], weaponSlots: undefined, relics, pendingTreasure: null } as RunWithDare,
      'bombed_chest',
      'challenging',
      createCrimsonDareRuntimeState()
    );
    expect(activated.ok).toBe(true);
    const dareStart = startLabFloor({ ...activated.run, dareRuntime: activated.dareRuntime } as RunWithDare);
    const board = makeCleanBoard({ 0: { isBombedChest: true } });
    const fight: FightWithDare = {
      ...dareStart.fight,
      board,
      shields: 0,
      activeAttributes: ['shape', 'color'],
      baseAttributes: ['shape', 'color'],
      dareRuntime: {
        ...((dareStart.fight as FightWithDare).dareRuntime ?? createCrimsonDareRuntimeState()),
        bombedChest: { slot: 0, cardId: board[0].id, armedAtMs: 0, fuseMs: 12_000 },
      },
    };
    return { run: { ...dareStart.run, hearts, pendingTreasure: null } as LabRunState, fight, board };
  };

  it('R9 P1: a lethal self-hit on a killing Match is a defeat, never a 0-heart Victory', () => {
    const { run, fight, board } = armBombedChest(9001, [], 1);
    const res = resolveLabMatch(run, { ...fight, foeHp: 1, foeMaxHp: 5 }, [board[0], board[1], board[2]]);
    expect(res.fight.foeHp).toBeLessThanOrEqual(0);
    expect(res.run.hearts).toBeLessThanOrEqual(0);
    expect(res.fight.status).toBe('lost');
    expect(res.run.phase).toBe('defeat');
  });

  it('R9 P1: a Dare chest is claimed before the Phoenix wipe (hidden chest pays Chest Bonus) and the wipe prunes its Links', () => {
    const armed = armBombedChest(9002, ['phoenix-feather'], 1);
    const { board } = armed;
    const hiddenSlot = 7;
    const fight: FightWithDare = {
      ...armed.fight,
      foeHp: 99999,
      foeMaxHp: 99999,
      hiddenChestSlot: hiddenSlot,
      hiddenChestFound: false,
      connections: [
        { id: 'l-6-7', positionA: 6, positionB: 7 },
        { id: 'l-9-10', positionA: 9, positionB: 10 },
      ] as LabFightState['connections'],
    };
    const res = resolveLabMatch(armed.run, fight, [board[0], board[1], board[2]]);
    expect(res.fight.phoenixUsedThisFight).toBe(true);
    // The Dare's chest is kept, and the uncovered hidden chest pays the fallback instead of eating it.
    expect(res.run.pendingTreasure).toBeTruthy();
    expect(res.steps.some(s => s.sourceName === 'Chest Bonus!' && s.coinsDelta === 25)).toBe(true);
    expect(res.fight.hiddenChestSlot ?? null).toBeNull();
    // Links touching wiped slots are gone.
    expect(res.fight.connections.some(e => [6, 7, 9, 10].includes(e.positionA) || [6, 7, 9, 10].includes(e.positionB))).toBe(false);
  });

  it('R9 P1: clone-mirror after a same-Match Copy Mark clones the card actually matched, never a hybrid', () => {
    const base = createLabRunForFighter('Corgi', 9003, { difficulty: 'standard' });
    const mirrorSrc: LabDeckCard = { id: 'd-src', shape: 'oval', color: 'red', number: 2, shading: 'open', material: 'paper', stamps: ['mirror'] };
    const glassMid: LabDeckCard = { id: 'd-mid', shape: 'diamond', color: 'red', number: 2, shading: 'solid', material: 'glass' };
    const anchor: LabDeckCard = { id: 'd-anchor', shape: 'squiggle', color: 'red', number: 3, shading: 'solid', material: 'paper' };
    const rest = (base.deck ?? []).filter(d => !(d.color === 'red' && d.shape === 'squiggle' && d.number === 3 && d.shading === 'solid'));
    const run: LabRunState = {
      ...base,
      deck: [mirrorSrc, glassMid, anchor, ...rest],
      weapons: ['clone-mirror'],
      evolvedWeapons: ['clone-mirror'],
      evolvedBranches: { 'clone-mirror': 'A' },
      weaponSlots: [{ uid: 'w-cm', id: 'clone-mirror', evolvedBranch: 'A', level: 5 }],
      relics: [],
    };
    const started = startLabFloor(run);
    const board = makeCleanBoard({
      0: { deckCardId: 'd-src', stamps: ['mirror'] },
      1: { deckCardId: 'd-mid', material: 'glass' },
      2: { deckCardId: 'd-anchor' },
    });
    const res = resolveLabMatch(
      started.run,
      { ...started.fight, board, foeHp: 99999, foeMaxHp: 99999, activeAttributes: ['shape', 'color'], baseAttributes: ['shape', 'color'] },
      [board[0], board[1], board[2]]
    );
    expect(res.steps.some(s => s.sourceName === 'Copy Mark')).toBe(true);
    // The anchor's deck DNA was rewritten by the Copy Mark...
    const rewritten = res.run.deck!.find(d => d.id === 'd-anchor')!;
    expect(rewritten.shape).toBe('oval');
    // ...but the clones are of the squiggle / 3 / solid card the player matched, with no copied Mirror stamp.
    const clones = res.run.deck!.filter(d => d.id.startsWith('deck-clone-'));
    expect(clones.length).toBeGreaterThan(0);
    for (const c of clones) {
      expect({ shape: c.shape, color: c.color, number: c.number, shading: c.shading }).toEqual({ shape: 'squiggle', color: 'red', number: 3, shading: 'solid' });
      expect(c.stamps ?? []).not.toContain('mirror');
    }
  });

  it('R9 P1: Orchards never carry Sticky coats, a ripe Sticky Chrysalis harvests, and Sticky Coat is dead on hazard-only decks', () => {
    // 1. Opening Orchards strip Sticky even on an all-Sticky deck (with Double-Dip Sap inflating board Sticky).
    const base = createLabRunForFighter('Corgi', 9004, { difficulty: 'standard' });
    const stickyDeck = (base.deck ?? []).map(d => ({ ...d, stickyCharges: 2, stamps: [...(d.stamps ?? []), 'sticky' as const] }));
    const orchardStart = startLabFloor({ ...base, deck: stickyDeck, weapons: [], weaponSlots: undefined, relics: ['piggy-nest', 'double-dip-sap'] });
    const nest = orchardStart.fight.board.find(c => c.orchardKind === 'piggy_nest');
    expect(nest).toBeDefined();
    expect(nest!.stickyCharges ?? 0).toBeLessThanOrEqual(1);
    expect(nest!.health ?? 1).toBeLessThanOrEqual(1);

    // Mixed deck: the Orchard prefers a non-Sticky card.
    const mixedDeck = (base.deck ?? []).map((d, i) => (i % 2 === 0 ? { ...d, stickyCharges: 2 } : d));
    for (const seed of [1, 2, 3, 4, 5]) {
      const mixedStart = startLabFloor({ ...createLabRunForFighter('Corgi', 9100 + seed), deck: mixedDeck, weapons: [], weaponSlots: undefined, relics: ['piggy-nest'] });
      const mixedNest = mixedStart.fight.board.find(c => c.orchardKind === 'piggy_nest');
      if (!mixedNest) continue;
      expect(mixedNest.stickyCharges ?? 0).toBeLessThanOrEqual(1);
    }

    // 2. A ripe Chrysalis that somehow carries Sticky still harvests (never stays for a second ×3).
    const chrysStart = startLabFloor({ ...base, weapons: [], weaponSlots: undefined, relics: ['prism-chrysalis'] });
    const board = makeCleanBoard({ 0: { orchardKind: 'chrysalis', orchardStacks: 3, stickyCharges: 2, health: 2 } });
    const chrysId = board[0].id;
    const res = resolveLabMatch(
      chrysStart.run,
      { ...chrysStart.fight, board, foeHp: 99999, foeMaxHp: 99999, activeAttributes: ['shape', 'color'], baseAttributes: ['shape', 'color'] },
      [board[0], board[1], board[2]]
    );
    expect(res.fight.board.some(c => c.id === chrysId && c.orchardKind === 'chrysalis' && (c.orchardStacks ?? 0) >= 3)).toBe(false);

    // 3. Sticky Coat has no effect when only Chrysalis / Spike / Dare-chest cards are left to coat.
    const hazardDeck: LabDeckCard[] = (base.deck ?? []).slice(0, 18).map((d, i) =>
      i % 3 === 0 ? { ...d, isChrysalis: true } : i % 3 === 1 ? { ...d, isTrapSpike: true } : { ...d, isCursedChest: true }
    );
    expect(labCraftHasEffect({ ...base, deck: hazardDeck }, 'craft-sticky-7')).toBe(false);
    expect(labCraftHasEffect({ ...base, deck: [...hazardDeck, { ...(base.deck ?? [])[20], id: 'plain-left' }] }, 'craft-sticky-7')).toBe(true);
  });

  it('R9 P1: 0-target Laser, Bounce, and Wipe emit no +0 step or Laser Mint coins', () => {
    const base = createLabRunForFighter('Corgi', 9005, { difficulty: 'standard' });
    // Laser on an all-Steel row 0 with hidden chest at slot 0: uncovers chest, emits no Laser step / Laser Mint.
    const laserRun: LabRunState = {
      ...base,
      weapons: ['prismatic-ray'],
      weaponSlots: [{ uid: 'w-ray', id: 'prismatic-ray', level: 5 }],
      relics: ['laser-mint'],
      attrs: { ...base.attrs, bonusLaserPct: 200 },
    };
    const lStart = startLabFloor(laserRun, { foeMaxHpOverride: 99999 });
    // Match slots 3,4,5 (row 1); row 0 [0,1,2] is all Steel + hiddenChestSlot=0.
    const lBoard = makeCleanBoard({
      0: { material: 'steel' },
      1: { material: 'steel' },
      2: { material: 'steel' },
      3: { shape: 'oval', color: 'red', number: 1, shading: 'solid' },
      4: { shape: 'diamond', color: 'red', number: 2, shading: 'solid' },
      5: { shape: 'squiggle', color: 'red', number: 3, shading: 'solid' },
    });
    const lRes = resolveLabMatch(
      lStart.run,
      { ...lStart.fight, board: lBoard, hiddenChestSlot: 0, activeAttributes: ['shape', 'color'], baseAttributes: ['shape', 'color'] },
      [lBoard[3], lBoard[4], lBoard[5]]
    );
    expect(lRes.run.pendingTreasure).toBeTruthy();
    expect(lRes.steps.filter(s => s.kind === 'laser' && s.affectedSlots.length === 0)).toHaveLength(0);
    expect(lRes.steps.filter(s => s.sourceRef === 'relic:laser-mint' && s.affectedSlots.length === 0)).toHaveLength(0);

    // Bounce on an all-Steel board (refilled slots also Steel): emits no 0-card Bounce step.
    const steelDeck = (base.deck ?? []).map(d => ({ ...d, material: 'steel' as const }));
    const bounceRun: LabRunState = {
      ...base,
      deck: steelDeck,
      weapons: ['chaos-shard'],
      weaponSlots: [{ uid: 'w-cs', id: 'chaos-shard', level: 5 }],
      relics: [],
      attrs: { ...base.attrs, bonusRicochetPct: 200 },
    };
    const bStart = startLabFloor(bounceRun, { foeMaxHpOverride: 99999 });
    const bBoard = makeCleanBoard(
      Object.fromEntries(Array.from({ length: 9 }, (_, k) => [k + 3, { material: 'steel' as const }]))
    );
    const bRes = resolveLabMatch(
      bStart.run,
      { ...bStart.fight, board: bBoard, activeAttributes: ['shape', 'color'], baseAttributes: ['shape', 'color'] },
      [bBoard[0], bBoard[1], bBoard[2]]
    );
    expect(bRes.steps.filter(s => s.kind === 'ricochet' && s.affectedSlots.length === 0)).toHaveLength(0);
  });

  it('R9 P1: addRandomLinks skips unmatchable/Steel/Orchard/Wild/Bomb cards & keeps Link IDs unique', () => {
    const base = createLabRunForFighter('Corgi', 9006, { difficulty: 'standard' });
    const deckWithSteel = (base.deck ?? []).map((d, i) => (i < 6 ? { ...d, material: 'steel' as const } : d));
    const run: LabRunState = {
      ...base,
      deck: deckWithSteel,
      weapons: ['link-stone', 'wild-card'],
      weaponSlots: [
        { uid: 'w-ls', id: 'link-stone', level: 5 },
        { uid: 'w-wc', id: 'wild-card', level: 1 },
      ],
      relics: ['piggy-nest'],
      attrs: { ...base.attrs, startingLinks: 6 },
    };
    const started = startLabFloor(run, { foeMaxHpOverride: 99999 });
    for (const conn of started.fight.connections) {
      for (const pos of [conn.positionA, conn.positionB]) {
        const c = started.fight.board[pos];
        expect(c.material).not.toBe('steel');
        expect(c.orchardKind).toBeUndefined();
        expect(c.isWild).toBeFalsy();
        expect(c.isTrapBomb).toBeFalsy();
      }
    }
    const ids = started.fight.connections.map(c => c.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('R9 P1: Base Blast hits targeted hiddenChestSlot/Mine & Fire prefers Oil over non-oiled hidden chest', () => {
    const base = createLabRunForFighter('Corgi', 9007, { difficulty: 'standard' });
    // Base Blast aimed at hiddenChestSlot=4 hits slot 4 and collects the chest.
    const blastRun: LabRunState = {
      ...base,
      weapons: ['blast-powder'],
      weaponSlots: [{ uid: 'w-bp', id: 'blast-powder', level: 3 }],
      relics: [],
      attrs: { ...base.attrs, bonusBlastPct: 200 },
    };
    const bStart = startLabFloor(blastRun, { foeMaxHpOverride: 99999 });
    const bBoard = makeCleanBoard();
    const bRes = resolveLabMatch(
      bStart.run,
      { ...bStart.fight, board: bBoard, hiddenChestSlot: 4, activeAttributes: ['shape', 'color'], baseAttributes: ['shape', 'color'] },
      [bBoard[0], bBoard[1], bBoard[2]]
    );
    expect(bRes.run.pendingTreasure).toBeTruthy();

    // Fire with Oil at slot 7 and non-oiled hiddenChestSlot at slot 4 still ignites Oil at slot 7!
    const fireRun: LabRunState = {
      ...base,
      weapons: ['flint-spark', 'oil-canister'],
      evolvedWeapons: ['oil-canister'],
      evolvedBranches: { 'oil-canister': 'B' },
      weaponSlots: [
        { uid: 'w-fs', id: 'flint-spark', level: 1 },
        { uid: 'w-oc', id: 'oil-canister', evolvedBranch: 'B', level: 5 },
      ],
      relics: [],
      attrs: { ...base.attrs, bonusFirePct: 100 },
    };
    const fStart = startLabFloor(fireRun, { foeMaxHpOverride: 99999 });
    const fBoard = makeCleanBoard({ 7: { stamps: ['oil'] } });
    const fRes = resolveLabMatch(
      fStart.run,
      {
        ...fStart.fight,
        board: fBoard,
        hiddenChestSlot: 4,
        oiledSlots: [7],
        activeAttributes: ['shape', 'color'],
        baseAttributes: ['shape', 'color'],
      },
      [fBoard[0], fBoard[1], fBoard[2]]
    );
    const oilFire = fRes.steps.find(s => s.kind === 'fire');
    expect(oilFire).toBeDefined();
    expect(oilFire!.affectedSlots).toContain(7);
    // Oil Canister gets Damage Story credit when Flint Spark owns the Fire.
    expect(oilFire!.story?.boosts.some(b => b.ref === 'weapon:oil-canister')).toBe(true);
    expect(dealtBy(fRes.run, fRes.fight)['weapon:oil-canister'] ?? 0).toBeGreaterThan(0);
  });

  it('R9 P1/P2: Laser bends off ALL Mirrors in line & credits mirror-splitter in Damage Story', () => {
    const base = createLabRunForFighter('Corgi', 9008, { difficulty: 'standard' });
    const run: LabRunState = {
      ...base,
      weapons: ['prismatic-ray', 'mirror-splitter'],
      evolvedWeapons: ['mirror-splitter'],
      evolvedBranches: { 'mirror-splitter': 'B' },
      weaponSlots: [
        { uid: 'w-ray', id: 'prismatic-ray', level: 1 },
        { uid: 'w-ms', id: 'mirror-splitter', evolvedBranch: 'B', level: 5 },
      ],
      relics: [],
      attrs: { ...base.attrs, bonusLaserPct: 100 },
    };
    const started = startLabFloor(run, { foeMaxHpOverride: 99999 });
    // Match row 1 [3,4,5]; Mirrors on row 0 at slots 0 and 2 -> Laser row 0 bends down BOTH col 0 [0,3,6,9] AND col 2 [2,5,8,11]!
    const board = makeCleanBoard({
      0: { isMirrorSplitter: true },
      2: { isMirrorSplitter: true },
      3: { shape: 'oval', color: 'red', number: 1, shading: 'solid' },
      4: { shape: 'diamond', color: 'red', number: 2, shading: 'solid' },
      5: { shape: 'squiggle', color: 'red', number: 3, shading: 'solid' },
    });
    const res = resolveLabMatch(
      started.run,
      { ...started.fight, board, activeAttributes: ['shape', 'color'], baseAttributes: ['shape', 'color'] },
      [board[3], board[4], board[5]]
    );
    const laserStep = res.steps.find(s => s.kind === 'laser');
    expect(laserStep).toBeDefined();
    expect(laserStep!.affectedSlots).toEqual(expect.arrayContaining([6, 9, 8, 11]));
    expect(laserStep!.story?.boosts.some(b => b.ref === 'weapon:mirror-splitter')).toBe(true);
    expect(dealtBy(res.run, res.fight)['weapon:mirror-splitter'] ?? 0).toBeGreaterThan(0);
  });

  it('R9 P1/P2: untold never leaks onto reactive Phoenix wipe, dedups on (ref, role), and Avalanche Peak gets coreParts credit', () => {
    // 1. Platypus matching an All-Different Spike Trap at 1 heart -> Phoenix wipe must NOT wear unique-purist ×3.5!
    const platBase = createLabRunForFighter('Crafty Platypus', 9009, { difficulty: 'standard' });
    const pRun: LabRunState = {
      ...platBase,
      hearts: 1,
      weapons: [],
      weaponSlots: undefined,
      relics: ['phoenix-feather', 'unique-purist'],
    };
    const pStart = startLabFloor(pRun, { foeMaxHpOverride: 99999 });
    const pBoard = makeCleanBoard({
      0: { shape: 'oval', color: 'red', number: 1, shading: 'solid', isTrapSpike: true },
      1: { shape: 'diamond', color: 'green', number: 2, shading: 'solid' },
      2: { shape: 'squiggle', color: 'purple', number: 3, shading: 'solid' },
    });
    const pRes = resolveLabMatch(
      pStart.run,
      { ...pStart.fight, board: pBoard, shields: 0, activeAttributes: ['shape', 'color'], baseAttributes: ['shape', 'color'] },
      [pBoard[0], pBoard[1], pBoard[2]]
    );
    const phoenixStep = pRes.steps.find(s => s.sourceRef === 'relic:phoenix-feather');
    expect(phoenixStep).toBeDefined();
    expect(phoenixStep!.story?.boosts.some(b => b.ref === 'relic:unique-purist')).not.toBe(true);

    // 2. Avalanche Peak grown bonusBaseDmg gets relic:union-avalanche-peak credit in coreParts.
    const avBase = createLabRunForFighter('Corgi', 9010, { difficulty: 'standard' });
    const avRun: LabRunState = {
      ...avBase,
      weapons: [],
      weaponSlots: undefined,
      relics: ['union-avalanche-peak', 'pure-optics-rig'],
      attrs: { ...avBase.attrs, bonusBaseDmg: 45 },
    };
    const avStart = startLabFloor(avRun, { foeMaxHpOverride: 99999 });
    const avBoard = makeCleanBoard();
    const avRes = resolveLabMatch(
      avStart.run,
      { ...avStart.fight, board: avBoard, activeAttributes: ['shape', 'color'], baseAttributes: ['shape', 'color'] },
      [avBoard[0], avBoard[1], avBoard[2]]
    );
    expect(dealtBy(avRes.run, avRes.fight)['relic:union-avalanche-peak'] ?? 0).toBeGreaterThan(0);

    // 3. Platypus + blood-pact (at 3 hearts: ×1.5) + Crit retains BOTH the CRIT boost and the ×1.5 boost.
    const bpRun: LabRunState = {
      ...platBase,
      hearts: 3,
      weapons: ['chaos-shard'],
      weaponSlots: [{ uid: 'w-cs', id: 'chaos-shard', level: 1 }],
      relics: ['blood-pact'],
      attrs: { ...platBase.attrs, bonusRicochetPct: 100, bonusCritPct: 100 },
    };
    const bpStart = startLabFloor(bpRun, { foeMaxHpOverride: 99999 });
    const bpBoard = makeCleanBoard();
    const bpRes = resolveLabMatch(
      bpStart.run,
      { ...bpStart.fight, board: bpBoard, activeAttributes: ['shape', 'color'], baseAttributes: ['shape', 'color'] },
      [bpBoard[0], bpBoard[1], bpBoard[2]]
    );
    const bpBounce = bpRes.steps.find(s => s.kind === 'ricochet');
    expect(bpBounce?.story?.boosts.filter(b => b.ref === 'relic:blood-pact').length).toBeGreaterThanOrEqual(1);
    expect(bpBounce?.story?.boosts.some(b => b.ref === 'relic:blood-pact' && !b.say.includes('CRIT'))).toBe(true);
  });

  it('R9 P1/P2: Marks, Holo stampers, Confetti Nova, and Twin Kaleidoscope protect hazards; Bolt refill ignores Steel/Wild', () => {
    const base = createLabRunForFighter('Corgi', 9011, { difficulty: 'standard' });
    // 1. Opening Magnet marks never land on Spike Traps or Cursed Chests.
    const hazardDeck = (base.deck ?? []).map((d, i) => (i < 4 ? { ...d, isTrapSpike: true } : i < 6 ? { ...d, isCursedChest: true } : d));
    const mStart = startLabFloor({
      ...base,
      deck: hazardDeck,
      weapons: ['magnet'],
      evolvedWeapons: ['magnet'],
      evolvedBranches: { magnet: 'A' },
      weaponSlots: [{ uid: 'w-mag', id: 'magnet', evolvedBranch: 'A', level: 5 }],
      relics: [],
    });
    for (const c of mStart.fight.board) {
      if (c.isTrapSpike || c.isCursedChest) expect(isLabCardMarked(c)).toBe(false);
    }

    // 2. Confetti Nova on a full-Holo deck emits 0 bogus Holo step; on a board with Spikes, never upgrades Spikes.
    const fullHoloDeck = (base.deck ?? []).map(d => ({ ...d, holo: true }));
    const cnStart = startLabFloor({ ...base, deck: fullHoloDeck, weapons: [], weaponSlots: undefined, relics: ['confetti-nova'] });
    const cnBoard = makeCleanBoard({ 0: { stickyCharges: 1, health: 1 }, 4: { isTrapSpike: true, holo: false } });
    const cnRes = resolveLabMatch(
      cnStart.run,
      { ...cnStart.fight, board: cnBoard, foeHp: 99999, foeMaxHp: 99999, activeAttributes: ['shape', 'color'], baseAttributes: ['shape', 'color'] },
      [cnBoard[0], cnBoard[1], cnBoard[2]]
    );
    expect(cnRes.steps.some(s => s.sourceRef === 'relic:confetti-nova')).toBe(false);
    expect(cnRes.fight.board[4].holo).toBeFalsy();

    // 3. Twin Kaleidoscope never mutates a Spike Trap card.
    const tkStart = startLabFloor({ ...base, weapons: ['twin-seed'], weaponSlots: [{ uid: 'w-ts', id: 'twin-seed', level: 1 }], relics: ['union-twin-kaleidoscope'] });
    const tkBoard = makeCleanBoard({
      3: { isTrapSpike: true, shape: 'squiggle', color: 'purple' },
      4: { isTrapSpike: true, shape: 'squiggle', color: 'purple' },
      5: { isTrapSpike: true, shape: 'squiggle', color: 'purple' },
    });
    const tkRes = resolveLabMatch(
      tkStart.run,
      { ...tkStart.fight, board: tkBoard, foeHp: 99999, foeMaxHp: 99999, activeAttributes: ['shape', 'color'], baseAttributes: ['shape', 'color'] },
      [tkBoard[0], tkBoard[1], tkBoard[2]]
    );
    for (const s of [3, 4, 5]) {
      expect(tkRes.fight.board[s].isTrapSpike).toBe(true);
      expect(tkRes.fight.board[s].twinOf).toBeUndefined();
    }

    // 4. Overvolt Coil bolt refill counts only matchable visible bolts (not Steel squiggles in drawPile).
    const steelSquiggleDeck: LabDeckCard[] = (base.deck ?? []).map((d, i) =>
      i < 4 ? { ...d, shape: 'squiggle', material: 'steel' } : { ...d, shape: 'oval', material: 'paper' }
    );
    const ovStart = startLabFloor({
      ...base,
      deck: steelSquiggleDeck,
      weapons: ['overvolt-coil'],
      weaponSlots: [{ uid: 'w-ov', id: 'overvolt-coil', level: 1 }],
      relics: [],
    });
    const ovBoard = makeCleanBoard({
      0: { shape: 'squiggle', color: 'red' },
      1: { shape: 'squiggle', color: 'green' },
      2: { shape: 'squiggle', color: 'purple' },
      3: { shape: 'oval', color: 'red', material: 'paper' },
      4: { shape: 'oval', color: 'green', material: 'paper' },
      5: { shape: 'oval', color: 'purple', material: 'paper' },
    });
    const ovRes = resolveLabMatch(
      ovStart.run,
      {
        ...ovStart.fight,
        board: ovBoard,
        foeHp: 99999,
        foeMaxHp: 99999,
        activeAttributes: ['shape', 'color'],
        baseAttributes: ['shape', 'color'],
      },
      [ovBoard[0], ovBoard[1], ovBoard[2]]
    );
    const visibleMatchableBolts = ovRes.fight.board.filter(
      c => c.shape === 'squiggle' && !c.isWild && !c.wildMask?.shape && c.material !== 'steel'
    ).length;
    expect(visibleMatchableBolts).toBeGreaterThanOrEqual(2);
  });

  it('R9 P1/P2: World Brush re-checks live color trait after Clarity Lens & keeps twinOf when color unchanged', () => {
    const base = createLabRunForFighter('Corgi', 9012, { difficulty: 'standard' });
    // World Brush + Clarity Lens on Match #3 dropping 'color' must NOT claim to paint the board.
    const wbRun: LabRunState = {
      ...base,
      weapons: ['world-brush'],
      weaponSlots: [{ uid: 'w-wb', id: 'world-brush', level: 5 }],
      relics: ['clarity-lens'],
    };
    const wbStart = startLabFloor(wbRun, { foeMaxHpOverride: 99999 });
    const wbBoard = makeCleanBoard();
    const wbRes = resolveLabMatch(
      wbStart.run,
      {
        ...wbStart.fight,
        board: wbBoard,
        matches: 2,
        activeAttributes: ['shape', 'color'],
        baseAttributes: ['shape', 'color'],
      },
      [wbBoard[0], wbBoard[1], wbBoard[2]]
    );
    if (!wbRes.fight.activeAttributes.includes('color')) {
      expect(wbRes.steps.some(s => s.sourceRef === 'weapon:world-brush' && s.causeText.includes('Painted'))).toBe(false);
    }

    // World Brush painting red when slot 4 is already red preserves twinOf!
    const wbTwinStart = startLabFloor(
      { ...base, weapons: ['world-brush'], weaponSlots: [{ uid: 'w-wb', id: 'world-brush', level: 5 }], relics: [] },
      { foeMaxHpOverride: 99999 }
    );
    const tBoard = makeCleanBoard({
      4: { color: 'red', shape: 'oval', twinOf: 'c5' },
      5: { color: 'red', shape: 'oval', twinOf: 'c4' },
    });
    const tRes = resolveLabMatch(
      wbTwinStart.run,
      { ...wbTwinStart.fight, board: tBoard, activeAttributes: ['shape', 'color'], baseAttributes: ['shape', 'color'] },
      [tBoard[0], tBoard[1], tBoard[2]]
    );
    expect(tRes.fight.board[4].twinOf).toBe('c5');
    expect(tRes.fight.board[5].twinOf).toBe('c4');
  });

  it('R9 P1/P2: Pure Optics unity (tar-detonator, chest claim, anvil tokens, dead craft lock, unevolved, pricesPaid, summarizeLabBuild)', () => {
    const base = createLabRunForFighter('Corgi', 9013, { difficulty: 'standard' });
    const opticsRun: LabRunState = {
      ...base,
      floor: 4,
      weapons: ['blast-powder', 'magnet', 'prismatic-ray'],
      weaponSlots: [
        { uid: 'w-bp', id: 'blast-powder', level: 1 },
        { uid: 'w-mag', id: 'magnet', level: 1 },
        { uid: 'w-ray', id: 'prismatic-ray', level: 1 },
      ],
      relics: ['pure-optics-rig'],
      freeEvoTokens: 2,
    };
    // 1. tar-detonator is paused without a non-Blast sticky payoff, live with amber-hammer.
    expect(isOfferPausedByPureOptics(opticsRun, 'relic', 'tar-detonator')).toBe(true);
    expect(isOfferPausedByPureOptics({ ...opticsRun, relics: ['pure-optics-rig', 'amber-hammer'] }, 'relic', 'tar-detonator')).toBe(false);

    // 2. unevolvedOwnedWeaponIds excludes Pure-Optics-blocked blast-powder (leaving 2: magnet, prismatic-ray).
    expect(unevolvedOwnedWeaponIds(opticsRun)).toEqual(['magnet', 'prismatic-ray']);
    // evolveLabWeapon refuses to burn a Spark on blast-powder under Pure Optics.
    expect(evolveLabWeapon(opticsRun, 'blast-powder', 'A')).toBe(opticsRun);

    // 3. claimLabTreasureChoice refuses a paused weapon AND refuses master-anvil when unevolved <= freeEvoTokens.
    const chestRun: LabRunState = {
      ...opticsRun,
      pendingTreasure: {
        id: 'pt-r9',
        floor: 4,
        slotIndex: 0,
        peakRarity: 3,
        skipCoins: 25,
        choices: [
          { id: 'tc-0', kind: 'weapon', itemId: 'flint-spark', rarity: 2 },
          { id: 'tc-1', kind: 'relic', itemId: 'master-anvil', rarity: 3 },
        ],
      },
    };
    expect(claimLabTreasureChoice(chestRun, 0).claimed).toBeNull();
    expect(claimLabTreasureChoice(chestRun, 1).claimed).toBeNull();

    // 4. toggleLabShopLock refuses locking a dead craft ("Full").
    const fullLinksRun: LabRunState = {
      ...opticsRun,
      attrs: { ...opticsRun.attrs, startingLinks: 6 },
      shop: {
        rerollCost: 10,
        rerolls: 0,
        freeRerollsLeft: 0,
        baseFreeRerolls: 0,
        slotForgeCount: 0,
        linkForgeCount: 0,
        rarityOdds: [60, 25, 10, 5],
        offers: [{ id: 'so-0', kind: 'craft', itemId: 'craft-links-2', price: 15, sold: false, locked: false, rarity: 1 }],
      },
    };
    expect(toggleLabShopLock(fullLinksRun, 0).shop?.offers[0].locked).toBe(false);

    // 5. pricesPaid skips paused blast-powder's -50% Laser penalty, and summarizeLabBuild skips Magnet's moot Fire penalty + formats Super Crit.
    const stats = computeLabLiveStats({ ...opticsRun, attrs: { ...opticsRun.attrs, bonusCritPct: 240 } }, null);
    expect(stats.laserDamageMult).toBeGreaterThanOrEqual(1);
    const summary = summarizeLabBuild({ ...opticsRun, attrs: { ...opticsRun.attrs, bonusCritPct: 240 } }, null);
    expect(summary.modifiers.some(m => m.id === 'to-w-blast-powder')).toBe(false);
    expect(summary.modifiers.some(m => m.id === 'to-w-magnet')).toBe(false);
    expect(summary.modifiers.find(m => m.id === 'crit-chance')?.label).toContain('Super Crit');
    expect(summary.modifiers.find(m => m.id === 'crit-chance')?.label).toContain(`×${Math.round(superCritMultOf(240, stats.critMult) * 100) / 100}`);
  });

  it('R9 P2: Echo stat formatter, permanent-board Link cap, Neat Freak chest/witness, Corgi Sticky mirror, Capybara filter, Goose shine, Crossbow copy, Mine provenance', () => {
    const base = createLabRunForFighter('Corgi', 9014, { difficulty: 'standard' });
    // 1. formatLabStatValue('echo') reflects bounded maxEchoDepth (2× base, 3× Chain Reaction).
    const echo120 = computeLabLiveStats({ ...base, attrs: { ...base.attrs, bonusEchoPct: 120 } }, null);
    expect(formatLabStatValue('echo', echo120)).toBe('120% · 2×');
    const echo300 = computeLabLiveStats({ ...base, attrs: { ...base.attrs, bonusEchoPct: 300 } }, null);
    expect(formatLabStatValue('echo', echo300)).toBe('300% · 2× · ×1.25');
    const echoCR = computeLabLiveStats({ ...base, relics: ['chain-reaction'], attrs: { ...base.attrs, bonusEchoPct: 185 } }, null);
    expect(formatLabStatValue('echo', echoCR)).toBe('185% · 3×');

    // 2. maxEffectiveStartingLinks reflects permanent 9-card & 10-card boards (ignoring temporary tight_box_vow).
    expect(maxEffectiveStartingLinks({ ...base, relics: ['cramped-dynamite'] })).toBe(4);
    expect(maxEffectiveStartingLinks({ ...base, relics: ['unique-snowball'] })).toBe(5);
    expect(maxEffectiveStartingLinks({ ...base, activeDares: ['tight_box_vow'] })).toBe(6);

    // 3. Neat Freak finalizeLabBoardState remaps witnessSet & keeps hiddenChestSlot on the same card after sort.
    const nfRun: LabRunState = {
      ...base,
      weapons: ['neat-freak'],
      weaponSlots: [{ uid: 'w-nf', id: 'neat-freak', level: 1 }],
    };
    const nfStart = startLabFloor(nfRun, { foeMaxHpOverride: 99999 });
    const unsorted = makeCleanBoard({
      0: { shape: 'squiggle', color: 'purple', number: 3 },
      1: { shape: 'oval', color: 'red', number: 1 },
      2: { shape: 'diamond', color: 'green', number: 2 },
    });
    const chestCardId = unsorted[0].id;
    const finalized = finalizeLabBoardState({ ...nfStart.fight, board: unsorted, hiddenChestSlot: 0 }, nfStart.run, () => 0.42);
    expect(finalized.witnessSet).toHaveLength(3);
    expect(finalized.fight.board[finalized.fight.hiddenChestSlot!].id).toBe(chestCardId);

    // 4. Corgi matching Golden Ball on a Sticky/Piñata card mirrors Holo/Gold onto surviving fight.board[slot].
    const corgiStart = startLabFloor({ ...base, weapons: [], weaponSlots: undefined, relics: [] }, { foeMaxHpOverride: 99999 });
    const ballDeckId = corgiStart.run.deck![0].id;
    const cBoard = makeCleanBoard({
      0: { deckCardId: ballDeckId, isGoldenBall: true, stickyCharges: 2, health: 2, holo: false, material: 'paper' },
    });
    const cRes = resolveLabMatch(
      corgiStart.run,
      { ...corgiStart.fight, board: cBoard, goldenBallSlot: 0, goldenBallCardId: cBoard[0].id, activeAttributes: ['shape', 'color'], baseAttributes: ['shape', 'color'] },
      [cBoard[0], cBoard[1], cBoard[2]]
    );
    expect(cRes.fight.board[0].holo).toBe(true);
    expect(cRes.fight.board[0].material).toBe('gold');

    // 5. Chill Capybara deck bolt conversion skips Steel and Shape-Wild cards.
    const capyBase = createLabRunForFighter('Chill Capybara', 9015, { difficulty: 'standard' });
    const capyDeck: LabDeckCard[] = (capyBase.deck ?? []).map((d, i) =>
      i < 40 ? { ...d, shape: 'oval', material: 'steel' } : { ...d, shape: 'diamond', wildMask: { shape: true } }
    );
    const capyStart = startLabFloor({ ...capyBase, deck: capyDeck, weapons: [], weaponSlots: undefined, relics: [] }, { foeMaxHpOverride: 99999 });
    const capyBoard = makeCleanBoard({
      0: { shape: 'squiggle', color: 'red' },
      1: { shape: 'squiggle', color: 'green' },
      2: { shape: 'squiggle', color: 'purple' },
    });
    const capyRes = resolveLabMatch(
      capyStart.run,
      { ...capyStart.fight, board: capyBoard, activeAttributes: ['shape', 'color'], baseAttributes: ['shape', 'color'] },
      [capyBoard[0], capyBoard[1], capyBoard[2]]
    );
    expect(capyRes.run.deck!.some(d => d.shape === 'squiggle')).toBe(false);

    // 6. Golden Goose Base picks missing shine on Holo-only board (Gold) & :A on Glass-only board reports "Holo", not "Holo and Gold".
    const gooseBaseRun: LabRunState = {
      ...base,
      weapons: ['golden-goose'],
      weaponSlots: [{ uid: 'w-gg', id: 'golden-goose', level: 1 }],
      relics: [],
    };
    const ggStart = startLabFloor(gooseBaseRun, { foeMaxHpOverride: 99999 });
    const allHoloBoard = makeCleanBoard(
      Object.fromEntries([
        [6, { orchardKind: 'golden_egg' as const, goldenEgg: true, orchardStacks: 0 }],
        ...Array.from({ length: 12 }, (_, i) => [i, { holo: true, material: 'paper' as const }]).filter(([i]) => i !== 6),
      ])
    );
    const ggRes = resolveLabMatch(
      ggStart.run,
      { ...ggStart.fight, board: allHoloBoard, goldenEggSlot: 6, goldenEggCardId: allHoloBoard[6].id, activeAttributes: ['shape', 'color'], baseAttributes: ['shape', 'color'] },
      [allHoloBoard[0], allHoloBoard[1], allHoloBoard[2]]
    );
    expect(ggRes.fight.board.some(c => c.material === 'gold')).toBe(true);

    const ggARun: LabRunState = {
      ...gooseBaseRun,
      evolvedWeapons: ['golden-goose'],
      evolvedBranches: { 'golden-goose': 'A' },
      weaponSlots: [{ uid: 'w-gg', id: 'golden-goose', evolvedBranch: 'A', level: 1 }],
    };
    const ggAStart = startLabFloor(ggARun, { foeMaxHpOverride: 99999 });
    const allGlassBoard = makeCleanBoard(
      Object.fromEntries([
        [6, { orchardKind: 'golden_egg' as const, goldenEgg: true, orchardStacks: 0 }],
        ...Array.from({ length: 12 }, (_, i) => [i, { holo: false, material: 'glass' as const }]).filter(([i]) => i !== 6),
      ])
    );
    const ggARes = resolveLabMatch(
      ggAStart.run,
      { ...ggAStart.fight, board: allGlassBoard, goldenEggSlot: 6, goldenEggCardId: allGlassBoard[6].id, activeAttributes: ['shape', 'color'], baseAttributes: ['shape', 'color'] },
      [allGlassBoard[0], allGlassBoard[1], allGlassBoard[2]]
    );
    const hatchStep = ggARes.steps.find(s => s.sourceRef === 'weapon:golden-goose');
    expect(hatchStep?.causeText).toContain('Holo');
    expect(hatchStep?.causeText).not.toContain('Holo and Gold');

    // 7. Crossbow Sight causeText omits its own name & Laser popping a Powder card uses 'Powder Seal' (not 'Chain Mine Crater').
    const xbowRun: LabRunState = {
      ...base,
      weapons: ['crossbow-sight'],
      weaponSlots: [{ uid: 'w-xb', id: 'crossbow-sight', level: 1 }],
      relics: [],
    };
    const xbStart = startLabFloor(xbowRun, { foeMaxHpOverride: 99999 });
    const xbBoard = makeCleanBoard({ 0: { marked: true, magnet: true } });
    const xbRes = resolveLabMatch(
      xbStart.run,
      { ...xbStart.fight, board: xbBoard, activeAttributes: ['shape', 'color'], baseAttributes: ['shape', 'color'] },
      [xbBoard[0], xbBoard[1], xbBoard[2]]
    );
    const xbStep = xbRes.steps.find(s => s.sourceRef === 'weapon:crossbow-sight');
    expect(xbStep?.causeText).not.toContain('Crossbow Sight');

    const minePopRun: LabRunState = {
      ...base,
      weapons: ['prismatic-ray'],
      weaponSlots: [{ uid: 'w-ray', id: 'prismatic-ray', level: 1 }],
      relics: [],
      attrs: { ...base.attrs, bonusLaserPct: 100 },
    };
    const mpStart = startLabFloor(minePopRun, { foeMaxHpOverride: 99999 });
    const mpBoard = makeCleanBoard({ 4: { stamps: ['powder'] } });
    const mpRes = resolveLabMatch(
      mpStart.run,
      { ...mpStart.fight, board: mpBoard, activeAttributes: ['shape', 'color'], baseAttributes: ['shape', 'color'] },
      [mpBoard[0], mpBoard[1], mpBoard[2]]
    );
    const powderBlast = mpRes.steps.find(s => s.sourceRef === 'card:mine');
    if (powderBlast) {
      expect(powderBlast.sourceName).toBe('Powder Seal');
      expect(powderBlast.causeText).not.toContain('Nearby Mine chained');
    }

    // 8. summarizeLabBuild surfaces primed wild-card:B Joker's Deal.
    const jokerRun: LabRunState = {
      ...base,
      weapons: ['wild-card'],
      evolvedWeapons: ['wild-card'],
      evolvedBranches: { 'wild-card': 'B' },
      weaponSlots: [{ uid: 'w-wc', id: 'wild-card', evolvedBranch: 'B', level: 1 }],
    };
    const jStart = startLabFloor(jokerRun, { foeMaxHpOverride: 99999 });
    const jSummary = summarizeLabBuild(jStart.run, { ...jStart.fight, wildJokerNextDouble: true } as LabFightState);
    expect(jSummary.modifiers.some(m => m.id === 'wild-joker-primed')).toBe(true);
  });
});

describe('Round 10 Engine, BigBrain, HeroRules, AutoBuy, DamageStory & Catalog Fixes', () => {
  it('R10 #1: Pure Optics partial-vs-full pause, board size, laneCardCount, Ember Tiger & Understudy unity', () => {
    const base = createLabRunForFighter('Corgi', 10001, { difficulty: 'standard' });
    expect(PARTIAL_PURE_OPTICS_RELIC_IDS.has('crit-shrapnel')).toBe(true);
    expect(PARTIAL_PURE_OPTICS_RELIC_IDS.has('union-avalanche-peak')).toBe(true);

    // Partial relics stay unpaused for prices & summarizeLabBuild while still blocked as offers.
    const partialRun: LabRunState = {
      ...base,
      weapons: ['prismatic-ray'],
      weaponSlots: [{ uid: 'w-ray', id: 'prismatic-ray', level: 1 }],
      relics: ['pure-optics-rig', 'crit-shrapnel', 'union-avalanche-peak'],
    };
    expect(isOfferPausedByPureOptics(partialRun, 'relic', 'crit-shrapnel')).toBe(true);
    expect(isRelicFullyPausedByPureOptics(partialRun, 'crit-shrapnel')).toBe(false);
    expect(isRelicFullyPausedByPureOptics(partialRun, 'union-avalanche-peak')).toBe(false);
    const partialStats = computeLabLiveStats(partialRun, null);
    expect(partialStats.critPct).toBeGreaterThanOrEqual(15);
    expect(partialStats.bounceDamageMult).toBeCloseTo(0.5, 4);
    expect(partialStats.laserDamageMult).toBeCloseTo(2.05 * 0.5, 4);
    const partialSummary = summarizeLabBuild(partialRun, null);
    expect(partialSummary.modifiers.some(m => m.id === 'to-r-crit-shrapnel')).toBe(true);
    expect(partialSummary.modifiers.some(m => m.id === 'to-r-union-avalanche-peak')).toBe(true);

    // Fully paused board shrinkers (`cramped-dynamite`, `unique-snowball`) do NOT shrink board under Pure Optics.
    expect(targetLabBoardSize({ ...base, relics: ['cramped-dynamite', 'pure-optics-rig'] })).toBe(12);
    expect(targetLabBoardSize({ ...base, relics: ['unique-snowball', 'pure-optics-rig'] })).toBe(12);
    expect(targetLabBoardSize({ ...base, relics: ['cramped-dynamite'] })).toBe(9);
    expect(targetLabBoardSize({ ...base, relics: ['unique-snowball'] })).toBe(10);

    // `laneCardCount` skips paused weapons and fully paused relics (`union-nova-cannon`, `union-solar-refinery`, `pinball-bombs`).
    const laneRun: LabRunState = {
      ...base,
      weapons: ['prismatic-ray', 'blast-powder'],
      weaponSlots: [
        { uid: 'w0', id: 'prismatic-ray', level: 1 },
        { uid: 'w1', id: 'blast-powder', level: 1 },
      ],
      relics: ['pure-optics-rig', 'union-nova-cannon', 'union-solar-refinery', 'pinball-bombs'],
    };
    expect(laneCardCount(laneRun, 'laser')).toBe(2); // prismatic-ray + pure-optics-rig only
    expect(laneCardCount(laneRun, 'ricochet')).toBe(0); // pinball-bombs skipped

    // Banked Smelter's Echo & active Tar Detonator are NOT fully paused.
    expect(isRelicFullyPausedByPureOptics({ ...base, relics: ['pure-optics-rig', 'smelters-echo'], attrs: { ...base.attrs, smeltersEchoPct: 12 } }, 'smelters-echo')).toBe(false);
    expect(isRelicFullyPausedByPureOptics({ ...base, relics: ['pure-optics-rig', 'smelters-echo'], attrs: { ...base.attrs, smeltersEchoPct: 0 } }, 'smelters-echo')).toBe(true);
    expect(isRelicFullyPausedByPureOptics({ ...base, relics: ['pure-optics-rig', 'tar-detonator', 'amber-hammer'] }, 'tar-detonator')).toBe(false);
    expect(isRelicFullyPausedByPureOptics({ ...base, relics: ['pure-optics-rig', 'tar-detonator'] }, 'tar-detonator')).toBe(true);

    // Ember Tiger × Pure Optics Rig: no -10% non-Orange penalty, no Auto-Buy Fire bias, no dead 'fire'/'blast' matchedLane!
    expect(
      heroSetWorth('Ember Tiger', { isEcho: false, nth: 1, waitedMs: 1000, rainbow: true, bolts: false, orange: false, bonusCard: false, middle: false, pureOpticsLocked: true })
    ).toEqual({ mult: 1 });
    const tigerOptics: LabRunState = {
      ...createLabRunForFighter('Ember Tiger', 10002),
      weapons: ['prismatic-ray'],
      weaponSlots: [{ uid: 'w0', id: 'prismatic-ray', level: 1 }],
      relics: ['pure-optics-rig', 'amber-hammer'],
    };
    const repaintScore = scoreAutoBuyOffer(tigerOptics, { id: 'o-rep', kind: 'craft', itemId: 'craft-repaint-8', rarity: 1, price: 20, sold: false });
    expect(repaintScore.meta?.matchedLane).not.toBe('fire');
    expect(repaintScore.meta?.matchedLane).not.toBe('blast');
    const waltzScore = scoreAutoBuyOffer(tigerOptics, { id: 'o-cw', kind: 'relic', itemId: 'color-waltz', rarity: 2, price: 20, sold: false });
    expect(waltzScore.rejectReason).not.toBe('purist_clash');
    const tarScore = scoreAutoBuyOffer(tigerOptics, { id: 'o-tar', kind: 'relic', itemId: 'tar-detonator', rarity: 2, price: 0, gift: true, sold: false });
    expect(tarScore.meta?.matchedLane).not.toBe('blast');
    expect(tarScore.meta?.matchedLane).not.toBe('fire');

    // Understudy × Pure Optics Rig: skips paused weapons in copied indices, warns in status, and rejects Auto-Buy on 0 active weapons!
    const pausedUnderstudy: LabRunState = {
      ...base,
      weapons: ['blast-powder', 'understudy', 'flint-spark'],
      evolvedWeapons: ['understudy'],
      evolvedBranches: { understudy: 'A' },
      weaponSlots: [
        { uid: 'w0', id: 'blast-powder', level: 1 },
        { uid: 'w1', id: 'understudy', evolvedBranch: 'A', level: 1 },
        { uid: 'w2', id: 'flint-spark', level: 1 },
      ],
      relics: ['pure-optics-rig'],
    };
    expect([...understudyCopiedSlotIndices(pausedUnderstudy)]).toEqual([]);
    expect(understudyStatus(pausedUnderstudy)?.warn).toBe(true);
    const deadBeltOptics: LabRunState = {
      ...base,
      weapons: ['flint-spark', 'oil-canister'],
      weaponSlots: [
        { uid: 'w0', id: 'flint-spark', level: 1 },
        { uid: 'w1', id: 'oil-canister', level: 1 },
      ],
      relics: ['pure-optics-rig'],
    };
    expect(
      scoreAutoBuyOffer(deadBeltOptics, { id: 'o-und', kind: 'weapon', itemId: 'understudy', rarity: 3, price: 40, sold: false }).rejectReason
    ).toBe('understudy_slot0');
  });

  it('R10 #2: Dual Sticky strip on Orchards, unified Board Hazard/Brain exclusion (Links, Sticky, Oil/Mine, Paint, Gold, Goose, Bone, Rally, Echoes, BigBrain)', () => {
    const base = createLabRunForFighter('Corgi', 10010, { difficulty: 'big_brain' });

    // 1. Orchard planted onto Sticky-stamped card strips stickyCharges, health AND 'sticky' stamp!
    const stickyDeck = createInitialRunDeck(() => 0.11).map(c => ({ ...c, stickyCharges: 2, stamps: ['sticky' as const] }));
    const orchStart = startLabFloor(
      { ...base, difficulty: 'standard', deck: stickyDeck, weapons: ['greedy-chest', 'golden-goose', 'bonsai-sapling'], relics: ['piggy-nest'] },
      { foeMaxHpOverride: 99999 }
    );
    const orchards = orchStart.fight.board.filter(c => Boolean(c.orchardKind || c.goldenEgg || c.chest));
    expect(orchards.length).toBeGreaterThanOrEqual(3);
    for (const oc of orchards) {
      expect(oc.stickyCharges).toBeUndefined();
      expect(oc.health).toBeUndefined();
      expect(oc.stamps?.includes('sticky')).toBeFalsy();
    }

    // 2. Opening Links NEVER bind Brain cards, Bombed Chests, Cursed Chests, or Spike Traps!
    const linkRun: LabRunState = {
      ...base,
      floor: 6,
      selectedBossSlug: 'brain-emperor',
      activeDares: ['bombed_chest'],
      weapons: ['link-stone'],
      relics: ['tardigrade-shell'],
      attrs: { ...base.attrs, startingLinks: 6 },
    };
    for (let s = 0; s < 10; s++) {
      const started = startLabFloor({ ...linkRun, seed: 10020 + s, rngState: 10020 + s }, { foeMaxHpOverride: 99999 });
      for (const conn of started.fight.connections) {
        const a = started.fight.board[conn.positionA];
        const b = started.fight.board[conn.positionB];
        for (const c of [a, b]) {
          expect(c.isTrapSpike).toBeFalsy();
          expect(c.isTrapBomb).toBeFalsy();
          expect(c.isBombedChest).toBeFalsy();
          expect(c.isCursedChest).toBeFalsy();
          expect(c.isBrainCard).toBeFalsy();
        }
      }
    }

    // 3. Oil/Mine/Sticky/Gold/Paint/Pinata/Mirror skip hazards & Brains; Spike with oil/powder is NOT live!
    const hazRun: LabRunState = {
      ...base,
      difficulty: 'standard',
      weapons: ['paint-roller', 'world-brush', 'golden-goose', 'proximity-mine', 'oil-canister', 'mirror-splitter', 'pinata'],
      evolvedWeapons: ['paint-roller', 'world-brush', 'golden-goose'],
      evolvedBranches: { 'paint-roller': 'A', 'world-brush': 'B', 'golden-goose': 'A' },
      weaponSlots: [
        { uid: 'w0', id: 'paint-roller', evolvedBranch: 'A', level: 5 },
        { uid: 'w1', id: 'world-brush', evolvedBranch: 'B', level: 3 },
        { uid: 'w2', id: 'golden-goose', evolvedBranch: 'A', level: 3 },
        { uid: 'w3', id: 'proximity-mine', level: 3 },
        { uid: 'w4', id: 'oil-canister', level: 3 },
        { uid: 'w5', id: 'mirror-splitter', level: 3 },
        { uid: 'w6', id: 'pinata', level: 1 },
      ],
      relics: ['union-solar-refinery', 'union-chain-crater', 'union-confetti-keg', 'union-gilded-canvas', 'union-mural-master'],
    };
    const hazStart = startLabFloor(hazRun, { foeMaxHpOverride: 99999 });
    const hazBoard = makeCleanBoard({
      3: { isTrapSpike: true, stamps: ['oil', 'powder'] },
      4: { isTrapBomb: true },
      5: { isBrainCard: true },
      6: { isCursedChest: true },
      7: { isBombedChest: true, isTrapBomb: true },
      8: { orchardKind: 'golden_egg', goldenEgg: true, orchardStacks: 0 },
      9: { color: 'red', twinOf: 'c10' },
      10: { color: 'red', twinOf: 'c9' },
      11: { holo: true, material: 'gold' },
    });
    expect(isLabCardMarked(hazBoard[3])).toBe(false); // Spike + powder is NOT a live Mark!
    const hazRes = resolveLabMatch(
      hazStart.run,
      { ...hazStart.fight, board: hazBoard, goldenEggSlot: 8, goldenEggCardId: hazBoard[8].id, activeAttributes: ['shape', 'color'], baseAttributes: ['shape', 'color'] },
      [hazBoard[0], hazBoard[1], hazBoard[2]]
    );
    for (const hIdx of [3, 4, 5, 6, 7]) {
      const hc = hazRes.fight.board[hIdx];
      if (hc.isTrapSpike || hc.isTrapBomb || hc.isBrainCard || hc.isCursedChest || hc.isBombedChest) {
        expect(hc.holo).toBeFalsy();
        expect(hc.material).not.toBe('gold');
        expect(hc.stickyCharges).toBeUndefined();
        expect(hc.bounty).toBeUndefined();
      }
    }

    // 4. Paint Roller preserves twinOf on unchanged color & narrates "Boosted" on color-Wild-only targets (deferred past Clarity Lens)!
    const prRun: LabRunState = {
      ...base,
      difficulty: 'standard',
      weapons: ['paint-roller'],
      weaponSlots: [{ uid: 'w-pr', id: 'paint-roller', level: 1 }],
      relics: [],
    };
    const prStart = startLabFloor(prRun, { foeMaxHpOverride: 99999 });
    const wildColorBoard = makeCleanBoard(
      Object.fromEntries(Array.from({ length: 12 }, (_, i) => [i, i < 3 ? {} : { wildMask: { color: true } }]))
    );
    const prRes = resolveLabMatch(
      prStart.run,
      { ...prStart.fight, board: wildColorBoard, activeAttributes: ['shape', 'color'], baseAttributes: ['shape', 'color'] },
      [wildColorBoard[0], wildColorBoard[1], wildColorBoard[2]]
    );
    const prStep = prRes.steps.find(s => s.sourceRef === 'weapon:paint-roller');
    expect(prStep?.causeText).toContain('Boosted');
    expect(prStep?.causeText).not.toContain('Painted');

    // 5. Golden Goose skips already Holo+Gold cards (zero no-op hatches!).
    const allShinedDeck = createInitialRunDeck(() => 0.17).map(c => ({ ...c, holo: true, material: 'gold' as const }));
    const ggRun: LabRunState = {
      ...base,
      difficulty: 'standard',
      deck: allShinedDeck,
      weapons: ['golden-goose'],
      evolvedWeapons: ['golden-goose'],
      evolvedBranches: { 'golden-goose': 'A' },
      weaponSlots: [{ uid: 'w-gg', id: 'golden-goose', evolvedBranch: 'A', level: 1 }],
      relics: [],
    };
    const ggStart = startLabFloor(ggRun, { foeMaxHpOverride: 99999 });
    const alreadyShinedBoard = makeCleanBoard(
      Object.fromEntries(
        Array.from({ length: 12 }, (_, i) => [
          i,
          i === 6
            ? { orchardKind: 'golden_egg' as const, goldenEgg: true, orchardStacks: 0 }
            : { holo: true, material: 'gold' as const },
        ])
      )
    );
    const ggRes = resolveLabMatch(
      ggStart.run,
      { ...ggStart.fight, board: alreadyShinedBoard, goldenEggSlot: 6, goldenEggCardId: alreadyShinedBoard[6].id, activeAttributes: ['shape', 'color'], baseAttributes: ['shape', 'color'] },
      [alreadyShinedBoard[0], alreadyShinedBoard[1], alreadyShinedBoard[2]]
    );
    const ggStep = ggRes.steps.find(s => s.sourceRef === 'weapon:golden-goose');
    expect(ggStep?.causeText).not.toContain('Holo');
    expect(ggStep?.causeText).not.toContain('Gold');

    // 6. Rally Horn opening bolts skip wildMask?.shape and Orchards.
    const rhDeck: LabDeckCard[] = createInitialRunDeck(() => 0.33).map(c => ({ ...c, shape: 'oval' as const, wildMask: { shape: true as const } }));
    const rhStart = startLabFloor(
      { ...base, difficulty: 'standard', deck: rhDeck, weapons: ['rally-horn'], weaponSlots: [{ uid: 'w-rh', id: 'rally-horn', level: 5 }], relics: [] },
      { foeMaxHpOverride: 99999 }
    );
    expect(rhStart.fight.board.some(c => c.wildMask?.shape && c.shape === 'squiggle')).toBe(false);

    // 7. Golden Bone skips hazards and mirrors Holo+Gold onto surviving live Sticky card.
    const gbStart = startLabFloor(
      { ...base, difficulty: 'standard', weapons: [], weaponSlots: undefined, relics: ['golden-bone'] },
      { foeMaxHpOverride: 99999 }
    );
    const spikeId = gbStart.run.deck![0].id;
    const cleanId = gbStart.run.deck![1].id;
    gbStart.run.deck![0] = { ...gbStart.run.deck![0], isTrapSpike: true };
    const gbFightRt = gbStart.fight as LabFightRuntimeState;
    gbFightRt.deckState!.deck[0] = { ...gbFightRt.deckState!.deck[0], isTrapSpike: true };
    const gbBoard = makeCleanBoard({
      0: { deckCardId: spikeId, isTrapSpike: true },
      1: { deckCardId: cleanId, stickyCharges: 2, health: 2, holo: false, material: 'paper' },
    });
    const gbRes = resolveLabMatch(
      gbStart.run,
      { ...gbStart.fight, board: gbBoard, matches: 1, activeAttributes: ['shape', 'color'], baseAttributes: ['shape', 'color'] },
      [gbBoard[0], gbBoard[1], gbBoard[2]]
    );
    expect(gbRes.run.deck!.find(d => d.id === spikeId)?.material).not.toBe('gold');
    expect(gbRes.fight.board[1].holo).toBe(true);
    expect(gbRes.fight.board[1].material).toBe('gold');

    // 8. Phase-D Echo: early-slot Spike at slot 0 NEVER starves Echoes behind `limit: 32`!
    const echoRun: LabRunState = {
      ...base,
      difficulty: 'standard',
      weapons: ['echo-stone'],
      evolvedWeapons: ['echo-stone'],
      evolvedBranches: { 'echo-stone': 'A' },
      weaponSlots: [{ uid: 'w-es', id: 'echo-stone', evolvedBranch: 'A', level: 5 }],
      relics: [],
      attrs: { ...base.attrs, bonusEchoPct: 200 },
    };
    const echoStart = startLabFloor(echoRun, { foeMaxHpOverride: 99999 });
    // Painted dense all-same board with Spike at slot 0: >32 triples contain slot 0!
    const denseSpikeBoard = makeCleanBoard(
      Object.fromEntries(
        Array.from({ length: 12 }, (_, i) => [
          i,
          { shape: 'oval' as const, color: 'red' as const, ...(i === 0 ? { isTrapSpike: true } : {}) },
        ])
      )
    );
    const echoRes = resolveLabMatch(
      echoStart.run,
      { ...echoStart.fight, board: denseSpikeBoard, activeAttributes: ['shape', 'color'], baseAttributes: ['shape', 'color'] },
      [denseSpikeBoard[1], denseSpikeBoard[2], denseSpikeBoard[3]]
    );
    expect(echoRes.fight.echoesThisFight).toBeGreaterThanOrEqual(1);

    // 9. BigBrain deck stampers: hourglass_hoard skips Spike/Chrysalis; clockwork_snare skips Spike & prefers non-Cursed Chests!
    const bbDeck = createInitialRunDeck(() => 0.21);
    bbDeck[0] = { ...bbDeck[0], isTrapSpike: true };
    bbDeck[1] = { ...bbDeck[1], isChrysalis: true };
    const hhRes = activateCrimsonDare(
      { ...base, difficulty: 'big_brain', floor: 3, coins: 100, deck: bbDeck },
      'hourglass_hoard',
      'big_brain',
      createCrimsonDareRuntimeState()
    );
    expect(hhRes.ok).toBe(true);
    expect(hhRes.run.deck![0].isCursedChest).toBeFalsy();
    expect(hhRes.run.deck![1].isCursedChest).toBeFalsy();
    const cwDeckState = applyClockworkSnareRetriggersToDeckState(
      { deck: hhRes.run.deck!, drawPile: [], discardPile: [], nextCardSeq: 100, reshufflesThisSet: 0 },
      4
    );
    expect(cwDeckState.deck[0].retriggerCount ?? 0).toBe(0); // Spike skipped!
    const cursedWithReplay = cwDeckState.deck.filter(c => c.isCursedChest && (c.retriggerCount ?? 0) > 0);
    expect(cursedWithReplay.length).toBe(0); // Non-cursed cards preferred on Pass 1!
  });

  it('R10 #3: Crossbow Sight untold, Oil Canister Eternal Flame + Napalm whiff, Twin Joker Full Wild untold, Golden Catalyst Echo credit, reactive DamageStory', () => {
    const platBase = createLabRunForFighter('Crafty Platypus', 10030, { difficulty: 'standard' });

    // 1. Crossbow Sight on Crafty Platypus never fabricates CRIT ×2/×4 or steals credit to executioners-crown!
    const xbStart = startLabFloor(
      {
        ...platBase,
        weapons: ['crossbow-sight'],
        weaponSlots: [{ uid: 'w-xb', id: 'crossbow-sight', level: 1 }],
        relics: ['executioners-crown'],
      },
      { foeMaxHpOverride: 99999 }
    );
    const xbBoard = makeCleanBoard({ 0: { marked: true, magnet: true } });
    const xbRes = resolveLabMatch(
      xbStart.run,
      { ...xbStart.fight, board: xbBoard, activeAttributes: ['shape', 'color'], baseAttributes: ['shape', 'color'] },
      [xbBoard[0], xbBoard[1], xbBoard[2]]
    );
    const xbStep = xbRes.steps.find(s => s.sourceRef === 'weapon:crossbow-sight' && s.damageDelta > 0);
    expect(xbStep).toBeDefined();
    expect(xbStep?.story?.boosts.some(b => b.say.includes('CRIT'))).toBe(false);
    expect(dealtBy(xbRes.run, xbRes.fight)['relic:executioners-crown'] ?? 0).toBe(0);

    // 2. Oil Canister:B (Napalm Drum) suppresses Blast on 0-target Steel row AND keeps attribution under Eternal Flame 4th Fire!
    const oilRun: LabRunState = {
      ...createLabRunForFighter('Corgi', 10031, { difficulty: 'standard' }),
      weapons: ['oil-canister'],
      evolvedWeapons: ['oil-canister'],
      evolvedBranches: { 'oil-canister': 'B' },
      weaponSlots: [{ uid: 'w-oil', id: 'oil-canister', evolvedBranch: 'B', level: 1 }],
      relics: ['eternal-flame'],
    };
    const oilStart = startLabFloor(oilRun, { foeMaxHpOverride: 99999 });
    // All-Steel non-matched cards on row 0 -> row Fire whiffs (`burnedSlots.length === 0`) -> ZERO Napalm Blasts!
    const steelRowBoard = makeCleanBoard({
      0: { stamps: ['oil'] },
      3: { material: 'steel' },
      4: { material: 'steel' },
      5: { material: 'steel' },
    });
    // Row 0 is slots 0,1,2 -> after Wave 0 clears 0,1,2 and refills them, wait: slots 0,1,2 refill paper unless we put oil on slot 3? No: match 0,1,2 with oil on slot 0 -> row 0 is slots 0,1,2 which are paper. Instead match 0,3,6 where row 1 (slots 3,4,5) has steel on 4,5 and slot 3 refills? Better: put Steel on slots 1,2 and make slot 0 Sticky so 0 stays or test Eternal Flame separately; wait: for oil-match, Wave 0 refills 0,1,2 BEFORE Phase B! If deck is all Steel, 0,1,2 refill as Steel -> row 0 is 100% Steel!
    const allSteelDeck = oilStart.run.deck!.map(d => ({ ...d, material: 'steel' as const }));
    const whiffRes = resolveLabMatch(
      { ...oilStart.run, deck: allSteelDeck },
      {
        ...oilStart.fight,
        deckState: { deck: allSteelDeck, drawPile: [...allSteelDeck], discardPile: [], nextCardSeq: 500, reshufflesThisSet: 0 },
        board: steelRowBoard,
        firesThisFight: 0,
        activeAttributes: ['shape', 'color'],
        baseAttributes: ['shape', 'color'],
      } as LabFightRuntimeState,
      [steelRowBoard[0], steelRowBoard[1], steelRowBoard[2]]
    );
    expect(whiffRes.steps.filter(s => s.kind === 'fire').length).toBe(0);
    expect(whiffRes.steps.filter(s => s.kind === 'blast').length).toBe(0);

    // Eternal Flame 4th Fire on manual oil-match still credits weapon:oil-canister via oilStoryMult!
    const efBoard = makeCleanBoard({ 0: { stamps: ['oil'] } });
    const efRes = resolveLabMatch(
      oilStart.run,
      { ...oilStart.fight, board: efBoard, firesThisFight: 3, activeAttributes: ['shape', 'color'], baseAttributes: ['shape', 'color'] } as LabFightRuntimeState,
      [efBoard[0], efBoard[1], efBoard[2]]
    );
    const efStep = efRes.steps.find(s => s.kind === 'fire' && s.sourceRef === 'relic:eternal-flame');
    expect(efStep?.story?.boosts.some(b => b.ref === 'weapon:oil-canister')).toBe(true);
    expect(dealtBy(efRes.run, efRes.fight)['weapon:oil-canister'] ?? 0).toBeGreaterThan(0);

    // 3. Union Twin Joker on Crafty Platypus with Full Wild omits card:wild from untold (52 / 104 split!).
    const tjStart = startLabFloor(
      { ...platBase, weapons: [], weaponSlots: undefined, relics: ['union-twin-joker'] },
      { foeMaxHpOverride: 99999 }
    );
    const wildBoard = makeCleanBoard({ 0: { isWild: true } });
    const tjRes = resolveLabMatch(
      tjStart.run,
      { ...tjStart.fight, board: wildBoard, activeAttributes: ['shape', 'color'], baseAttributes: ['shape', 'color'] },
      [wildBoard[0], wildBoard[1], wildBoard[2]]
    );
    const tjStep = tjRes.steps.find(s => s.sourceRef === 'relic:union-twin-joker');
    expect(tjStep?.damageDelta).toBe(156);
    expect(tjStep?.story?.from).toBe(52);
    expect(tjStep?.story?.boosts.some(b => b.ref === 'card:wild')).toBe(false);
    expect(dealtBy(tjRes.run, tjRes.fight)['relic:union-twin-joker']).toBe(52);

    // 4. Golden Catalyst crossing 200¢ mid-Match does NOT steal Echo #1 credit from echo-stone!
    const gcBase = createLabRunForFighter('Corgi', 10032, { difficulty: 'standard' });
    const gcStart = startLabFloor(
      {
        ...gcBase,
        weapons: ['echo-stone'],
        weaponSlots: [{ uid: 'w-es', id: 'echo-stone', level: 5 }],
        relics: ['golden-catalyst'],
        attrs: { ...gcBase.attrs, bonusEchoPct: 100, totalCoinsEarned: 198 },
      },
      { foeMaxHpOverride: 99999 }
    );
    const gcBoard = makeCleanBoard();
    const gcRes = resolveLabMatch(
      gcStart.run,
      { ...gcStart.fight, board: gcBoard, activeAttributes: ['shape', 'color'], baseAttributes: ['shape', 'color'] },
      [gcBoard[0], gcBoard[1], gcBoard[2]]
    );
    expect(gcRes.run.attrs.totalCoinsEarned).toBeGreaterThanOrEqual(200);
    const firstEchoStep = gcRes.steps.find(s => s.kind === 'echo');
    expect(firstEchoStep?.sourceRef).toBe('weapon:echo-stone');

    // 5. Reactive Phoenix Feather wipe reconciled in Floor, Climb, and Co-Op DamageStory (incl. Match-0 KO!).
    const phxBase = createLabRunForFighter('Corgi', 10033, { difficulty: 'standard' });
    const phxStart = startLabFloor(
      { ...phxBase, hearts: 1, weapons: [], weaponSlots: undefined, relics: ['phoenix-feather'] },
      { foeMaxHpOverride: 99999 }
    );
    const phxAfterMistake = applyLabMistake(phxStart.run, { ...phxStart.fight, board: makeCleanBoard(), shields: 0 });
    expect(phxAfterMistake.phoenixSaved).toBe(true);
    const phxDmg = phxAfterMistake.fight.damageDealt;
    expect(phxDmg).toBeGreaterThan(0);

    const floorFromRaw = buildLabFloorDamageStory(phxAfterMistake.run, phxAfterMistake.fight.matchHistory, 1, 'Foe', phxAfterMistake.fight.sourceDamage);
    const floorFromCredited = buildLabFloorDamageStory(phxAfterMistake.run, phxAfterMistake.fight.matchHistory, 1, 'Foe', dealtBy(phxAfterMistake.run, phxAfterMistake.fight));
    expect(floorFromRaw.totalDamage).toBe(phxDmg);
    expect(floorFromCredited.totalDamage).toBe(phxDmg);
    expect(buildLabClimbDamageStory(phxAfterMistake.run, phxAfterMistake.fight).totalDamage).toBe(phxDmg);
    expect(buildLabCoopDamageBreakdown(phxAfterMistake.run, phxAfterMistake.fight).totalDamage).toBe(phxDmg);
  });

  it('R10 #4: Big Brain KO Trap #2 guard, Dare chest step + bomb_explode events, Falling Tiles hiddenChestSlot, Clarity Lens KO gate, Horizon Monolith horizonStickyDmgPct, Chain Crater marks tag', () => {
    const base = createLabRunForFighter('Corgi', 10040, { difficulty: 'big_brain' });

    // 1. Catalog: union-chain-crater includes 'marks' in `to`.
    expect(LAB_RELIC_MAP.get('union-chain-crater')?.to).toEqual(['blast', 'marks']);

    // 2. Big Brain Trap #1 defused on KO settles reward & NEVER arms Trap #2 on dead boss!
    const bbStart = startLabFloor(
      { ...base, floor: 3, activeDares: ['guillotine_crown'] },
      { foeMaxHpOverride: 99999 }
    );
    const armed = armLethalDareTrap(bbStart.fight, 'guillotine_crown', 'big_brain', () => 0.25, 'Corgi', createCrimsonDareRuntimeState(), 0);
    expect(armed.armed).toBe(true);
    const trapSlot = armed.trapSlot!;
    const trapCard = armed.fight.board[trapSlot];
    const koDare = resolveCrimsonDareOnMatch(
      bbStart.run,
      { ...armed.fight, foeHp: 0 },
      armed.dareRuntime,
      { matchedSlots: [trapSlot], matchedCards: [trapCard], foeDefeated: true, heroId: 'Corgi' },
      'big_brain',
      () => 0.25
    );
    expect(koDare.dareRuntime.lethalTrap).toBeNull();
    expect(koDare.armedNow).toEqual([]);
    expect(koDare.trapsDefused).toEqual(['guillotine_crown']);
    expect(koDare.bonusDmgPctGranted).toBe(45);

    // 3. Bombed Chest expiry pushes bomb_explode event in tickLabFightEnemy; matching it pushes bomb_explode + LAB_CHEST_BADGE in resolveLabMatch!
    const bcStart = startLabFloor(
      { ...base, floor: 3, activeDares: ['bombed_chest'], weapons: [], weaponSlots: undefined, relics: [] },
      { foeMaxHpOverride: 99999 }
    );
    const bcArmed = armBombedChestDare(bcStart.fight, 'big_brain', () => 0.25, 'Corgi', createCrimsonDareRuntimeState(), 0);
    expect(bcArmed.armed).toBe(true);
    const expiredTick = tickLabFightEnemy(
      { ...bcArmed.fight, dareRuntime: bcArmed.dareRuntime, shields: 1 } as LabFightState,
      { ...bcStart.run, dareRuntime: bcArmed.dareRuntime } as LabRunState,
      (bcArmed.dareRuntime.bombedChest?.fuseMs ?? 30_000) + 1000
    );
    expect(expiredTick.events.some(e => e.type === 'bomb_explode')).toBe(true);

    const bcMatchStart = startLabFloor(
      { ...base, floor: 3, activeDares: ['bombed_chest'], weapons: [], weaponSlots: undefined, relics: [] },
      { foeMaxHpOverride: 99999 }
    );
    const bcBoard = makeCleanBoard();
    const bcMatchedArmed = armBombedChestDare({ ...bcMatchStart.fight, board: bcBoard, activeAttributes: ['shape', 'color'], baseAttributes: ['shape', 'color'] }, 'big_brain', () => 0.1, 'Corgi', createCrimsonDareRuntimeState(), 0);
    const bcSlot = bcMatchedArmed.trapSlot!;
    const bcSet = findValidLabSets(bcMatchedArmed.fight.board, ['shape', 'color']).find(s => s.some(c => c.id === bcMatchedArmed.fight.board[bcSlot].id))!;
    const bcMatchRes = resolveLabMatch(
      { ...bcMatchStart.run, dareRuntime: bcMatchedArmed.dareRuntime } as LabRunState,
      { ...bcMatchedArmed.fight, dareRuntime: bcMatchedArmed.dareRuntime, shields: 0 } as LabFightState,
      bcSet
    );
    expect(bcMatchRes.foeEvents?.some(e => e.type === 'bomb_explode')).toBe(true);
    expect(bcMatchRes.steps.some(s => s.badge === LAB_CHEST_BADGE)).toBe(true);
    expect(bcMatchRes.run.pendingTreasure).not.toBeNull();

    // 4. Falling Tiles gravity remaps fight.hiddenChestSlot!
    const ftStart = startLabFloor(
      { ...base, difficulty: 'standard', weapons: ['falling-tiles'], weaponSlots: [{ uid: 'w-ft', id: 'falling-tiles', level: 1 }], relics: [] },
      { foeMaxHpOverride: 99999 }
    );
    const ftBoard = makeCleanBoard({
      5: { material: 'steel' }, // col 2 row 1
      8: { shape: 'diamond', color: 'green' }, // col 2 row 2 (carries hiddenChestSlot!)
      9: { shape: 'oval', color: 'red' },
      10: { shape: 'oval', color: 'green' },
      11: { shape: 'oval', color: 'purple' }, // col 2 row 3 (matched & cleared -> slot 8 falls to 11!)
    });
    const chestCardId = ftBoard[8].id;
    const ftRes = resolveLabMatch(
      ftStart.run,
      { ...ftStart.fight, board: ftBoard, hiddenChestSlot: 8, hiddenChestFound: false, activeAttributes: ['shape', 'color'], baseAttributes: ['shape', 'color'] },
      [ftBoard[9], ftBoard[10], ftBoard[11]]
    );
    expect(ftRes.fight.hiddenChestSlot).toBe(11);
    expect(ftRes.fight.board[11].id).toBe(chestCardId);

    // 5. Clarity Lens does NOT fire on a killing 3rd Match!
    const clStart = startLabFloor(
      { ...base, difficulty: 'standard', floor: 4, weapons: [], weaponSlots: undefined, relics: ['clarity-lens'] },
      { foeMaxHpOverride: 5 }
    );
    const clBoard = makeCleanBoard();
    const clRes = resolveLabMatch(
      clStart.run,
      { ...clStart.fight, board: clBoard, matches: 2, foeHp: 5, foeMaxHp: 5, activeAttributes: ['shape', 'color', 'number'], baseAttributes: ['shape', 'color', 'number'] },
      [clBoard[0], clBoard[1], clBoard[2]]
    );
    expect(clRes.foeDefeated).toBe(true);
    expect(clRes.fight.simplifiedTrait).toBeNull();
    expect(clRes.steps.some(s => s.sourceRef === 'relic:clarity-lens')).toBe(false);

    // 6. Horizon Monolith tracks exact banked `horizonStickyDmgPct` across Iron Bamboo, Retry & runSave!
    const hmRun: LabRunState = {
      ...base,
      difficulty: 'standard',
      weapons: ['field-stone'],
      evolvedWeapons: ['field-stone'],
      evolvedBranches: { 'field-stone': 'B' },
      weaponSlots: [{ uid: 'w-fs', id: 'field-stone', evolvedBranch: 'B', level: 1 }],
      relics: ['iron-bamboo'],
    };
    const hmStart = startLabFloor(hmRun, { foeMaxHpOverride: 99999 });
    const hmBoard = makeCleanBoard({
      0: { stickyCharges: 1, health: 1 },
      1: { stickyCharges: 1, health: 1 },
      2: { stickyCharges: 1, health: 1 },
    });
    const hmRes = resolveLabMatch(
      hmStart.run,
      { ...hmStart.fight, board: hmBoard, activeAttributes: ['shape', 'color'], baseAttributes: ['shape', 'color'] },
      [hmBoard[0], hmBoard[1], hmBoard[2]]
    );
    const expectedAdd = WEAPON_UPGRADES['field-stone'].evoBPctPer3[0] * 2; // Iron Bamboo 2×
    expect(hmRes.run.horizonStickyCleared).toBe(3);
    expect(hmRes.run.horizonStickyDmgPct).toBe(expectedAdd);
    expect(hmRes.fight.horizonStickyDmgPct).toBe(expectedAdd);
    const sanitizedHm = sanitizeLabRun({ v: 1, run: hmRes.run, fight: hmRes.fight });
    expect(sanitizedHm?.run.horizonStickyDmgPct).toBe(expectedAdd);
    expect(sanitizedHm?.fight?.horizonStickyDmgPct).toBe(expectedAdd);
    const retriedHm = prepareRetryLabFloorRun(hmRes.run);
    expect(retriedHm?.horizonStickyDmgPct).toBe(0); // restored to pre-floor snapshot!
  });
});
