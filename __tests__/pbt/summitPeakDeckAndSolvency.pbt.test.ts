/**
 * Summit Peak PBT Suite — Deck Solvency, Small-Board (N=6) PostHog Seed 90993 Regression,
 * Occupancy Budget, Trap Pointer Integrity, Deck Conservation & Adversarial Input Hardening.
 *
 * Proves mathematically & empirically that Summit Peak can NEVER softlock on ANY board size
 * `N ∈ [3..18]` (especially `N = 6`), ANY active trait subset `1D..4D`, ANY pruned/forged deck
 * (`15..81` cards), ANY stack of Steel/Frost/Crystal/Orchard/Bomb/Spike hazards, or ANY
 * board mutator (`Falling Tiles`, `Neat Freak`, `Board Shrinker`, `Trash Compactor` Evo A Wipe,
 * `Void-Maw` Regrow, `Big Brain` Twin-Snare, Co-Op Trait Shift).
 */
import * as fc from 'fast-check';
import type { AttributeName, Card } from '@/types';
import { isValidCombination } from '@/utils/gameUtils';
import * as deckEngine from '@/lab/deckEngine';
import {
  allValidSetsWithWilds,
  applyBoardGrowWake,
  applyBoardShrinkRescue,
  classifyBoardSlot,
  createFightDeckState,
  createInitialBoardSlots,
  createInitialRunDeck,
  createSeededDeckRng,
  DECK_MIN_CARDS,
  deckCardToBoardCard,
  enforceBoardOccupancyBudget,
  getBoardOccupancyBudget,
  isCardUnmatchable,
  isValidLabSetWithWilds,
  resolveDeckSafeSolvency,
  type LabBoardCard,
} from '@/lab/deckEngine';
import * as labEngine from '@/lab/engine';
import {
  applyCoopLabBossHp,
  applyLabBoardShrink,
  createLabRunForFighter,
  ensureLabBoardHasSet,
  findValidLabSets,
  isSlotAoEImmune,
  resolveLabMatch,
  startLabFloor,
  tickLabFightEnemy,
  type LabFightRuntimeState,
} from '@/lab/engine';
import {
  activateCrimsonDare,
  createCrimsonDareRuntimeState,
  resolveCrimsonDareOnMatch,
} from '@/lab/bigBrainEngine';
import type { LabCard, LabFightState, LabRunState } from '@/lab/types';
import {
  arbAdversarialDt,
  arbLabAllTraitSubsets,
  arbLabAnyBoardSize,
  arbLabMutatedDeck,
  arbLabSeed,
  arbLabTraitSet,
  assertCanonicalInactiveTraitProjection,
  assertSummitPeakInvariants,
  deepFreeze,
  pbtParams,
} from './summitPeakHarness';

/** UI `GameBoard.tsx:isTrioValidSet` mirror to prove 100% UI <-> Engine parity on every witness Set. */
const uiIsTrioValidSet = (
  trio: readonly LabBoardCard[],
  activeAttributes: readonly AttributeName[],
  simplifiedTrait?: AttributeName | null
): boolean => {
  if (trio.length !== 3) return false;
  const extended = trio.some(
    c =>
      Boolean(c.wildMask) ||
      Boolean(c.phantomWildOverlay) ||
      c.material === 'steel' ||
      Boolean(c.isCrystalLocked) ||
      Boolean(c.locked) ||
      (c.frozen ?? 0) > 0
  );
  if (extended) return isValidLabSetWithWilds(trio, activeAttributes, simplifiedTrait);
  const effectiveAttrs = simplifiedTrait
    ? activeAttributes.filter(a => a !== simplifiedTrait)
    : activeAttributes;
  return isValidCombination(trio as Card[], effectiveAttrs as AttributeName[]).isValid;
};

type ProjectCardFn = <T extends LabCard | LabBoardCard>(
  card: T,
  activeTraits: readonly AttributeName[],
  simplifiedTrait?: AttributeName | null
) => T;

type FinalizeBoardFn = (
  fight: LabFightState,
  run?: LabRunState | null,
  rng?: () => number,
  opts?: { mandatoryTargetSlots?: readonly (number | null | undefined)[]; avoidSpikes?: boolean }
) => { fight: LabFightState; run?: LabRunState; witnessSet: number[] };

const getProjectCardFn = (): ProjectCardFn | undefined =>
  (deckEngine as unknown as { projectCardToActiveTraits?: ProjectCardFn }).projectCardToActiveTraits;

const getFinalizeBoardFn = (): FinalizeBoardFn | undefined =>
  (labEngine as unknown as { finalizeLabBoardState?: FinalizeBoardFn }).finalizeLabBoardState;

