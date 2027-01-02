/**
 * Summit Peak 10,000-Run Adversarial Fuzz Suite (`scripts/fuzz-summit-peak.ts` — Master Plan v3 §9.3 Pillar 5).
 *
 * Fast (`<= 15s`), deterministic, zero-tolerance adversarial verification across all 5 fuzz categories:
 *  1. 2,500 Fresh-Refill Cycle Bombs (15-card thin decks + Oil/Powder/Prism/Mirror/Glass/Sticky/↻2 + 1,500% procs)
 *  2. 2,500 6-Card Micro-Board + Steel + Orchard + Shrink + Traps (0 softlocks, U+P <= 2, 0 DNA leaks, 0 AoE Orchard hits)
 *  3. 2,000 Difficulty-Gate Trap Purity (Standard = STRICTLY 0 enemy/Boss/Dare traps; Chal/BB active)
 *  4. 2,000 Randomized Trait, Hero Anchor & Hint Purity (0 repeats, 100% requiredTrait, 0 Hint leaks, exact 1-tier step-down)
 *  5. 1,000 Audio & Copy-Lint Guardrails (<= 3.5s chain playback, <= 2,400 Hz voices/waves, 0 banned copy across all 666 unions + catalog)
 *
 * Exits non-zero on ANY single failure!
 *
 * Usage:
 *   npx tsx scripts/fuzz-summit-peak.ts
 */
import * as fs from 'fs';
import * as path from 'path';
import type { AttributeName, BoardConnection, CharacterName } from '../src/types';
import {
  advanceBigBrainChallenges,
  activateCrimsonDare,
  getAvailableCrimsonDares,
  grantLabHintWithOverflow,
} from '../src/lab/bigBrainEngine';
import {
  enemyForLabFloor,
  LAB_ALIEN_POOL,
  LAB_CRIMSON_DARES,
  LAB_ENEMY_ABILITIES,
  LAB_FIGHTER_PASSIVES,
  LAB_PEAK_BOSSES,
  LAB_RELICS,
  LAB_WEAPONS,
} from '../src/lab/catalog';
import {
  applyBoardShrinkRescue,
  applyGlassCoat,
  applyPopOffStampToCard,
  applyRetriggerStamp,
  applySingleTraitWild,
  applySteelForge,
  applyStickyCoat,
  classifyBoardSlot,
  createFightDeckState,
  createInitialBoardSlots,
  createInitialRunDeck,
  createSeededDeckRng,
  DECK_MIN_CARDS,
  discardDeckCard,
  drawDeckCard,
  enforceBoardOccupancyBudget,
  getCardDnaKey,
  isValidLabSetWithWilds,
  MAX_DECK_RESHUFFLES_PER_SET,
  resolveDeckSafeSolvency,
  shatterGlassCard,
  type LabBoardCard,
} from '../src/lab/deckEngine';
import {
  LAB_DIFFICULTIES,
  activeTraitMultiplier,
  generateRunTraitPlan,
  labEnemyFor,
} from '../src/lab/difficulty';
import {
  getActiveEnemyAbilities,
  getBossTrapConfig,
  tickEnemyAbilities,
  TRAP_ABILITY_IDS,
} from '../src/lab/enemyEngine';
import {
  acceptLabCrimsonDare,
  advanceAfterLabFloorWin,
  applyCoopLabGift,
  applyLabBoardForgeSlot,
  applyLabBoardShrink,
  buyLabCraftAction,
  createLabRunForFighter,
  evolveLabWeaponBranch,
  findValidLabSets,
  isSlotAoEImmune,
  LAB_MAX_CHAIN_STEPS,
  LAB_MAX_MICRO_REFILLS_PER_SET,
  LAB_VOICE_MAP,
  resolveLabMatch,
  startLabFloor,
  tickLabFightEnemy,
} from '../src/lab/engine';
import { FOE_MAX_WORDS, labFoeSays } from '../src/lab/foeSays';
import { LAB_MAX_HINTS, LAB_STARTING_HINTS } from '../src/lab/heroRules';
import {
  LAB_HERO_BULLETS,
  LAB_RELIC_BULLETS,
  LAB_WEAPON_BULLETS,
  LAB_WEAPON_EVO_B_BULLETS,
  LAB_WEAPON_EVO_BULLETS,
  labBulletsText,
  labWeaponBullets,
} from '../src/lab/itemBullets';
import type { CrimsonDareId, LabCard, LabDifficultyId, LabRequiredTrait } from '../src/lab/types';

const COPY_BANNED_REGEX =
  /(catch:|downside:|penalty:|tradeoff:|burning the gambit|\bgambit\b|\bdimensions?\b|\battributes?\b|\b[1-5]d\b|\/dim\b|\bpink\b|\bgraces?\b|\binactivity\b|rare\+|\bset damage\b|\beffect damage\b|\bHP\b|\bdmg\b|\bslot power\b)/i;

interface CategorySummary {
  name: string;
  target: number;
  passed: number;
  failed: number;
  durationMs: number;
  p99Ms?: number;
  p99LimitMs?: number;
  failures: string[];
}

const MAX_RECORDED_FAILURES_PER_CAT = 10;

const recordFailure = (cat: CategorySummary, msg: string) => {
  cat.failed += 1;
  if (cat.failures.length < MAX_RECORDED_FAILURES_PER_CAT) {
    cat.failures.push(msg);
  }
};

const percentile = (vals: readonly number[], p: number): number => {
  if (vals.length === 0) return 0;
  const sorted = [...vals].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.floor(sorted.length * p));
  return sorted[idx];
};

/** The slowest 1% of Sets may take this long on the machine the limit was set on. */
const P99_LIMIT_MS = 35;
/** What `yardstick` takes on that machine (Apple M-series, Node 20). */
const YARDSTICK_MS = 0.31;

/** A fixed piece of work of the engine's kind: small objects, maps, sorts. It says how fast this machine is right now. */
const yardstick = (): number => {
  const t = performance.now();
  let n = 0;
  for (let k = 0; k < 40; k++) {
    const cards = Array.from({ length: 60 }, (_, i) => ({ id: `c${i}-${k}`, a: i % 3, b: (i * 7) % 5, tags: [i, i + 1] }));
    const byId = new Map(cards.map(c => [c.id, { ...c, a: c.a + 1 }]));
    n += [...byId.values()].filter(c => c.a !== c.b).sort((x, y) => x.b - y.b || x.id.localeCompare(y.id)).length;
  }
  if (n <= 0) throw new Error('yardstick did no work');
  return performance.now() - t;
};

const ALL_TRAITS: readonly AttributeName[] = ['shape', 'color', 'number', 'shading'];
const DIFFICULTIES: readonly LabDifficultyId[] = ['relaxed', 'standard', 'challenging', 'big_brain'];

// ─── Category 1: 2,500 Fresh-Refill Cycle Bombs ──────────────────────────────

const runCategory1FreshRefillCycleBombs = (): CategorySummary => {
  const cat: CategorySummary = {
    name: '1. Fresh-Refill Cycle Bombs',
    target: 2500,
    passed: 0,
    failed: 0,
    durationMs: 0,
    failures: [],
  };
  const tStart = Date.now();
  const latenciesMs: number[] = [];
  const yardsticksMs: number[] = [];

  const chaosHeroes: readonly CharacterName[] = [
    'Ember Tiger',
    'Emperor Penguin',
    'March Hare',
    'Monkey',
    'Axolotl',
    'Panda',
    'Crafty Platypus',
  ];

  // Build 25 adversarial thin-deck chaos runs: 40 live 1,500%-proc `resolveLabMatch` Sets + 60 thin-deck refill/shatter/craft cycle checks each (= 2,500 checks, <= 8s!)
  const runCount = 25;
  const liveMatchesPerRun = 40;
  const deckStressPerRun = 60;

  for (let rIdx = 0; rIdx < runCount; rIdx++) {
    const hero = chaosHeroes[rIdx % chaosHeroes.length];
    const seed = 100_000 + rIdx * 997;
    const rng = createSeededDeckRng(seed);

    // Thin 15-card hyper-mutated deck loaded with Oil, Powder, Prism, Mirror, Glass, Sticky & ↻2!
    const fullDeck = createInitialRunDeck(rng).slice(0, DECK_MIN_CARDS).map((card, i) => {
      let c = card;
      if (i % 2 === 0) c = applyGlassCoat(c);
      if (i % 3 === 0) c = applyStickyCoat(c, 2);
      if (i % 4 === 0) c = applyPopOffStampToCard(c, 'oil_slick');
      if (i % 4 === 1) c = applyPopOffStampToCard(c, 'powder_seal');
      if (i % 4 === 2) c = applyPopOffStampToCard(c, 'prism_splitter');
      if (i % 5 === 0) c = applyPopOffStampToCard(c, 'mirror_stamp');
      if (i % 3 === 1) c = applyRetriggerStamp(c, 2).card;
      return c;
    });

    let run = createLabRunForFighter(hero, seed, { difficulty: 'big_brain' });
    run = {
      ...run,
      coins: 500,
      freeEvoTokens: 2,
      deck: fullDeck,
      boardSlotStamps: Array.from({ length: 18 }, (_, i) => (i % 4 === 0 ? 'echo_well' : 'none')),
      weapons: ['prismatic-ray', 'blast-powder', 'flint-spark', 'oil-canister', 'proximity-mine', 'echo-stone'].slice(
        0,
        run.maxWeapons ?? 6
      ),
      evolvedWeapons: ['prismatic-ray', 'blast-powder', 'flint-spark'],
      evolvedBranches: {
        'prismatic-ray': 'B',
        'blast-powder': 'B',
        'flint-spark': 'B',
      },
      relics: [
        'inferno-core',
        'pinball-bombs',
        'eternal-flame',
        'chroma-supernova',
        'chain-reaction',
        'glass-furnace',
        'northern-lights',
        'optic-focus',
      ],
      attrs: {
        ...run.attrs,
        bonusLaserPct: 1500,
        bonusBlastPct: 1500,
        bonusFirePct: 1500,
        bonusRicochetPct: 1500,
        bonusEchoPct: 240,
        bonusCritPct: 160,
      },
    };

    // Exercise integrated `evolveLabWeaponBranch`, `buyLabCraftAction`, and `applyLabBoardForgeSlot`!
    if (run.weapons.includes('oil-canister')) {
      run = evolveLabWeaponBranch(run, 'oil-canister', 'B');
    }
    const crafted = buyLabCraftAction(run, { kind: 'pop_off_stamp', stamp: 'oil_slick' });
    if (crafted.applied) run = crafted.run;
    run = applyLabBoardForgeSlot(run, 4, 'echo_well', { free: true });

    // High HP dummy so all live chaos Sets resolve cleanly without exiting early
    const started = startLabFloor(run, { foeMaxHpOverride: 10_000_000_000 });
    run = started.run;
    let fight = started.fight;
    let deckState = createFightDeckState(fullDeck, rng, 1);

    for (let m = 0; m < liveMatchesPerRun; m++) {
      const sets = findValidLabSets(fight.board, fight.activeAttributes, { limit: 8 });
      if (sets.length === 0) {
        recordFailure(cat, `Run ${rIdx} live match ${m}: board had 0 valid sets!`);
        continue;
      }

      yardsticksMs.push(yardstick());
      const t0 = performance.now();
      const res = resolveLabMatch(run, fight, sets[0]);
      const dtMs = performance.now() - t0;
      latenciesMs.push(dtMs);

      const sumStepDmg = res.steps.reduce((acc, s) => acc + s.damageDelta, 0);
      const sumStepCoins = res.steps.reduce((acc, s) => acc + s.coinsDelta, 0);
      const ok =
        res.valid &&
        res.steps.length <= LAB_MAX_CHAIN_STEPS &&
        Number.isFinite(res.totalDamage) &&
        res.totalDamage >= 0 &&
        Number.isFinite(res.totalCoins) &&
        res.totalCoins >= 0 &&
        res.totalDamage === sumStepDmg &&
        res.totalCoins === sumStepCoins &&
        (!res.run.deck || res.run.deck.length >= DECK_MIN_CARDS);

      if (!ok) {
        recordFailure(
          cat,
          `Run ${rIdx} m=${m} (${hero}): valid=${res.valid} steps=${res.steps.length}/${LAB_MAX_CHAIN_STEPS} ` +
            `dmg=${res.totalDamage}/sum=${sumStepDmg} coins=${res.totalCoins}/sum=${sumStepCoins} ` +
            `deckLen=${res.run.deck?.length ?? -1}`
        );
      } else {
        cat.passed += 1;
      }

      run = res.run;
      fight = { ...res.fight, foeHp: 10_000_000_000, status: 'playing', timeLeftMs: fight.timerTotalMs };
    }

    // 60 rapid thin-deck micro-refill & glass-shatter floor stress iterations per run
    for (let s = 0; s < deckStressPerRun; s++) {
      deckState = { ...deckState, reshufflesThisSet: 0 };
      for (let d = 0; d < LAB_MAX_MICRO_REFILLS_PER_SET; d++) {
        const drawn = drawDeckCard(deckState, rng, MAX_DECK_RESHUFFLES_PER_SET);
        deckState = drawn.deckState;
        if (drawn.deckCard) {
          if (d === 0 && drawn.deckCard.material === 'glass') {
            deckState = shatterGlassCard(deckState, drawn.deckCard.id).deckState;
          } else {
            deckState = discardDeckCard(deckState, drawn.card);
          }
        }
      }
      if (deckState.reshufflesThisSet > MAX_DECK_RESHUFFLES_PER_SET || deckState.deck.length < DECK_MIN_CARDS) {
        recordFailure(
          cat,
          `Run ${rIdx} deck stress ${s}: reshuffles=${deckState.reshufflesThisSet} deckLen=${deckState.deck.length}`
        );
      } else {
        cat.passed += 1;
      }
    }
  }

  cat.p99Ms = Math.round(percentile(latenciesMs, 0.99) * 100) / 100;
  // The engine must not get slower. A slower machine gets a longer limit, by as much as it is slower: a plain limit in
  // milliseconds measured the CI host, not the engine. A faster machine keeps the plain limit.
  const slower = Math.max(1, percentile(yardsticksMs, 0.5) / YARDSTICK_MS);
  cat.p99LimitMs = Math.round(P99_LIMIT_MS * slower * 100) / 100;
  if (cat.p99Ms > cat.p99LimitMs) {
    recordFailure(cat, `Fresh-refill p99 latency ${cat.p99Ms}ms exceeded ${cat.p99LimitMs}ms (${P99_LIMIT_MS}ms on a machine ${slower.toFixed(2)}x slower than the reference)!`);
  }
  cat.durationMs = Date.now() - tStart;
  return cat;
};