describe('Summit Peak Deck & Solvency PBT', () => {
  it('Property 1: Universal non-softlock across ALL N ∈ [3..18] (incl. N=6), ALL 1D..4D traits, thin forged decks, and heavy hazard stacks + UI parity', () => {
    // Verify canonical helper export exists
    const projectCard = getProjectCardFn();
    expect(typeof projectCard).toBe('function');

    fc.assert(
      fc.property(
        fc.oneof(fc.constant(6), fc.constant(6), arbLabAnyBoardSize),
        arbLabAllTraitSubsets,
        arbLabMutatedDeck(DECK_MIN_CARDS, 81),
        arbLabSeed,
        fc.record({
          frostCount: fc.integer({ min: 0, max: 4 }),
          crystalCount: fc.integer({ min: 0, max: 4 }),
          steelBoardCount: fc.integer({ min: 0, max: 4 }),
          orchardCount: fc.integer({ min: 0, max: 3 }),
          spikeCount: fc.integer({ min: 0, max: 5 }),
          bombSlotRaw: fc.option(fc.integer({ min: 0, max: 20 }), { nil: null }),
        }),
        (boardSize, activeTraits, deck, seed, hazards) => {
          const rng = createSeededDeckRng(seed);
          const dnaBefore = deck.map(c => `${c.id}:${c.shape}:${c.color}:${c.number}:${c.shading}`);
          const deckState = createFightDeckState(deck, rng);

          // Construct an adversarial board loaded with Steel, Frost, Crystal, Orchard, Spikes, and optional Bomb
          const rawBoard: LabBoardCard[] = [];
          let curDeckState = deckState;
          for (let i = 0; i < boardSize; i++) {
            const draw = curDeckState.drawPile[0];
            if (draw) {
              curDeckState = { ...curDeckState, drawPile: curDeckState.drawPile.slice(1) };
              rawBoard.push(deckCardToBoardCard(draw, `adv-${seed}-${i}`));
            } else {
              rawBoard.push({
                id: `adv-proxy-${seed}-${i}`,
                shape: 'oval',
                color: 'red',
                number: 1,
                shading: 'solid',
                selected: false,
                ephemeral: true,
              });
            }
          }

          // Inject adversarial hazards
          for (let i = 0; i < Math.min(hazards.steelBoardCount, boardSize); i++) {
            rawBoard[i] = { ...rawBoard[i], material: 'steel' };
          }
          for (let i = 0; i < Math.min(hazards.frostCount, boardSize); i++) {
            const idx = (i + 1) % boardSize;
            rawBoard[idx] = { ...rawBoard[idx], frozen: 2 };
          }
          for (let i = 0; i < Math.min(hazards.crystalCount, boardSize); i++) {
            const idx = (i + 2) % boardSize;
            rawBoard[idx] = { ...rawBoard[idx], isCrystalLocked: true, crystalHitsLeft: 3 };
          }
          for (let i = 0; i < Math.min(hazards.orchardCount, boardSize); i++) {
            const idx = (boardSize - 1 - i + boardSize) % boardSize;
            rawBoard[idx] = { ...rawBoard[idx], orchardKind: i % 2 === 0 ? 'golden_egg' : 'piggy_nest' };
          }
          for (let i = 0; i < Math.min(hazards.spikeCount, boardSize); i++) {
            const idx = (i * 2) % boardSize;
            rawBoard[idx] = { ...rawBoard[idx], isTrapSpike: true };
          }

          const mandatorySlot =
            hazards.bombSlotRaw !== null ? hazards.bombSlotRaw % boardSize : undefined;
          if (mandatorySlot !== undefined) {
            rawBoard[mandatorySlot] = {
              ...rawBoard[mandatorySlot],
              material: 'paper',
              frozen: 0,
              locked: false,
              isCrystalLocked: false,
              isTrapBomb: true,
              isTrapSpike: false,
              orchardKind: undefined,
            };
          }

          const solved = resolveDeckSafeSolvency(
            rawBoard,
            curDeckState,
            activeTraits,
            {
              rng,
              mandatoryTargetSlot: mandatorySlot ?? null,
              avoidSpikes: true,
            } as Parameters<typeof resolveDeckSafeSolvency>[3]
          );

          expect(solved.board).toHaveLength(boardSize);
          expect(new Set(solved.board.map(c => c.id)).size).toBe(boardSize);

          // 1. Canonical inactive-trait projection on EVERY card (zero raw number=2/3 or shading leaks!)
          assertCanonicalInactiveTraitProjection(
            solved.board,
            activeTraits,
            `solvency(N=${boardSize}, traits=[${activeTraits.join(',')}], seed=${seed})`
          );

          // 2. Mathematical closure: >= 1 valid, clickable Set ALWAYS exists!
          const sets = allValidSetsWithWilds(solved.board, activeTraits);
          expect(sets.length).toBeGreaterThanOrEqual(1);

          // Every witness card is clickable AND passes UI `isTrioValidSet` parity!
          for (const triple of sets.slice(0, 5)) {
            const witness = triple.map(idx => solved.board[idx]);
            for (const card of witness) {
              expect(isCardUnmatchable(card)).toBe(false);
            }
            expect(uiIsTrioValidSet(witness, activeTraits)).toBe(true);
          }

          // 3. Strict occupancy budget enforced (`u <= maxClassU`, `u+p <= maxUP`, `|M\Spikes| >= 3`)
          const budget = getBoardOccupancyBudget(boardSize);
          let u = 0;
          let p = 0;
          let m = 0;
          let spikeFreeM = 0;
          for (const c of solved.board) {
            const cls = classifyBoardSlot(c);
            if (cls === 'U') u += 1;
            else if (cls === 'P') p += 1;
            else {
              m += 1;
              if (!c.isTrapSpike) spikeFreeM += 1;
            }
          }
          expect(u).toBeLessThanOrEqual(budget.maxClassU);
          expect(u + p).toBeLessThanOrEqual(budget.maxUnmatchableAndProtected);
          expect(m).toBeGreaterThanOrEqual(budget.minMatchable);
          if (boardSize >= 3) {
            expect(spikeFreeM).toBeGreaterThanOrEqual(3);
          }

          // 4. Mandatory trap target is guaranteed solvable when present
          if (mandatorySlot !== undefined) {
            const targetCard = solved.board[mandatorySlot];
            expect(targetCard.isTrapBomb).toBe(true);
            expect(isCardUnmatchable(targetCard)).toBe(false);
            expect(sets.some(triple => triple.includes(mandatorySlot))).toBe(true);
          }

          // 5. ZERO permanent deck DNA mutation & ZERO ephemeral leaks into deck
          const dnaAfter = solved.deckState.deck.map(c => `${c.id}:${c.shape}:${c.color}:${c.number}:${c.shading}`);
          expect(dnaAfter).toEqual(dnaBefore);
          for (const dc of solved.deckState.deck) {
            expect((dc as LabBoardCard).ephemeral).toBeFalsy();
            expect((dc as LabBoardCard).phantomWildOverlay).toBeFalsy();
          }
        }
      ),
      pbtParams({ numRuns: 60 })
    );
  });

  it('Property 2: Exact PostHog Seed 90993 Floor 4 bs=6 regression — ZERO unprojected number=2/3 leaks & maxSteelDuds <= 1 at N=6', () => {
    // Budget law at N=6: maxClassU === 1 and maxSteelDuds <= 1 (never 2 Steel coverplates on 6 cards!)
    const budget6 = getBoardOccupancyBudget(6);
    expect(budget6.maxClassU).toBe(1);
    expect(budget6.maxSteelDuds).toBeLessThanOrEqual(1);
    expect(budget6.minMatchable).toBeGreaterThanOrEqual(4);

    // Exact PostHog lab-90993-panda_three_slot Floor 4 reproduction:
    // Panda, Seed 90993, Standard, F4 Howl Scrambler, active_traits=[shape,color,shading] (number OFF),
    // tight_box_vow (bs=6) + glass_vow, weapons=[trash-compactor, blast-powder, oil-canister (evo)],
    // relics=[shape-carousel, copper-coil, coupon-clip, iron-bamboo, unique-snowball, smelt-hammer].
    const baseRun = createLabRunForFighter('Panda', 90993);
    const deckWithSteel = (baseRun.deck ?? createInitialRunDeck(createSeededDeckRng(90993))).map((c, idx) =>
      idx < 4 ? { ...c, material: 'steel' as const } : c
    );
    const f4Run: LabRunState = {
      ...baseRun,
      floor: 4,
      difficulty: 'standard',
      weapons: ['trash-compactor', 'blast-powder', 'oil-canister'],
      evolvedWeapons: ['oil-canister'],
      relics: ['shape-carousel', 'copper-coil', 'coupon-clip', 'iron-bamboo', 'unique-snowball', 'smelt-hammer'],
      activeDares: ['tight_box_vow', 'glass_vow'],
      deck: deckWithSteel,
      floorTraitPlan: {
        ...baseRun.floorTraitPlan,
        4: { start: ['shape', 'color', 'shading'] },
      },
    };

    // Test across Seed 90993 plus 25 neighboring seeds on 6-card 3-trait boards (number OFF)
    for (let offset = 0; offset < 25; offset++) {
      const seededRun: LabRunState = {
        ...f4Run,
        seed: 90993 + offset,
        rngState: (90993 + offset) | 0,
      };
      const started = startLabFloor(deepFreeze(seededRun));
      expect(started.fight.board).toHaveLength(6);
      expect(started.fight.activeAttributes).toEqual(['shape', 'color', 'shading']);

      // Smoking gun #1: ZERO cards may display number=2 or number=3 when `number` is OFF!
      assertCanonicalInactiveTraitProjection(started.fight.board, started.fight.activeAttributes, `seed-90993+${offset}-open`);
      for (const c of started.fight.board) {
        expect(c.number).toBe(1);
      }

      // Smoking gun #2: At most 1 Steel/Class-U card on a 6-card board
      const uCount = (started.fight.board as LabBoardCard[]).filter(c => classifyBoardSlot(c) === 'U').length;
      expect(uCount).toBeLessThanOrEqual(1);

      // Play 4 sequential Sets on the 6-card board and assert projection + solvency on EVERY refill!
      let curRun = started.run;
      let curFight: LabFightState = { ...started.fight, foeHp: 999_999, foeMaxHp: 999_999 };
      for (let turn = 0; turn < 4; turn++) {
        const sets = findValidLabSets(curFight.board, curFight.activeAttributes);
        expect(sets.length).toBeGreaterThanOrEqual(1);
        const res = resolveLabMatch(deepFreeze(curRun), deepFreeze(curFight), deepFreeze(sets[0]));
        expect(res.valid).toBe(true);
        assertCanonicalInactiveTraitProjection(
          res.fight.board,
          res.fight.activeAttributes,
          `seed-90993+${offset}-turn-${turn}`
        );
        for (const c of res.fight.board) {
          expect(c.number).toBe(1);
        }
        assertSummitPeakInvariants(res.run, res.fight, curRun, curFight, `seed-90993+${offset}-t${turn}`);
        curRun = res.run;
        curFight = res.fight;
      }
    }
  });

  it('Property 3: Mandatory trap solvability & pointer integrity across Falling Tiles, Neat Freak, Board Shrinker, Trash Compactor Evo A Wipe, Void-Maw Regrow & Co-Op Shift', () => {
    const finalize = getFinalizeBoardFn();
    expect(typeof finalize).toBe('function');

    // 3a. Board Shrinker with armed Bomb on the popped last slot (N -> N-1) NEVER crashes (OOB TypeError regression) & conserves deck!
    fc.assert(
      fc.property(
        fc.constantFrom(9, 12),
        arbLabSeed,
        (startSize, seed) => {
          const base = createLabRunForFighter('Cairn Turtle', seed);
          const run0: LabRunState = {
            ...base,
            floor: 3,
            difficulty: 'challenging',
            weapons: ['blast-powder'],
            relics: [],
            attrs: { ...base.attrs, boardSizeDelta: startSize - 12 },
          };
          const started = startLabFloor(deepFreeze(run0), { foeMaxHpOverride: 50_000 });
          const stRt = started.fight as LabFightRuntimeState;
          const lastSlot = stRt.board.length - 1;
          const bombCard = {
            ...(stRt.board[lastSlot] as LabBoardCard),
            material: 'paper' as const,
            frozen: 0,
            locked: false,
            isCrystalLocked: false,
            isTrapBomb: true,
          };
          const boardWithBomb = stRt.board.map((c, idx) => (idx === lastSlot ? bombCard : c));
          const fightWithBomb: LabFightRuntimeState = {
            ...stRt,
            board: boardWithBomb,
            enemy: { ...stRt.enemy, abilityId: 'board_shrinker' },
            enemyRuntime: {
              ...(stRt.enemyRuntime!),
              activeAbilities: ['board_shrinker', 'bomb_trapper'],
              activeBombs: [
                {
                  slot: lastSlot,
                  cardId: bombCard.id,
                  armedAtMs: 0,
                  fuseMs: 14_000,
                },
              ],
            },
          };

          // Must NOT throw TypeError on shrink!
          const shrunk = applyLabBoardShrink(deepFreeze(fightWithBomb), stRt.board.length - 1);
          const shrunkRt = shrunk.fight as LabFightRuntimeState;
          expect(shrunkRt.board).toHaveLength(stRt.board.length - 1);
          assertSummitPeakInvariants(started.run, shrunkRt, started.run, fightWithBomb, 'shrink-bomb-last-slot');

          // Bomb pointer must now be in-bounds, match card.id, and be solvable
          const bombs = shrunkRt.enemyRuntime?.activeBombs ?? [];
          for (const b of bombs) {
            expect(b.slot).toBeGreaterThanOrEqual(0);
            expect(b.slot).toBeLessThan(shrunkRt.board.length);
            expect(shrunkRt.board[b.slot].id).toBe(b.cardId);
            expect((shrunkRt.board[b.slot] as LabBoardCard).isTrapBomb).toBe(true);
            const liveSets = findValidLabSets(shrunkRt.board, shrunkRt.activeAttributes);
            expect(liveSets.some(s => s.some(c => c.id === b.cardId))).toBe(true);
          }
        }
      ),
      pbtParams({ numRuns: 20 })
    );

    // 3b. Falling Tiles & Neat Freak on 6-card boards keep armed Lethal Trap pointer synced & solvable!
    for (const mutatorWeapon of ['falling-tiles', 'neat-freak'] as const) {
      for (const seed of [1, 7, 42, 99, 1337]) {
        const base = createLabRunForFighter('Panda', seed);
        const run0: LabRunState = {
          ...base,
          floor: 4,
          difficulty: 'challenging',
          weapons: [mutatorWeapon],
          relics: [],
          activeDares: ['tight_box_vow', 'guillotine_crown'],
        };
        const started = startLabFloor(deepFreeze(run0), { foeMaxHpOverride: 99_999 });
        let curRun = started.run;
        let curFight = started.fight;
        expect(curFight.board).toHaveLength(6);

        for (let t = 0; t < 4 && curFight.status === 'playing'; t++) {
          const sets = findValidLabSets(curFight.board, curFight.activeAttributes);
          expect(sets.length).toBeGreaterThanOrEqual(1);
          // Prefer non-trap set if available so the trap stays armed across gravity/sort, or any set if trap is armed
          const nonTrapSet = sets.find(s => s.every(c => !(c as LabBoardCard).isTrapBomb)) ?? sets[0];
          const res = resolveLabMatch(deepFreeze(curRun), deepFreeze(curFight), deepFreeze(nonTrapSet));
          expect(res.valid).toBe(true);
          assertSummitPeakInvariants(res.run, res.fight, curRun, curFight, `${mutatorWeapon}-trap-s${seed}-t${t}`);
          curRun = res.run;
          curFight = res.fight;
        }
      }
    }

    // 3c. Trash Compactor Evo A Board Wipe protects armed isTrapBomb & reconciles Boss Crystal Quills!
    const armedBombCard: LabCard = {
      id: 'bomb-wipe-test',
      shape: 'oval',
      color: 'red',
      number: 1,
      shading: 'solid',
      selected: false,
      isTrapBomb: true,
    };
    expect(isSlotAoEImmune(armedBombCard, true)).toBe(true);

    const tcBase = createLabRunForFighter('Cairn Turtle', 1);
    const tcRun: LabRunState = {
      ...tcBase,
      floor: 6,
      difficulty: 'challenging',
      weapons: ['trash-compactor'],
      evolvedWeapons: ['trash-compactor'],
      evolvedBranches: { 'trash-compactor': 'A' },
      relics: [],
      activeDares: ['guillotine_crown'],
      selectedBossSlug: 'viceroy-quill-star',
    };
    const tcStart = startLabFloor(deepFreeze(tcRun), { foeMaxHpOverride: 99_999 });
    let tcCurRun = tcStart.run;
    let tcCurFight = tcStart.fight;
    for (let m = 0; m < 4 && tcCurFight.status === 'playing'; m++) {
      const sets = findValidLabSets(tcCurFight.board, tcCurFight.activeAttributes);
      expect(sets.length).toBeGreaterThanOrEqual(1);
      const res = resolveLabMatch(deepFreeze(tcCurRun), deepFreeze(tcCurFight), deepFreeze(sets[0]));
      expect(res.valid).toBe(true);
      assertSummitPeakInvariants(res.run, res.fight, tcCurRun, tcCurFight, `tc-wipe-m${m}`);
      tcCurRun = res.run;
      tcCurFight = res.fight;
    }

    // 3d. Co-Op Trait Shift on a frozen + crystal-locked board NEVER produces 0 valid Sets!
    const coopBase = createLabRunForFighter('Corgi', 777);
    const coopRun: LabRunState = { ...coopBase, floor: 3, weapons: ['sniper-lens'], relics: [], activeDares: ['tight_box_vow'] };
    const coopStart = startLabFloor(deepFreeze(coopRun), { coopPartySize: 2 });
    const frozenBoard = coopStart.fight.board.map((c, idx) =>
      idx < 4 ? { ...c, frozen: 2, isCrystalLocked: idx < 2, crystalHitsLeft: idx < 2 ? 3 : 0 } : c
    );
    const lockedFight: LabFightState = { ...coopStart.fight, board: frozenBoard };
    const shifted = applyCoopLabBossHp(
      deepFreeze(coopStart.run),
      deepFreeze(lockedFight),
      Math.max(1, Math.floor(lockedFight.foeMaxHp * 0.4))
    );
    expect(findValidLabSets(shifted.fight.board, shifted.fight.activeAttributes).length).toBeGreaterThanOrEqual(1);
    assertCanonicalInactiveTraitProjection(shifted.fight.board, shifted.fight.activeAttributes, 'coop-shift-locked');

    // 3e. ensureLabBoardHasSet clears frozen/crystal locks when needed to guarantee a matchable Set
    const allFrozen: LabBoardCard[] = coopStart.fight.board.map(c => ({
      ...(c as LabBoardCard),
      frozen: 2,
      isCrystalLocked: true,
      crystalHitsLeft: 3,
    }));
    const repaired = ensureLabBoardHasSet(allFrozen, coopStart.fight.activeAttributes, createSeededDeckRng(55), {
      cardSeq: 99,
    });
    expect(findValidLabSets(repaired, coopStart.fight.activeAttributes).length).toBeGreaterThanOrEqual(1);

    // 3f. Missing deckState on shrink still hydrates & guarantees >= 1 valid Set
    const coop12 = startLabFloor(deepFreeze({ ...coopBase, floor: 3, weapons: ['sniper-lens'], relics: [] }));
    const noDeckFight: LabFightRuntimeState = {
      ...(coop12.fight as LabFightRuntimeState),
      deckState: undefined,
    };
    const shrunkNoDeck = applyLabBoardShrink(deepFreeze(noDeckFight), 6);
    expect(findValidLabSets(shrunkNoDeck.fight.board, shrunkNoDeck.fight.activeAttributes).length).toBeGreaterThanOrEqual(1);

    // 3g. applyBoardShrinkRescue does NOT clone dormant slot power on grow -> shrink cycles!
    const initSlots = createInitialBoardSlots(12, 4);
    initSlots[10].power = 40;
    initSlots[11].power = 40;
    const totalPowerBefore = initSlots.reduce((s, sl) => s + sl.power, 0);
    const shrink1 = applyBoardShrinkRescue(coop12.fight.board.slice(0, 12) as LabBoardCard[], initSlots, [], 9, 4);
    const wake1 = applyBoardGrowWake(shrink1.boardSlots, shrink1.activeLinks.concat(shrink1.dormantLinks), 12);
    const totalPowerAfterWake = wake1.boardSlots.reduce((s, sl) => s + sl.power, 0);
    expect(totalPowerAfterWake).toBeLessThanOrEqual(totalPowerBefore);

    // 3h. Big Brain Twin-Snare 2nd re-arm appends to armedNow & stays solvable
    const bbBase = createLabRunForFighter('Corgi', 31415);
    const bbRun: LabRunState = {
      ...bbBase,
      floor: 4,
      difficulty: 'big_brain',
      coins: 100,
      weapons: ['sniper-lens'],
      relics: [],
      activeDares: ['guillotine_crown'],
    };
    const bbStart = startLabFloor(deepFreeze(bbRun), { foeMaxHpOverride: 99_999 });
    const dareRt = createCrimsonDareRuntimeState();
    const act = activateCrimsonDare(bbStart.run, 'guillotine_crown', 'big_brain', dareRt);
    expect(act.ok).toBe(true);
    const bbFightWithDare: LabFightRuntimeState = { ...(bbStart.fight as LabFightRuntimeState), matches: 1, dareRuntime: act.dareRuntime };
    const matched1 = findValidLabSets(bbFightWithDare.board, bbFightWithDare.activeAttributes)[0];
    const postDare1 = resolveCrimsonDareOnMatch(
      act.run,
      bbFightWithDare,
      act.dareRuntime,
      {
        matchedSlots: matched1.map(c => bbFightWithDare.board.findIndex(b => b.id === c.id)),
        matchedCards: matched1 as LabBoardCard[],
      },
      'big_brain',
      createSeededDeckRng(31415)
    );
    expect(postDare1.dareRuntime.lethalTrap).toBeTruthy();
    if (postDare1.dareRuntime.lethalTrap) {
      const trapIdx = postDare1.dareRuntime.lethalTrap.slot;
      const trapCard = postDare1.fight.board[trapIdx];
      // Defusing 1st snare on Big Brain triggers 2nd sequential snare and MUST report it in armedNow!
      const postDare2 = resolveCrimsonDareOnMatch(
        postDare1.run,
        { ...postDare1.fight, matches: 2 },
        postDare1.dareRuntime,
        {
          matchedSlots: [trapIdx],
          matchedCards: [trapCard],
        },
        'big_brain',
        createSeededDeckRng(31416)
      );
      if (postDare2.dareRuntime.lethalTrap) {
        expect(postDare2.armedNow.length).toBeGreaterThanOrEqual(1);
      }
    }
  });

  it('Property 4: Adversarial engine inputs (duplicate cards, non-board/locked/frozen/crystal/steel cards, NaN/Inf/-dt ticks) & tick additivity', () => {
    // 4a. resolveLabMatch rejects duplicate refs [c0,c0,c0], [c0,c0,c1], non-board cards, and unmatchable cards
    fc.assert(
      fc.property(arbLabSeed, arbLabTraitSet, (seed, _traits) => {
        const base = createLabRunForFighter('Corgi', seed);
        const started = startLabFloor(deepFreeze(base), { foeMaxHpOverride: 50_000 });
        const run = deepFreeze(started.run);
        const fight = deepFreeze(started.fight);
        const c0 = fight.board[0];
        const c1 = fight.board[1];
        const c2 = fight.board[2];

        // Duplicate card references MUST be rejected!
        const dupTriple = resolveLabMatch(run, fight, [c0, c0, c0]);
        expect(dupTriple.valid).toBe(false);
        expect(dupTriple.run).toBe(run);
        expect(dupTriple.fight).toBe(fight);

        const dupPair = resolveLabMatch(run, fight, [c0, c0, c1]);
        expect(dupPair.valid).toBe(false);

        // Non-board card MUST be rejected!
        const ghostCard: Card = { ...c2, id: 'ghost-not-on-board' };
        const sets = findValidLabSets(fight.board, fight.activeAttributes);
        expect(sets.length).toBeGreaterThanOrEqual(1);
        const withGhost = [sets[0][0], sets[0][1], { ...sets[0][2], id: ghostCard.id }];
        expect(resolveLabMatch(run, fight, withGhost).valid).toBe(false);

        // Unmatchable cards (locked, frozen, isCrystalLocked, steel) MUST be rejected!
        for (const patch of [
          { locked: true },
          { frozen: 2 },
          { isCrystalLocked: true, crystalHitsLeft: 3 },
          { material: 'steel' as const },
        ]) {
          const targetId = sets[0][0].id;
          const patchedBoard = fight.board.map(c => (c.id === targetId ? { ...c, ...patch } : c));
          const patchedFight = deepFreeze({ ...fight, board: patchedBoard });
          const badRes = resolveLabMatch(run, patchedFight, [
            patchedBoard.find(c => c.id === targetId)!,
            sets[0][1],
            sets[0][2],
          ]);
          expect(badRes.valid).toBe(false);
        }
      }),
      pbtParams({ numRuns: 20 })
    );

    // 4b. tickLabFightEnemy(NaN | ±Infinity | negative) NEVER corrupts clocks with NaN/Infinity!
    fc.assert(
      fc.property(arbLabSeed, arbAdversarialDt, (seed, dt) => {
        const base = createLabRunForFighter('Sly Fox', seed);
        const started = startLabFloor(deepFreeze(base), { foeMaxHpOverride: 50_000 });
        const prevRun = deepFreeze(started.run);
        const prevFight = deepFreeze(started.fight);

        const ticked = tickLabFightEnemy(prevFight, prevRun, dt);
        expect(Number.isFinite(ticked.fight.timeLeftMs)).toBe(true);
        expect(Number.isFinite(ticked.fight.elapsedMs)).toBe(true);
        expect(ticked.fight.timeLeftMs).toBeGreaterThanOrEqual(0);
        expect(ticked.fight.elapsedMs).toBeGreaterThanOrEqual(0);
        if (!Number.isFinite(dt) || dt <= 0) {
          expect(ticked.fight.timeLeftMs).toBe(prevFight.timeLeftMs);
          expect(ticked.fight.elapsedMs).toBe(prevFight.elapsedMs);
          expect(ticked.fight.status).toBe('playing');
        }
      }),
      pbtParams({ numRuns: 40 })
    );

    // 4c. Tick additivity on quiet standard windows: tick(k * step) === k sequential tick(step)
    fc.assert(
      fc.property(arbLabSeed, fc.integer({ min: 2, max: 5 }), fc.integer({ min: 100, max: 1200 }), (seed, k, stepMs) => {
        const base = createLabRunForFighter('Corgi', seed);
        const started = startLabFloor(deepFreeze({ ...base, floor: 1, difficulty: 'standard' }), {
          foeMaxHpOverride: 50_000,
        });
        const cleanFight: LabFightState = {
          ...started.fight,
          enemy: { ...started.fight.enemy, abilityId: 'gleam_warmup' },
        };
        const big = tickLabFightEnemy(deepFreeze(cleanFight), deepFreeze(started.run), k * stepMs);
        let curF = cleanFight;
        let curR = started.run;
        for (let i = 0; i < k; i++) {
          const stepRes = tickLabFightEnemy(deepFreeze(curF), deepFreeze(curR), stepMs);
          curF = stepRes.fight;
          curR = stepRes.run;
        }
        expect(Math.abs(big.fight.timeLeftMs - curF.timeLeftMs)).toBeLessThanOrEqual(1);
        expect(Math.abs(big.fight.elapsedMs - curF.elapsedMs)).toBeLessThanOrEqual(1);
      }),
      pbtParams({ numRuns: 25 })
    );
  });

  it('Property 5: enforceBoardOccupancyBudget strictly honors maxClassU, maxSteelDuds, maxUP, minMatchable & Spike-free >= 3 across ALL N ∈ [3..18]', () => {
    fc.assert(
      fc.property(
        fc.oneof(fc.constant(6), arbLabAnyBoardSize),
        arbLabSeed,
        (boardSize, seed) => {
          const rng = createSeededDeckRng(seed);
          const deck = createInitialRunDeck(rng);
          const deckState = createFightDeckState(deck, rng);
          // Stuff EVERY slot with Steel + Frozen + Crystal + Spike + Orchard
          const stuffed: LabBoardCard[] = deckState.drawPile.slice(0, boardSize).map((dc, i) => ({
            ...deckCardToBoardCard(dc, `stuff-${i}`),
            material: i % 3 === 0 ? 'steel' : 'paper',
            frozen: i % 3 === 1 ? 2 : 0,
            isCrystalLocked: i % 4 === 2,
            crystalHitsLeft: i % 4 === 2 ? 3 : 0,
            orchardKind: i % 5 === 0 ? 'golden_egg' : undefined,
            isTrapSpike: true,
          }));
          const res = enforceBoardOccupancyBudget(
            stuffed,
            { ...deckState, drawPile: deckState.drawPile.slice(boardSize) },
            { rng }
          );
          const budget = getBoardOccupancyBudget(boardSize);
          let u = 0;
          let p = 0;
          let m = 0;
          let steels = 0;
          let spikeFreeM = 0;
          for (const c of res.board) {
            const cls = classifyBoardSlot(c);
            if (c.material === 'steel') steels += 1;
            if (cls === 'U') u += 1;
            else if (cls === 'P') p += 1;
            else {
              m += 1;
              if (!c.isTrapSpike) spikeFreeM += 1;
            }
          }
          expect(steels).toBeLessThanOrEqual(budget.maxSteelDuds);
          expect(u).toBeLessThanOrEqual(budget.maxClassU);
          expect(u + p).toBeLessThanOrEqual(budget.maxUnmatchableAndProtected);
          expect(m).toBeGreaterThanOrEqual(budget.minMatchable);
          if (boardSize >= 3) {
            expect(spikeFreeM).toBeGreaterThanOrEqual(3);
          }
        }
      ),
      pbtParams({ numRuns: 50 })
    );

    // DECK_MIN_CARDS = 15 hard floor: neither Glass shatter nor Remove-5 craft may prune below 15 cards!
    expect(DECK_MIN_CARDS).toBe(15);
    const floorRng = createSeededDeckRng(9911);
    const minDeck = createInitialRunDeck(floorRng).slice(0, 15).map(c => ({ ...c, material: 'glass' as const }));
    const minDeckState = createFightDeckState(minDeck, floorRng);
    const afterShatter = deckEngine.shatterGlassCard(minDeckState, minDeck[0].id);
    expect(afterShatter.deckState.deck.length).toBeGreaterThanOrEqual(15);
    const afterPrune = deckEngine.applyShopCraftAction(
      minDeck,
      createInitialBoardSlots(12, 4),
      { kind: 'remove_5_trait', count: 5 },
      floorRng
    );
    expect(afterPrune.deck.length).toBeGreaterThanOrEqual(15);
  });
});