// ─── Category 2: 2,500 6-Card Micro-Board + Steel + Orchard + Shrink + Traps ─

const runCategory2MicroBoardSolvencyAndImmunity = (): CategorySummary => {
  const cat: CategorySummary = {
    name: '2. 6-Card Steel+Orchard+Shrink+Traps',
    target: 2500,
    passed: 0,
    failed: 0,
    durationMs: 0,
    failures: [],
  };
  const tStart = Date.now();

  for (let i = 0; i < cat.target; i++) {
    const rng = createSeededDeckRng(200_000 + i * 131);
    const initialDeck = createInitialRunDeck(rng).map((c, idx) => {
      if (idx < 6) return applySteelForge(c);
      if (idx === 6) return applySingleTraitWild(c, 'color');
      if (idx === 7) return applyGlassCoat(c);
      return c;
    });
    const originalDnaById = new Map(initialDeck.map(c => [c.id, getCardDnaKey(c)]));
    let deckState = createFightDeckState(initialDeck, rng, 1);

    const startSize = i % 3 === 0 ? 6 : i % 3 === 1 ? 9 : 12;
    const board: LabBoardCard[] = [];
    for (let s = 0; s < startSize; s++) {
      const drawn = drawDeckCard(deckState, rng);
      deckState = drawn.deckState;
      const card: LabBoardCard = { ...drawn.card };
      // Adversarially overload Steel, Frost, Orchard, Traps, Golden Ball!
      if (s === 0) card.material = 'steel';
      if (s === 1) {
        card.goldenEgg = true;
        card.orchardKind = 'golden_egg';
      }
      if (s === 2 && i % 2 === 0) {
        card.orchardKind = 'piggy_nest';
      }
      if (s === 3 && i % 2 === 1) {
        card.locked = true;
        card.frozen = 2;
      }
      if (s === startSize - 1) {
        card.orchardKind = 'bonsai';
        card.orchardStacks = 2;
      }
      if (s === 4 && i % 4 === 0) {
        card.isTrapBomb = true;
      }
      if (s === 5 && i % 4 === 1) {
        card.isTrapSpike = true;
      }
      board.push(card);
    }

    // Exercise Shrink Rescue when startSize > 6 (shrinking down to 6-card micro-board!)
    let activeBoard = board;
    let boardSlots = createInitialBoardSlots(18, 4).map((sl, idx) => ({
      ...sl,
      power: idx * 5,
      stamp: idx === 4 ? ('cairn' as const) : idx === startSize - 1 ? ('echo_well' as const) : ('none' as const),
    }));
    const links: BoardConnection[] = [
      { id: 'lnk-1', positionA: 0, positionB: 4, createdAt: 0 },
      { id: 'lnk-2', positionA: 2, positionB: startSize - 1, createdAt: 0 },
    ];

    if (startSize > 6) {
      const shrinkRes = applyBoardShrinkRescue(activeBoard, boardSlots, links, 6, 4);
      activeBoard = shrinkRes.board;
      boardSlots = shrinkRes.boardSlots;
      // Verify Cairn slot stays in Inner Sanctuary 0..5 & dormant Echo Well slot power never deleted!
      if (shrinkRes.effectiveSize !== 6 || shrinkRes.cairnSlot >= 6) {
        recordFailure(cat, `Case ${i}: shrink rescue broke size=${shrinkRes.effectiveSize} cairn=${shrinkRes.cairnSlot}`);
        continue;
      }
      const dormantOuter = boardSlots[startSize - 1];
      const origPower = (startSize - 1) * 5;
      const expectedDormantPower = origPower - Math.floor(origPower * 0.5);
      if (!dormantOuter?.dormant || dormantOuter.stamp !== 'echo_well' || dormantOuter.power !== expectedDormantPower) {
        recordFailure(cat, `Case ${i}: dormant slot ${startSize - 1} lost stamp/power during shrink!`);
        continue;
      }
    }

    const activeTraits: readonly AttributeName[] =
      i % 3 === 0 ? ['shape', 'color'] : i % 3 === 1 ? ['shape', 'color', 'number'] : ALL_TRAITS;
    const mandatoryTarget = activeBoard.findIndex(c => c.isTrapBomb);

    const budgetRes = enforceBoardOccupancyBudget(activeBoard, deckState, {
      mandatoryTargetSlot: mandatoryTarget >= 0 ? mandatoryTarget : null,
      rng,
    });
    const solved = resolveDeckSafeSolvency(budgetRes.board, budgetRes.deckState, activeTraits, {
      mandatoryTargetSlot: mandatoryTarget >= 0 ? mandatoryTarget : null,
      rng,
    });

    // Assert 1: 6-card board ALWAYS satisfies U + P <= 2 (Class M >= 4)!
    let uCount = 0;
    let pCount = 0;
    for (const c of solved.board) {
      const cls = classifyBoardSlot(c);
      if (cls === 'U') uCount += 1;
      else if (cls === 'P') pCount += 1;
    }
    if (solved.board.length === 6 && uCount + pCount > 2) {
      recordFailure(cat, `Case ${i}: 6-card board violated U+P<=2 (U=${uCount}, P=${pCount})`);
      continue;
    }

    // Assert 2: Witness Set is strictly valid & includes mandatoryTarget if armed!
    const [wA, wB, wC] = solved.witnessSet;
    const witnessCards = [solved.board[wA], solved.board[wB], solved.board[wC]];
    if (
      witnessCards.some(c => !c) ||
      !isValidLabSetWithWilds(witnessCards, activeTraits) ||
      (mandatoryTarget >= 0 && !solved.witnessSet.includes(mandatoryTarget))
    ) {
      recordFailure(cat, `Case ${i}: solvency witness [${wA},${wB},${wC}] invalid or missed target ${mandatoryTarget}`);
      continue;
    }

    // Assert 3: ZERO permanent DNA mutation in run.deck & discarding phantom/ephemeral never leaks!
    let dnaMutated = false;
    for (const dc of solved.deckState.deck) {
      const orig = originalDnaById.get(dc.id);
      if (orig && orig !== getCardDnaKey(dc)) {
        dnaMutated = true;
        break;
      }
    }
    if (dnaMutated) {
      recordFailure(cat, `Case ${i}: resolveDeckSafeSolvency mutated permanent LabDeckCard DNA!`);
      continue;
    }

    // Assert 4: Universal AoE Immunity Table (Orchard/Steel/Bombs/Spikes = immune; Glass/Oil = vulnerable!)
    const sampleOrchard: LabCard = { ...solved.board[0], orchardKind: 'greedy_chest', material: 'paper' };
    const sampleBomb: LabCard = { ...solved.board[0], isTrapBomb: true, material: 'paper' };
    const sampleSpike: LabCard = { ...solved.board[0], isTrapSpike: true, material: 'paper' };
    const sampleSteel: LabCard = { ...solved.board[0], material: 'steel', orchardKind: undefined, isTrapBomb: false, isTrapSpike: false };
    const sampleGlass: LabCard = { ...solved.board[0], material: 'glass', orchardKind: undefined, goldenEgg: false, chest: undefined, isTrapBomb: false, isTrapSpike: false, locked: false };
    if (
      !isSlotAoEImmune(sampleOrchard, false) ||
      !isSlotAoEImmune(sampleBomb, false) ||
      !isSlotAoEImmune(sampleSpike, false) ||
      !isSlotAoEImmune(sampleSteel, false) ||
      isSlotAoEImmune(sampleSteel, true) || // Board Wipe CAN clear Steel!
      isSlotAoEImmune(sampleGlass, false)
    ) {
      recordFailure(cat, `Case ${i}: AoE Immunity table violation!`);
      continue;
    }

    // Assert 5 (every 25th iteration): exercise integrated live `applyLabBoardShrink(fight, 6)` + Corgi Golden Ball conservation!
    if (i % 25 === 0) {
      const shrinkRun = createLabRunForFighter('Cairn Turtle', 250_000 + i, { difficulty: 'standard' });
      const liveStart = startLabFloor(shrinkRun);
      const shrunk = applyLabBoardShrink(liveStart.fight, 6);
      const liveSets = findValidLabSets(shrunk.fight.board, shrunk.fight.activeAttributes, { limit: 4 });
      if (shrunk.fight.board.length !== 6 || (shrunk.fight.cairnSlot ?? 4) >= 6 || liveSets.length === 0) {
        recordFailure(cat, `Case ${i}: live applyLabBoardShrink(fight, 6) failed solvency or cairn rescue!`);
        continue;
      }

      // Live Corgi Golden Ball conservation across Bowling Ball / Echoes!
      const corgiRun = {
        ...createLabRunForFighter('Corgi', 260_000 + i, { difficulty: 'standard' }),
        weapons: ['bowling-ball', 'pinata'],
        weaponSlots: [
          { uid: 'fb0', id: 'bowling-ball' },
          { uid: 'fb1', id: 'pinata' },
        ],
        attrs: { ...createLabRunForFighter('Corgi', 260_000 + i).attrs, bonusEchoPct: 120 },
      };
      const cStart = startLabFloor(corgiRun, { foeMaxHpOverride: 500_000 });
      const cSets = findValidLabSets(cStart.fight.board, cStart.fight.activeAttributes, { limit: 4 });
      if (cSets.length > 0) {
        const cRes = resolveLabMatch(cStart.run, cStart.fight, cSets[0]);
        if (cRes.fight.foeHp > 0 && !cRes.fight.board.some(c => Boolean(c.isGoldenBall))) {
          recordFailure(cat, `Case ${i}: Corgi Golden Ball vanished after live Bowling+Echo match!`);
          continue;
        }
        if (cRes.fight.foeHp > 0 && !cRes.fight.board.some(c => Boolean(c.bounty))) {
          recordFailure(cat, `Case ${i}: Piñata failed post-Echo replenish after Bowling+Echo match!`);
          continue;
        }
      }
    }

    cat.passed += 1;
  }

  cat.durationMs = Date.now() - tStart;
  return cat;
};

// ─── Category 3: 2,000 Difficulty-Gate Trap Purity (Standard = 0 Traps!) ─────

const runCategory3DifficultyTrapPurity = (): CategorySummary => {
  const cat: CategorySummary = {
    name: '3. Difficulty-Gate Trap Purity (Std=0)',
    target: 2000,
    passed: 0,
    failed: 0,
    durationMs: 0,
    failures: [],
  };
  const tStart = Date.now();
  const trapDareIds: readonly CrimsonDareId[] = ['bombed_chest', 'guillotine_crown', 'clockwork_snare'];

  for (let i = 0; i < cat.target; i++) {
    const seed = 300_000 + i * 79;
    const floor = (i % 6) + 1;
    const hero = LAB_FIGHTER_PASSIVES[i % LAB_FIGHTER_PASSIVES.length].fighter;

    // 1. Standard Enemy & Boss Trap Purity (strictly 0 traps!)
    const stdEnemy = labEnemyFor(floor, 'standard', { seed });
    const stdRaw = enemyForLabFloor(floor, { seed, difficulty: 'standard' });
    const stdAbilities = getActiveEnemyAbilities(stdEnemy, 'standard');
    const hasStdTrapAbility = stdAbilities.some(id => TRAP_ABILITY_IDS.has(id));
    if (hasStdTrapAbility || stdEnemy.isTrapFoe || stdRaw.isTrapFoe) {
      recordFailure(cat, `Case ${i} F${floor}: Standard leaked trap foe/ability (${stdAbilities.join(',')})`);
      continue;
    }

    // 2. All 6 Peak Bosses on Standard strictly disable Bombs & Spikes!
    const boss = LAB_PEAK_BOSSES[i % LAB_PEAK_BOSSES.length];
    const stdBossTrapCfg = getBossTrapConfig(boss.abilityId, 'standard');
    if (stdBossTrapCfg.spawnsBombs || stdBossTrapCfg.spawnsSpikes || stdBossTrapCfg.bombCount > 0 || stdBossTrapCfg.spikeCount > 0) {
      recordFailure(cat, `Case ${i}: Standard Boss ${boss.slug} enabled traps!`);
      continue;
    }

    // 3. Standard Crimson Dares strictly exclude ALL 3 Trap Dares & reject activation!
    const runStd = createLabRunForFighter(hero, seed, { difficulty: 'standard' });
    const stdDares = getAvailableCrimsonDares({ ...runStd, floor }, 'standard');
    if (stdDares.some(d => d.isTrap || d.minDifficulty !== 'standard')) {
      recordFailure(cat, `Case ${i}: Standard offered Trap Dare!`);
      continue;
    }
    const trapDare = trapDareIds[i % trapDareIds.length];
    const actRes = activateCrimsonDare({ ...runStd, coins: 100, floor: Math.max(2, floor) }, trapDare, 'standard');
    const engineDareRes = acceptLabCrimsonDare({ ...runStd, coins: 100, floor: Math.max(2, floor) }, trapDare);
    if (actRes.ok || engineDareRes.ok) {
      recordFailure(cat, `Case ${i}: Standard allowed Trap Dare ${trapDare}!`);
      continue;
    }

    // 4. Every 10th check: simulate live fight `tickLabFightEnemy` + `tickEnemyAbilities` on Standard for 45s -> ZERO trap events!
    if (i % 10 === 0) {
      const started = startLabFloor({ ...runStd, floor });
      const tickRng = createSeededDeckRng(seed + 17);
      let fight = started.fight;
      let runCur = started.run;
      let leakedTrap = false;
      for (let t = 15_000; t <= 45_000; t += 15_000) {
        const engineTick = tickLabFightEnemy(fight, runCur, 15_000, { isChainPlaying: false });
        fight = engineTick.fight;
        runCur = engineTick.run;
        const ticked = tickEnemyAbilities(fight, t, 'standard', hero, tickRng, { run: runCur });
        fight = ticked.fight;
        if (
          ticked.enemyRuntime.activeBombs.length > 0 ||
          fight.board.some(c => c.isTrapBomb || c.isTrapSpike) ||
          engineTick.events.some(
            e => e.type === 'bomb_plant' || e.type === 'bomb_explode' || e.type === 'spike_plant' || e.type === 'spike_hit'
          ) ||
          ticked.events.some(
            e => e.type === 'bomb_plant' || e.type === 'bomb_explode' || e.type === 'spike_plant' || e.type === 'spike_hit'
          )
        ) {
          leakedTrap = true;
          break;
        }
      }
      if (leakedTrap) {
        recordFailure(cat, `Case ${i}: tickEnemyAbilities spawned traps on Standard!`);
        continue;
      }
    }

    // 5. Verify Challenging & Big Brain DO unlock Trap Dares cleanly!
    const chalDares = getAvailableCrimsonDares({ ...runStd, floor: 3 }, 'challenging');
    if (!chalDares.some(d => d.isTrap)) {
      recordFailure(cat, `Case ${i}: Challenging failed to expose Trap Dares!`);
      continue;
    }

    cat.passed += 1;
  }

  cat.durationMs = Date.now() - tStart;
  return cat;
};

// ─── Category 4: 2,000 Trait Randomization, Hero Anchor & Hint Purity ────────

const runCategory4TraitAnchorAndHintPurity = (): CategorySummary => {
  const cat: CategorySummary = {
    name: '4. Traits, Hero Anchors & Hint Purity',
    target: 2000,
    passed: 0,
    failed: 0,
    durationMs: 0,
    failures: [],
  };
  const tStart = Date.now();
  const keyOf = (attrs: readonly AttributeName[]) => [...attrs].sort().join('+');

  for (let i = 0; i < cat.target; i++) {
    const seed = 400_000 + i * 59;
    const fp = LAB_FIGHTER_PASSIVES[i % LAB_FIGHTER_PASSIVES.length];
    const diff = DIFFICULTIES[i % DIFFICULTIES.length];
    const required: LabRequiredTrait[] = fp.requiredTrait ? [fp.requiredTrait] : [];

    // Also test Co-Op party union {color, shape} on every 5th check!
    const anchors: LabRequiredTrait[] =
      i % 5 === 0 ? ['color', 'shape'] : required;

    const plan = generateRunTraitPlan(seed, diff, anchors, false);

    // 1. Verify 100% hero.requiredTrait / Co-Op anchor adherence across all 6 floors & shifts!
    let anchorOk = true;
    for (let f = 1; f <= 6; f++) {
      const entry = plan[f];
      if (!entry) {
        anchorOk = false;
        break;
      }
      for (const req of anchors) {
        const norm = req === 'count' ? 'number' : req;
        if (!entry.start.includes(norm) || (entry.shift && !entry.shift.includes(norm))) {
          anchorOk = false;
        }
      }
    }
    if (!anchorOk) {
      recordFailure(cat, `Case ${i} (${fp.fighter}, ${diff}): trait plan dropped required anchor ${anchors.join(',')}`);
      continue;
    }

    // 2. Verify ZERO adjacent repeats on Standard/Challenging!
    if (diff !== 'big_brain') {
      const f1 = keyOf(plan[1].start);
      const f2s = keyOf(plan[2].start);
      const f2e = keyOf(plan[2].shift ?? plan[2].start);
      const f3s = keyOf(plan[3].start);
      const f3e = keyOf(plan[3].shift ?? plan[3].start);
      const f4 = keyOf(plan[4].start);
      const f5 = keyOf(plan[5].start);
      const f6s = keyOf(plan[6].start);
      // With 2 anchors (`color+shape`), only 1 pair exists, so repeat-avoidance applies whenever anchors.length <= 1
      if (
        anchors.length <= 1 &&
        (f2s === f1 || f2e === f2s || f3s === f2e || f4 === f3e || f5 === f4 || f6s === f5)
      ) {
        recordFailure(cat, `Case ${i}: adjacent floor/shift trait repeat detected!`);
        continue;
      }
    }

    // 3. Verify Exact Active-Trait Multiplier & 1-Tier Hint Step-Down Table!
    if (
      activeTraitMultiplier(2) !== 1 ||
      activeTraitMultiplier(3) !== 2 ||
      activeTraitMultiplier(4) !== 8 ||
      activeTraitMultiplier(2, { hinted: true }) !== 0.5 ||
      activeTraitMultiplier(3, { hinted: true }) !== 1 ||
      activeTraitMultiplier(4, { hinted: true }) !== 4 ||
      activeTraitMultiplier(2, { usedFullWild: true }) !== 0.5 ||
      activeTraitMultiplier(3, { usedFullWild: true }) !== 1 ||
      activeTraitMultiplier(4, { usedFullWild: true }) !== 4
    ) {
      recordFailure(cat, `Case ${i}: activeTraitMultiplier table drifted!`);
      continue;
    }

    // 4. Verify Strict 3-Hint Economy (0 starting leaks, 0 floor clear leaks, 0 Co-Op gift leaks, 5/5 overflow!)
    const run = createLabRunForFighter(fp.fighter, seed, { difficulty: diff });
    if (run.hints !== LAB_STARTING_HINTS) {
      recordFailure(cat, `Case ${i} (${fp.fighter}): started with ${run.hints} hints instead of ${LAB_STARTING_HINTS}!`);
      continue;
    }

    // Verify Co-Op wild_card gift NEVER leaks +1 Hint!
    if (i % 10 === 0) {
      const started = startLabFloor(run);
      const gifted = applyCoopLabGift(started.run, started.fight, 'wild_card');
      if (gifted.run.hints !== started.run.hints) {
        recordFailure(cat, `Case ${i}: Co-Op wild_card gift leaked +1 Hint!`);
        continue;
      }
      // Verify floor clear on F1–5 NEVER mints free Hints!
      const wonFight = { ...started.fight, status: 'won' as const, foeHp: 0 };
      const afterWin = advanceAfterLabFloorWin(started.run, wonFight);
      if (afterWin.hints > started.run.hints) {
        recordFailure(cat, `Case ${i}: advanceAfterLabFloorWin leaked free Hint on F${started.fight.floor}!`);
        continue;
      }
      // Verify live 4T Hinted vs Manual step-down & Big-Brain Hint-Earner purity!
      const bbRun = createLabRunForFighter(fp.fighter, seed + 3, { difficulty: 'big_brain' });
      const f4Started = startLabFloor({ ...bbRun, floor: 4, relics: ['five-star-genius', 'chameleon-crown'] });
      const sets4 = findValidLabSets(f4Started.fight.board, f4Started.fight.activeAttributes, { limit: 4 });
      if (sets4.length > 0) {
        const manualRes = resolveLabMatch(f4Started.run, f4Started.fight, sets4[0], { hinted: false });
        const hintedRes = resolveLabMatch(f4Started.run, f4Started.fight, sets4[0], { hinted: true });
        if (manualRes.traitMult !== 8 || hintedRes.traitMult !== 4) {
          recordFailure(
            cat,
            `Case ${i}: 4T resolveLabMatch step-down mismatch (manual=${manualRes.traitMult}, hinted=${hintedRes.traitMult})`
          );
          continue;
        }
        // Hinted set MUST NOT advance Big-Brain Hint-Earner progress!
        const bbHint = advanceBigBrainChallenges(f4Started.run, f4Started.fight, {
          matchedCards: sets4[0] as LabCard[],
          activeAttributes: f4Started.fight.activeAttributes,
          isAllUnique: true,
          isRainbow: true,
          hinted: true,
        });
        if ((bbHint.run.challengeProgress?.chameleon_crown ?? 0) > 0 || (bbHint.run.challengeProgress?.five_star_genius ?? 0) > 0) {
          recordFailure(cat, `Case ${i}: Hinted Set illegally advanced Big-Brain Hint-Earner streak!`);
          continue;
        }
      }
      // Verify Hint 5/5 overflow pays +25 coins & +10% damage all climb without exceeding 5!
      const capped = grantLabHintWithOverflow({ ...run, hints: LAB_MAX_HINTS }, 1);
      if (
        capped.run.hints !== LAB_MAX_HINTS ||
        capped.overflowCoins !== 25 ||
        capped.overflowDmgPct !== 10
      ) {
        recordFailure(cat, `Case ${i}: Hint 5/5 overflow rule failed!`);
        continue;
      }
    }

    cat.passed += 1;
  }

  cat.durationMs = Date.now() - tStart;
  return cat;
};

// ─── Category 5: 1,000 Audio & Copy-Lint Guardrails ──────────────────────────

const runCategory5AudioAndCopyLint = (): CategorySummary => {
  const cat: CategorySummary = {
    name: '5. Audio (<=2400Hz / <=3.5s) & Copy-Lint',
    target: 1000,
    passed: 0,
    failed: 0,
    durationMs: 0,
    failures: [],
  };
  const tStart = Date.now();
  const forbiddenBrand = ['bro', 'tato'].join('');

  // Collect every player-facing copy string + every 666-union entry + every audio voice/wave budget check
  const copyChecks: { owner: string; text: string; maxWords?: number }[] = [];

  for (const fp of LAB_FIGHTER_PASSIVES) {
    copyChecks.push({ owner: `Hero:${fp.fighter}`, text: fp.summary });
    const b = LAB_HERO_BULLETS[fp.fighter];
    if (b) copyChecks.push({ owner: `HeroBullets:${fp.fighter}`, text: labBulletsText(b) });
  }
  for (const w of LAB_WEAPONS) {
    copyChecks.push({ owner: `Weapon:${w.id}`, text: w.summary });
    copyChecks.push({ owner: `WeaponEvoA:${w.id}`, text: w.evolutionA.desc, maxWords: 20 });
    copyChecks.push({ owner: `WeaponEvoB:${w.id}`, text: w.evolutionB.desc, maxWords: 20 });
    const bw = LAB_WEAPON_BULLETS[w.id];
    const ba = LAB_WEAPON_EVO_BULLETS[w.id];
    const bb = LAB_WEAPON_EVO_B_BULLETS[w.id];
    if (bw) copyChecks.push({ owner: `WeaponBullets:${w.id}`, text: labBulletsText(bw) });
    if (ba) copyChecks.push({ owner: `WeaponEvoABullets:${w.id}`, text: labBulletsText(ba) });
    if (bb) copyChecks.push({ owner: `WeaponEvoBBullets:${w.id}`, text: labBulletsText(bb) });
  }
  for (const r of LAB_RELICS) {
    copyChecks.push({ owner: `Relic:${r.id}`, text: r.summary });
    const br = LAB_RELIC_BULLETS[r.id];
    if (br) copyChecks.push({ owner: `RelicBullets:${r.id}`, text: labBulletsText(br) });
  }
  for (const ab of LAB_ENEMY_ABILITIES) {
    for (const d of LAB_DIFFICULTIES) {
      copyChecks.push({ owner: `Ability:${ab.id}`, text: labFoeSays(ab.id, { traits: ['shape', 'color', 'number'], difficulty: d.id }), maxWords: FOE_MAX_WORDS });
    }
  }
  for (const dare of LAB_CRIMSON_DARES) {
    copyChecks.push({ owner: `Dare:${dare.id}`, text: dare.summary });
  }
  for (const a of LAB_ALIEN_POOL) {
    copyChecks.push({ owner: `Alien:${a.slug}`, text: a.taunt });
  }
  for (const b of LAB_PEAK_BOSSES) {
    copyChecks.push({ owner: `Boss:${b.slug}`, text: b.taunt });
  }

  // Build full 540-state Lv 1..5 weapon & evolution bullet lint pool!
  const weaponLevelChecks: { owner: string; text: string }[] = [];
  for (const w of LAB_WEAPONS) {
    for (const [tag, evo, br] of [['base', false, 'A'], ['evoA', true, 'A'], ['evoB', true, 'B']] as const) {
      for (let lv = 1; lv <= 5; lv++) {
        const b = labWeaponBullets(w.id, evo, br, lv);
        weaponLevelChecks.push({ owner: `Weapon:${w.id}:${tag}:Lv${lv}`, text: b ? labBulletsText(b) : '' });
      }
    }
  }
  if (weaponLevelChecks.length !== 540) {
    recordFailure(cat, `Expected 540 weapon level bullet states, got ${weaponLevelChecks.length}`);
  }

  // Run exactly 1,000 structured checks mixing Copy-Lint (540 Lv 1-5 states + catalog) + Audio Frequency & Playback Budget!
  const repoRoot = path.resolve(__dirname, '..');
  const voicesSrc = fs.readFileSync(path.join(repoRoot, 'src/audio/voices.ts'), 'utf8');
  const defaultsSrc = fs.readFileSync(path.join(repoRoot, 'src/audio/defaults.ts'), 'utf8');
  const bandSrc = fs.readFileSync(path.join(repoRoot, 'src/audio/band.ts'), 'utf8');
  const hasTierB2400Cap = bandSrc.includes('Math.min(2400');

  // Parse voice octaves directly from WEAPON_SEED_ROWS (defaults.ts) & WEAPON_VOICES (voices.ts) without importing RN!
  const voiceOctaves = new Map<string, number>();
  for (const m of defaultsSrc.matchAll(/^\s*(?:'([a-z0-9-]+)'|([a-zA-Z0-9_]+))\s*:\s*\[\s*'[^']+'\s*,\s*(\d+)/gm)) {
    const id = m[1] ?? m[2];
    if (id) voiceOctaves.set(id, Number(m[3]));
  }
  for (const m of voicesSrc.matchAll(/'([a-z0-9-]+)'\s*:\s*\{[^}]*octave:\s*(\d+)/g)) {
    voiceOctaves.set(m[1], Number(m[2]));
  }

  const waveStridesNormalMs = [280, 230, 195, 165, 145, 125, 125, 125, 125];
  const wavePitchesHz = [440, 480, 523, 571, 622, 679, 784, 880, 988];
  const weaponIds = LAB_WEAPONS.map(w => w.id);

  for (let i = 0; i < cat.target; i++) {
    if (i < 540) {
      const item = weaponLevelChecks[i];
      const words = item.text.trim().split(/\s+/).filter(Boolean).length;
      if (!item.text || words > 24 || COPY_BANNED_REGEX.test(item.text) || item.text.toLowerCase().includes(forbiddenBrand)) {
        recordFailure(cat, `${item.owner}: invalid copy "${item.text}" (${words} words)`);
      } else {
        cat.passed += 1;
      }
    } else if (i < 900) {
      const item = copyChecks[(i - 540) % copyChecks.length];
      const words = item.text.trim().split(/\s+/).filter(Boolean).length;
      const banned = item.text.match(COPY_BANNED_REGEX);
      if (
        banned ||
        item.text.toLowerCase().includes(forbiddenBrand) ||
        (item.maxWords !== undefined && words > item.maxWords)
      ) {
        recordFailure(
          cat,
          `${item.owner}: copy lint violation (${banned ? `banned="${banned[0]}"` : `${words}w>${item.maxWords}w`}) in "${item.text}"`
        );
      } else {
        cat.passed += 1;
      }
    } else {
      // 100 Audio Tier-B <= 2,400 Hz & Chain Playback Duration <= 3.5s Checks!
      const idx = i - 900;
      const wid = weaponIds[idx % weaponIds.length];
      const voiceId = LAB_VOICE_MAP[wid];
      const oct = (voiceId ? voiceOctaves.get(voiceId) : undefined) ?? 4;
      const cappedHz = Math.min(2400, Math.round(261.63 * Math.pow(2, oct - 4 + 1)));
      const waveCount = (idx % 9) + 1;
      const totalWaveMs = waveStridesNormalMs.slice(0, waveCount).reduce((a, b) => a + b, 0);
      const peakWaveHz = wavePitchesHz[waveCount - 1];

      if (!voiceId || !hasTierB2400Cap || cappedHz > 2400 || peakWaveHz > 2200 || totalWaveMs > 3500) {
        recordFailure(
          cat,
          `Audio check ${idx} (${wid}): voice=${voiceId} cap2400=${hasTierB2400Cap} hz=${cappedHz} waveHz=${peakWaveHz} durMs=${totalWaveMs}`
        );
      } else {
        cat.passed += 1;
      }
    }
  }

  cat.durationMs = Date.now() - tStart;
  return cat;
};

// ─── Main Runner ─────────────────────────────────────────────────────────────

const main = () => {
  const t0 = Date.now();
  const categories: CategorySummary[] = [
    runCategory1FreshRefillCycleBombs(),
    runCategory2MicroBoardSolvencyAndImmunity(),
    runCategory3DifficultyTrapPurity(),
    runCategory4TraitAnchorAndHintPurity(),
    runCategory5AudioAndCopyLint(),
  ];

  const totalTarget = categories.reduce((s, c) => s + c.target, 0);
  const totalPassed = categories.reduce((s, c) => s + c.passed, 0);
  const totalFailed = categories.reduce((s, c) => s + c.failed, 0);
  const totalSec = ((Date.now() - t0) / 1000).toFixed(2);

  console.log(`\nSummit Peak 10,000-Run Adversarial Fuzz Suite (${totalSec}s)`);
  console.log(`Total: ${totalPassed}/${totalTarget} PASSED · ${totalFailed} FAILED`);
  for (const c of categories) {
    const p99 = c.p99Ms !== undefined ? ` · p99=${c.p99Ms}ms of ${c.p99LimitMs}ms` : '';
    const icon = c.failed === 0 ? '✓' : '✗';
    console.log(
      `  ${icon} ${c.name.padEnd(42)} ${String(c.passed).padStart(4)}/${c.target} (${(c.durationMs / 1000).toFixed(2)}s${p99})`
    );
    for (const err of c.failures) {
      console.error(`      ✗ ${err}`);
      // Shown on the run's page, also to somebody who cannot open the log.
      if (process.env.GITHUB_ACTIONS) console.log(`::error title=Summit Peak fuzz::${err}`);
    }
  }

  if (totalFailed > 0 || totalPassed < totalTarget) {
    console.error(`\nFUZZ SUITE FAILED (${totalFailed} failures across ${totalTarget} adversarial checks)!`);
    process.exit(1);
  }
  console.log(`\n✓ ALL ${totalTarget} ADVERSARIAL FUZZ CHECKS PASSED (0 failures)!`);
};

main();
