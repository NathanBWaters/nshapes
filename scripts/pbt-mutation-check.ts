#!/usr/bin/env npx tsx
/**
 * Summit Peak PBT Mutation-Test Proof & Deep-Fuzz Harness (`scripts/pbt-mutation-check.ts`).
 *
 * Ports `81fec0e8~1:scripts/pbt-mutation-check.ts` to Summit Peak (`src/lab/` + `workers/coop-room`),
 * injecting 28 surgical single-concern mutants ONE at a time, running each mutant's paired PBT
 * suite with `--bail`, and ALWAYS restoring exact original file contents in a `finally` block
 * (with `SIGINT`/`SIGTERM`/`SIGHUP` + exception traps so `src/` is NEVER left dirty even on Ctrl-C).
 *
 * Modes:
 *   npx tsx scripts/pbt-mutation-check.ts               # Run all 28 mutants (exits 0 iff 28/28 KILLED)
 *   npx tsx scripts/pbt-mutation-check.ts --dry-run     # Verify all 28 mutant patterns match cleanly (read-only)
 *   npx tsx scripts/pbt-mutation-check.ts --only 1,4,11 # Run a subset of mutants by ID
 *   npx tsx scripts/pbt-mutation-check.ts --verbose     # Print killing failure snippets for each mutant
 *   npx tsx scripts/pbt-mutation-check.ts --deep-fuzz   # Soak unmodified Summit Peak PBTs across high PBT_NUM_RUNS
 */
import { spawn, type ChildProcess } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';

const REPO_ROOT = path.resolve(__dirname, '..');
const JEST_BIN = path.join(REPO_ROOT, 'node_modules', '.bin', 'jest');
const ANSI_RE = /\x1B\[[0-9;]*[A-Za-z]/g;

export interface MutantPatch {
  /** Exact literal substring that MUST appear once in the target file. */
  readonly find: string;
  /** Optional fallback literal patterns if a line was formatted slightly differently across merges. */
  readonly altFinds?: readonly string[];
  /** Syntactically valid replacement introducing the targeted regression. */
  readonly replace: string;
}

export interface MutantSpec {
  readonly id: number;
  readonly name: string;
  readonly subsystem: string;
  readonly file: string;
  readonly testFile: string;
  readonly runner?: 'jest' | 'coop-vitest';
  readonly patches: readonly MutantPatch[];
}

export type MutantStatus = 'KILLED' | 'SURVIVED' | 'SYNTAX_ERR' | 'APPLY_ERR' | 'VALID';

interface MutantResult {
  readonly mutant: MutantSpec;
  readonly status: MutantStatus;
  readonly killedBy: string;
  readonly elapsedMs: number;
  readonly detail?: string;
}

/**
 * 28 realistic, surgical regression mutants spanning every Summit Peak subsystem:
 *   1–6:   Deck & Solvency (`deckEngine.ts`)
 *   7–15:  Combat, Shop, Unions, Conservation & Bounds (`engine.ts`, `damageStory.ts`)
 *   16–18: Difficulty & Trait Algebra (`difficulty.ts`)
 *   19–21: Hero Passives & Echo Isolation (`heroRules.ts`)
 *   22–24: Enemy & Boss Rules (`enemyEngine.ts`)
 *   25:    Copy-vs-Runtime Truth (`itemBullets.ts`)
 *   26:    Save Persistence (`runSave.ts`)
 *   27–28: Co-Op Summit Peak (`workers/coop-room/src/coopRoom.ts`)
 */
export const MUTANTS: readonly MutantSpec[] = [
  // ── Deck & Solvency (1..6) ────────────────────────────────────────────────
  {
    id: 1,
    name: 'DECK_MIN_CARDS floor broken (15 -> 3)',
    subsystem: 'Deck/Solvency',
    file: 'src/lab/deckEngine.ts',
    testFile: '__tests__/pbt/summitPeakDeckAndSolvency.pbt.test.ts',
    patches: [{ find: 'export const DECK_MIN_CARDS = 15;', replace: 'export const DECK_MIN_CARDS = 3;' }],
  },
  {
    id: 2,
    name: 'Size-6 minMatchableSlots dropped below 4',
    subsystem: 'Deck/Solvency',
    file: 'src/lab/deckEngine.ts',
    testFile: '__tests__/pbt/summitPeakDeckAndSolvency.pbt.test.ts',
    patches: [{ find: 'return Math.min(boardSize, Math.max(4, Math.floor(boardSize / 3) + 1));', replace: 'return Math.min(boardSize, Math.max(2, Math.floor(boardSize / 4)));' }],
  },
  {
    id: 3,
    name: 'Size-6 maxClassU loosened (1 -> 3)',
    subsystem: 'Deck/Solvency',
    file: 'src/lab/deckEngine.ts',
    testFile: '__tests__/pbt/summitPeakDeckAndSolvency.pbt.test.ts',
    patches: [{ find: 'boardSize <= 6\n      ? Math.min(1, maxUPlusP)', replace: 'boardSize <= 6\n      ? Math.min(3, maxUPlusP)' }],
  },
  {
    id: 4,
    name: 'Glass multiplier linearized (2^n -> 1)',
    subsystem: 'Deck/Materials',
    file: 'src/lab/deckEngine.ts',
    testFile: '__tests__/labDeckEngine.test.ts',
    patches: [{ find: 'return Math.pow(2, glassCount);', replace: 'return 1;' }],
  },
  {
    id: 5,
    name: 'Steel board multiplier dropped (1.2^n -> 1)',
    subsystem: 'Deck/Materials',
    file: 'src/lab/deckEngine.ts',
    testFile: '__tests__/labDeckEngine.test.ts',
    patches: [{ find: 'return Math.pow(1.2, steelCount);', replace: 'return 1;' }],
  },
  {
    id: 6,
    name: 'Gold coin multiplier dropped (2^n -> 1)',
    subsystem: 'Deck/Materials',
    file: 'src/lab/deckEngine.ts',
    testFile: '__tests__/labDeckEngine.test.ts',
    patches: [{ find: 'return Math.pow(2, goldCount);', replace: 'return 1;' }],
  },

  // ── Core Engine, Shop, Unions & Conservation (7..15) ──────────────────────
  {
    id: 7,
    name: 'computeLabRarityOdds simplex violation (t1 + 5)',
    subsystem: 'Economy',
    file: 'src/lab/engine.ts',
    testFile: '__tests__/pbt/summitPeakEconomyAndCopy.pbt.test.ts',
    patches: [{ find: 'const t1 = Math.max(0, 100 - t2 - t3 - t4);', replace: 'const t1 = Math.max(0, 105 - t2 - t3 - t4);' }],
  },
  {
    id: 8,
    name: 'computeLabOfferPrice floor scaling inverted',
    subsystem: 'Economy',
    file: 'src/lab/engine.ts',
    testFile: '__tests__/pbt/summitPeakEconomyAndCopy.pbt.test.ts',
    patches: [{ find: 'const raw = basePrice * (1 + extraFloors * 0.12) + extraFloors * 2;', replace: 'const raw = Math.max(1, basePrice - extraFloors * 2);' }],
  },
  {
    id: 9,
    name: 'LAB_MAX_CHAIN_STEPS cap removed (250 -> 5)',
    subsystem: 'Combat/Cap',
    file: 'src/lab/engine.ts',
    testFile: '__tests__/pbt/summitPeakCombat.pbt.test.ts',
    patches: [{ find: 'export const LAB_MAX_CHAIN_STEPS = 250;', replace: 'export const LAB_MAX_CHAIN_STEPS = 2;' }],
  },
  {
    id: 10,
    name: 'LAB_MIN_BOARD lowered below 6 (6 -> 3)',
    subsystem: 'Combat/Board',
    file: 'src/lab/engine.ts',
    testFile: '__tests__/pbt/summitPeakDeckAndSolvency.pbt.test.ts',
    patches: [{ find: 'export const LAB_MIN_BOARD = 6;', replace: 'export const LAB_MIN_BOARD = 3;' }],
  },
  {
    id: 11,
    name: 'LAB_FINAL_FLOOR shifted (6 -> 9)',
    subsystem: 'Progression',
    file: 'src/lab/engine.ts',
    testFile: '__tests__/pbt/summitPeakStateful.pbt.test.ts',
    patches: [{ find: 'export const LAB_FINAL_FLOOR = 6;', replace: 'export const LAB_FINAL_FLOOR = 9;' }],
  },
  {
    id: 12,
    name: 'nextLabRand poisoned with Math.random() impurity',
    subsystem: 'Determinism',
    file: 'src/lab/engine.ts',
    testFile: '__tests__/pbt/summitPeakStateful.pbt.test.ts',
    patches: [{ find: 'export const nextLabRand = (state: { rngState: number }): number => {', replace: 'export const nextLabRand = (state: { rngState: number }): number => {\n  void Math.random();' }],
  },
  {
    id: 13,
    name: 'targetLabBoardSize ignores tight_box_vow',
    subsystem: 'Dares',
    file: 'src/lab/engine.ts',
    testFile: '__tests__/pbt/summitPeakCatalogContracts.pbt.test.ts',
    patches: [{ find: "if (run.activeDares?.includes('tight_box_vow')) return LAB_MIN_BOARD;", replace: "if (run.activeDares?.includes('tight_box_vow')) return 12;" }],
  },
  {
    id: 14,
    name: 'healLabRun ignores LAB_HEAL_COST (free heal arbitrage)',
    subsystem: 'Economy',
    file: 'src/lab/engine.ts',
    testFile: '__tests__/pbt/summitPeakStateful.pbt.test.ts',
    patches: [{ find: 'export const LAB_HEAL_COST = 10;', replace: 'export const LAB_HEAL_COST = 0;' }],
  },
  {
    id: 15,
    name: 'buildLabFloorDamageStory drops totalDamage conservation',
    subsystem: 'DamageStory',
    file: 'src/lab/damageStory.ts',
    testFile: '__tests__/pbt/summitPeakCombat.pbt.test.ts',
    patches: [{ find: 'totalDamage: 0,\n      durationMs: 0,', replace: 'totalDamage: 999,\n      durationMs: 0,' }],
  },

  // ── Difficulty & Trait Algebra (16..18) ───────────────────────────────────
  {
    id: 16,
    name: 'Standard difficulty accidentally enables traps',
    subsystem: 'Difficulty',
    file: 'src/lab/difficulty.ts',
    testFile: '__tests__/pbt/summitPeakCatalogContracts.pbt.test.ts',
    patches: [{ find: "id: 'standard',\n    name: 'Standard',\n    line: 'A calm climb. Win 1 look.',\n    icon: 'star',\n    color: '#2D8A8A',\n    hpMult: 1.0,\n    foeHp: 1.0,\n    trapsEnabled: false,", replace: "id: 'standard',\n    name: 'Standard',\n    line: 'A calm climb. Win 1 look.',\n    icon: 'star',\n    color: '#2D8A8A',\n    hpMult: 1.0,\n    foeHp: 1.0,\n    trapsEnabled: true," }],
  },
  {
    id: 17,
    name: '4T activeTraitMultiplier halved (8 -> 4)',
    subsystem: 'Difficulty',
    file: 'src/lab/difficulty.ts',
    testFile: '__tests__/pbt/summitPeakCombat.pbt.test.ts',
    patches: [{ find: 'const manual = tier >= 5 ? 24 : tier === 4 ? 8 : tier === 3 ? 2 : 1;', replace: 'const manual = tier >= 5 ? 24 : tier === 4 ? 4 : tier === 3 ? 2 : 1;' }],
  },
  {
    id: 18,
    name: 'generateRunTraitPlan ignores hero requiredTrait anchors',
    subsystem: 'Difficulty',
    file: 'src/lab/difficulty.ts',
    testFile: '__tests__/pbt/summitPeakCatalogContracts.pbt.test.ts',
    patches: [{ find: 'const anchored = pool.filter(c => anchors.every(a => c.includes(a)));', replace: 'const anchored = pool;' }],
  },

  // ── Hero Rules & Echo Isolation (19..21) ──────────────────────────────────
  {
    id: 19,
    name: 'Panda damage passive zeroed to 1.0x',
    subsystem: 'Heroes',
    file: 'src/lab/heroNumbers.ts',
    testFile: '__tests__/pbt/summitPeakCatalogContracts.pbt.test.ts',
    patches: [{ find: 'pandaAllDmgMult: 2.6,', replace: 'pandaAllDmgMult: 1.0,' }],
  },
  {
    id: 20,
    name: 'March Hare onHareBeat off-by-one',
    subsystem: 'Heroes',
    file: 'src/lab/heroRules.ts',
    testFile: '__tests__/pbt/summitPeakCatalogContracts.pbt.test.ts',
    patches: [{ find: 'export const onHareBeat = (nth: number): boolean => nth > 0 && nth % HERO.hareBeat === 0;', replace: 'export const onHareBeat = (nth: number): boolean => nth > 0 && (nth + 1) % HERO.hareBeat === 0;' }],
  },
  {
    id: 21,
    name: 'Echo isolation broken on Sleepy Sloth (Echoes punished)',
    subsystem: 'Heroes/Echo',
    file: 'src/lab/heroRules.ts',
    testFile: '__tests__/pbt/summitPeakCatalogContracts.pbt.test.ts',
    patches: [{ find: "case 'Sleepy Sloth':\n      if (set.isEcho) return { mult: 1 };", replace: "case 'Sleepy Sloth':\n      if (set.isEcho) return { mult: 0.5 };" }],
  },

  // ── Enemy & Boss Rules (22..24) ───────────────────────────────────────────
  {
    id: 22,
    name: 'Thick Shell threshold broken (getThickShellSize -> 0)',
    subsystem: 'Enemies',
    file: 'src/lab/enemyEngine.ts',
    testFile: '__tests__/pbt/summitPeakCatalogContracts.pbt.test.ts',
    patches: [{ find: 'export const getThickShellSize = (enemy: Pick<LabEnemyDef, \'hp\'>): number => {\n  const raw = Math.max(THICK_SHELL_MIN, enemy.hp * THICK_SHELL_SHARE);', replace: 'export const getThickShellSize = (enemy: Pick<LabEnemyDef, \'hp\'>): number => {\n  return 0;\n  const raw = Math.max(THICK_SHELL_MIN, enemy.hp * THICK_SHELL_SHARE);' }],
  },
  {
    id: 23,
    name: 'Pickpocket steal amount broken (8 -> 0)',
    subsystem: 'Enemies/Copy',
    file: 'src/lab/enemyEngine.ts',
    testFile: '__tests__/labFoeRules.test.ts',
    patches: [{ find: 'export const PICKPOCKET_STEAL_AMOUNT = 8;', replace: 'export const PICKPOCKET_STEAL_AMOUNT = 0;' }],
  },
  {
    id: 24,
    name: 'Chrono-Zero Fast damage bonus broken (1.4 -> 1.0)',
    subsystem: 'Enemies/Copy',
    file: 'src/lab/enemyEngine.ts',
    testFile: '__tests__/pbt/summitPeakCopyTruth.pbt.test.tsx',
    patches: [{ find: 'export const CHRONO_FAST_DMG_MULT = 1.4;', replace: 'export const CHRONO_FAST_DMG_MULT = 1.0;' }],
  },

  // ── Copy-vs-Runtime Truth (25) ────────────────────────────────────────────
  {
    id: 25,
    name: 'Banned term ("dimension") injected into weapon bullet copy',
    subsystem: 'CopyTruth',
    file: 'src/lab/itemBullets.ts',
    testFile: '__tests__/pbt/summitPeakCopyTruth.pbt.test.tsx',
    patches: [{ find: "'keen-dagger': does([['crit', '+40% Crit chance'], ['hit', '+35% damage']]),", replace: "'keen-dagger': does([['crit', '+40% Crit per dimension'], ['hit', '+35% damage']])," }],
  },

  // ── Save Persistence (26) ─────────────────────────────────────────────────
  {
    id: 26,
    name: 'labRunGoesOn drops active fight saves',
    subsystem: 'Persistence',
    file: 'src/lab/runSave.ts',
    testFile: '__tests__/pbt/summitPeakPersistenceAndRealWorld.pbt.test.ts',
    patches: [{ find: "run.phase === 'fight' || run.phase === 'shop'", replace: "run.phase === 'shop'" }],
  },

  // ── Co-Op Summit Peak Durable Object (27..28) ─────────────────────────────
  {
    id: 27,
    name: "Co-Op mode:'lab' routes START_CLIMB to Spire map instead of fight",
    subsystem: 'Co-Op',
    file: 'workers/coop-room/src/coopRoom.ts',
    testFile: 'test/coopRoom.pbt.test.ts',
    runner: 'coop-vitest',
    patches: [{ find: "const targetPhase: CoopPhase = isLab ? 'fight' : 'map';", replace: "const targetPhase: CoopPhase = 'map';" }],
  },
  {
    id: 28,
    name: "Co-Op mode:'lab' skips lab-f1 initial node",
    subsystem: 'Co-Op',
    file: 'workers/coop-room/src/coopRoom.ts',
    testFile: 'test/coopRoom.pbt.test.ts',
    runner: 'coop-vitest',
    patches: [{ find: "const initialNodeId: string | null = isLab ? 'lab-f1' : null;", replace: "const initialNodeId: string | null = null;" }],
  },

  // ── 6-Class Bug-Hunt Regression Mutants (29..34) ──────────────────────────
  {
    id: 29,
    name: 'Magnet + Crossbow Sight additive Mark stacking regressed to MAX',
    subsystem: 'ClassA/HUDParity',
    file: 'src/lab/engine.ts',
    testFile: '__tests__/pbt/summitPeakInteractions.pbt.test.ts',
    patches: [
      {
        find: 'const totalOpeningMarks = Math.min(boardSize, wantMagnetMarks + wantXbowMarks);',
        replace: 'const totalOpeningMarks = Math.min(boardSize, Math.max(wantMagnetMarks, wantXbowMarks));',
      },
    ],
  },
  {
    id: 30,
    name: 'Corgi Golden Ball conservation dropped on Wave-0 / Echo clears',
    subsystem: 'ClassB/EntityConservation',
    file: 'src/lab/engine.ts',
    testFile: '__tests__/labArchetypesAndBugs.test.ts',
    patches: [
      {
        find: "        !pendingCorgiBallBounce &&\n        run.fighter === 'Corgi' &&",
        replace: "        !refillOpts?.isWave0 &&\n        run.fighter === 'Corgi' &&",
      },
      {
        find: "        if (run.fighter === 'Corgi' && !fight.board.some(c => Boolean(c.isGoldenBall))) {",
        replace: "        if (false && run.fighter === 'Corgi' && !fight.board.some(c => Boolean(c.isGoldenBall))) {",
      },
      {
        find: "  if (run.fighter === 'Corgi' && fight.foeHp > 0 && !fight.board.some(c => Boolean(c.isGoldenBall))) {",
        replace: "  if (false && run.fighter === 'Corgi' && fight.foeHp > 0 && !fight.board.some(c => Boolean(c.isGoldenBall))) {",
      },
    ],
  },
  {
    id: 31,
    name: 'AoE / Wipe Piñata break skips payout (silent deletion)',
    subsystem: 'ClassB/PayoutConservation',
    file: 'src/lab/engine.ts',
    testFile: '__tests__/labArchetypesAndBugs.test.ts',
    patches: [
      {
        find: "      const brokeSticky = Boolean(\n        card.bounty ||\n          card.stickyCharges === 1 ||\n          (card.health === 1 && card.stickyCharges !== undefined) ||\n          (breakOpts?.forceCleared && ((card.stickyCharges ?? 0) > 0 || (card.health ?? 1) > 1))\n      );\n      if (!brokeSticky) return;",
        replace: "      if (breakOpts?.inPhaseB) return;\n      const brokeSticky = Boolean(\n        card.bounty ||\n          card.stickyCharges === 1 ||\n          (card.health === 1 && card.stickyCharges !== undefined) ||\n          (breakOpts?.forceCleared && ((card.stickyCharges ?? 0) > 0 || (card.health ?? 1) > 1))\n      );\n      if (!brokeSticky) return;",
      },
    ],
  },
  {
    id: 32,
    name: 'Hourglass Hoard drops deckState sync (infinite Cursed Chests)',
    subsystem: 'ClassD/StateLeak',
    file: 'src/lab/engine.ts',
    testFile: '__tests__/labArchetypesAndBugs.test.ts',
    patches: [
      {
        find: "    { coopMode: opts?.coopMode, deckState }\n  );\n  if (dareRes.deckState) {\n    deckState = dareRes.deckState;\n  } else if (dareRes.run.deck) {\n    deckState = { ...deckState, deck: dareRes.run.deck };\n  }",
        replace: "    { coopMode: opts?.coopMode }\n  );",
      },
    ],
  },
  {
    id: 33,
    name: 'Post-Echo board-spawner replenishment bypassed',
    subsystem: 'ClassD/EchoOrdering',
    file: 'src/lab/engine.ts',
    testFile: '__tests__/labArchetypesAndBugs.test.ts',
    patches: [
      {
        find: 'const totalWantTargetMarks = Math.min(fight.board.length, wantMagnetRep + wantXbowRep);',
        replace: 'const totalWantTargetMarks = 0;',
      },
    ],
  },
  {
    id: 34,
    name: "Bowling Ball falsely tagged produces:['laser'] (Optic Focus leak)",
    subsystem: 'ClassE/TagHonesty',
    file: 'src/lab/catalog.ts',
    testFile: '__tests__/pbt/summitPeakCopyTruth.pbt.test.tsx',
    patches: [
      {
        find: "    id: 'bowling-ball',\n    name: 'Bowling Ball',\n    icon: 'delapouite/bowling-strike',\n    accent: '#B91C1C',\n    rarity: 2,\n    price: 24,\n    scope: 'wave',\n    isBoardShaper: true,\n    produces: ['board', 'slot_power'],",
        replace: "    id: 'bowling-ball',\n    name: 'Bowling Ball',\n    icon: 'delapouite/bowling-strike',\n    accent: '#B91C1C',\n    rarity: 2,\n    price: 24,\n    scope: 'wave',\n    isBoardShaper: true,\n    produces: ['board', 'laser', 'fire'],",
      },
    ],
  },
  // ── Round-2 Bug-Hunt Mutants (35..36) ─────────────────────────────────────
  {
    id: 35,
    name: 'Board Wipe drops forceCleared flag (skips 2-HP+ Sticky payouts)',
    subsystem: 'ClassB/Round2',
    file: 'src/lab/engine.ts',
    testFile: '__tests__/labArchetypesAndBugs.test.ts',
    patches: [
      {
        find: 'resolveStickyAndPinataBreak(s, c, { inPhaseB: true, hopDepth: wave.hopDepth, forceCleared: true });',
        replace: 'resolveStickyAndPinataBreak(s, c, { inPhaseB: true, hopDepth: wave.hopDepth });',
      },
    ],
  },
  {
    id: 36,
    name: 'craft-links-2 drops startingLinks cap guard in buyLabShopOffer',
    subsystem: 'ClassF/Round2',
    file: 'src/lab/engine.ts',
    testFile: '__tests__/labArchetypesAndBugs.test.ts',
    patches: [
      {
        find: '      if (nextRun.attrs.startingLinks >= LAB_MAX_ACTIVE_LINKS) return run;',
        replace: '      if (false && nextRun.attrs.startingLinks >= LAB_MAX_ACTIVE_LINKS) return run;',
      },
    ],
  },
  // ── Honest Balance & Real-Player Trap Mutants (37..41) ────────────────────
  {
    id: 37,
    name: 'Cairn Turtle Slot-4 mandatory target dropped in finalizeLabBoardState (s4=0 deadlock returns)',
    subsystem: 'HonestBalance/CairnS4',
    file: 'src/lab/engine.ts',
    testFile: '__tests__/pbt/summitPeakHonestBalance.pbt.test.ts',
    patches: [
      {
        find: "  const isCairnBoard = run?.fighter === 'Cairn Turtle' || (!run && fight.cairnSlot !== undefined);",
        replace: '  const isCairnBoard = false;',
      },
    ],
  },
  {
    id: 38,
    name: 'hasStickyBuild regresses to STICKY_RELIC_IDS payoff loop (sticky-shrapnel feeds candy-cannon)',
    subsystem: 'HonestBalance/ShopPayoff',
    file: 'src/lab/engine.ts',
    testFile: '__tests__/pbt/summitPeakHonestBalance.pbt.test.ts',
    patches: [
      {
        find: '  run.relics.some(rid => STICKY_GENERATOR_RELIC_IDS.has(rid)) ||',
        replace: '  run.relics.some(rid => STICKY_RELIC_IDS.has(rid)) ||',
      },
    ],
  },
  {
    id: 39,
    name: 'pickLabHintSet drops Cairn Turtle Slot-4 hero-habit priority',
    subsystem: 'HonestBalance/HintAwareness',
    file: 'src/lab/engine.ts',
    testFile: '__tests__/pbt/summitPeakHonestBalance.pbt.test.ts',
    patches: [
      {
        find: "    if (fighter === 'Cairn Turtle' && slots.includes(cairnSlot)) {\n      score += 460;\n    }",
        replace: "    if (false && fighter === 'Cairn Turtle' && slots.includes(cairnSlot)) {\n      score += 460;\n    }",
      },
    ],
  },
  {
    id: 40,
    name: 'board_shrinker floor lowered from 8 to 6 (Panda 9-card Tunnel Bore deadlock returns)',
    subsystem: 'HonestBalance/CompactShrink',
    file: 'src/lab/enemyEngine.ts',
    testFile: '__tests__/pbt/summitPeakHonestBalance.pbt.test.ts',
    patches: [
      {
        find: 'export const BOARD_SHRINKER_MIN_SIZE = 8;',
        replace: 'export const BOARD_SHRINKER_MIN_SIZE = 6;',
      },
    ],
  },
  {
    id: 41,
    name: 'kintsugi-gold glass===0 dead-relic guard dropped in isRelicDeadForBuild',
    subsystem: 'HonestBalance/ShopPayoff',
    file: 'src/lab/engine.ts',
    testFile: '__tests__/pbt/summitPeakHonestBalance.pbt.test.ts',
    patches: [
      {
        find: "  if (r.id === 'kintsugi-gold' && !hasGlass) return true;",
        replace: "  if (false && r.id === 'kintsugi-gold' && !hasGlass) return true;",
      },
    ],
  },
  {
    id: 42,
    name: 'Fake 0.84x Sly Fox speed cheat re-injected into botCalibrator.ts',
    subsystem: 'HonestBalance/Thermometer',
    file: 'src/lab/balance/botCalibrator.ts',
    testFile: '__tests__/pbt/summitPeakHonestBalance.pbt.test.ts',
    patches: [
      {
        find: '  let searchTaxMult = 1.0;\n  if (profile.honorsHeroCadence) {',
        replace: "  let searchTaxMult = fighter === 'Sly Fox' ? 0.84 : 1.0;\n  if (profile.honorsHeroCadence) {",
      },
    ],
  },
];

// ─── Backup / Restore Safety Harness ─────────────────────────────────────────

const activeBackups = new Map<string, string>();
let activeChild: ChildProcess | null = null;

const restoreAllBackups = (): void => {
  for (const [absPath, orig] of activeBackups.entries()) {
    try {
      fs.writeFileSync(absPath, orig, 'utf8');
    } catch {
      // ignore during crash cleanup
    }
  }
  activeBackups.clear();
};

const installSignalTraps = (): void => {
  const onSignal = (sig: NodeJS.Signals) => {
    try { activeChild?.kill('SIGTERM'); } catch { /* ignore */ }
    restoreAllBackups();
    process.stderr.write(`\n[pbt-mutation-check] Caught ${sig}; restored all mutated files cleanly.\n`);
    process.exit(130);
  };
  process.on('SIGINT', onSignal);
  process.on('SIGTERM', onSignal);
  process.on('SIGHUP', onSignal);
  process.on('uncaughtException', err => {
    restoreAllBackups();
    console.error('[pbt-mutation-check] Uncaught exception:', err);
    process.exit(1);
  });
};

const applyPatches = (src: string, patches: readonly MutantPatch[]): { ok: true; next: string } | { ok: false; reason: string } => {
  let cur = src;
  for (const p of patches) {
    const candidates = [p.find, ...(p.altFinds ?? [])];
    let matched: string | null = null;
    for (const c of candidates) {
      const idx = cur.indexOf(c);
      if (idx >= 0 && cur.indexOf(c, idx + 1) === -1) {
        matched = c;
        break;
      }
    }
    if (!matched) {
      return { ok: false, reason: `Pattern did not match uniquely: ${JSON.stringify(p.find.slice(0, 80))}` };
    }
    cur = cur.replace(matched, p.replace);
  }
  return { ok: true, next: cur };
};

const runCommandCapture = (
  cmd: string,
  args: string[],
  opts: { cwd?: string; env?: Record<string, string | undefined> } = {}
): Promise<{ code: number; output: string }> =>
  new Promise(resolve => {
    let out = '';
    const child = spawn(cmd, args, {
      cwd: opts.cwd ?? REPO_ROOT,
      env: { ...process.env, ...(opts.env ?? {}) } as NodeJS.ProcessEnv,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    activeChild = child;
    child.stdout?.on('data', d => { out += String(d); });
    child.stderr?.on('data', d => { out += String(d); });
    child.on('close', code => {
      activeChild = null;
      resolve({ code: code ?? 1, output: out.replace(ANSI_RE, '') });
    });
  });

const extractFailureHeadline = (output: string): string => {
  const lines = output.split(/\r?\n/).map(l => l.trim());
  const hit = lines.find(l => l.startsWith('● ') || l.startsWith('FAIL ') || l.includes('Expected:') || l.includes('Error:'));
  return (hit ?? 'Test exited non-zero').slice(0, 110);
};

async function runSingleMutant(m: MutantSpec, dryRun: boolean): Promise<MutantResult> {
  const t0 = Date.now();
  const absPath = path.join(REPO_ROOT, m.file);
  if (!fs.existsSync(absPath)) {
    return { mutant: m, status: 'APPLY_ERR', killedBy: '', elapsedMs: Date.now() - t0, detail: `File not found: ${m.file}` };
  }
  const orig = fs.readFileSync(absPath, 'utf8');
  const patched = applyPatches(orig, m.patches);
  if (!patched.ok) {
    return { mutant: m, status: 'APPLY_ERR', killedBy: '', elapsedMs: Date.now() - t0, detail: patched.reason };
  }
  if (dryRun) {
    return { mutant: m, status: 'VALID', killedBy: m.testFile, elapsedMs: Date.now() - t0 };
  }

  activeBackups.set(absPath, orig);
  try {
    fs.writeFileSync(absPath, patched.next, 'utf8');
    const res =
      m.runner === 'coop-vitest'
        ? await runCommandCapture('npm', ['--prefix', 'workers/coop-room', 'test', '--', m.testFile])
        : await runCommandCapture(JEST_BIN, ['--watchAll=false', '--bail', '--maxWorkers=2', m.testFile]);

    const elapsedMs = Date.now() - t0;
    if (res.code === 0) {
      return { mutant: m, status: 'SURVIVED', killedBy: '', elapsedMs, detail: 'Test suite passed despite mutant!' };
    }
    if (/SyntaxError|TS1\d{3}:|Transform failed/i.test(res.output)) {
      return { mutant: m, status: 'SYNTAX_ERR', killedBy: '', elapsedMs, detail: extractFailureHeadline(res.output) };
    }
    return { mutant: m, status: 'KILLED', killedBy: extractFailureHeadline(res.output), elapsedMs, detail: res.output.slice(-600) };
  } finally {
    fs.writeFileSync(absPath, orig, 'utf8');
    activeBackups.delete(absPath);
  }
}

async function runDeepFuzz(): Promise<void> {
  const seeds = [20260422, 20260501, 20260615];
  const runs = process.env.PBT_NUM_RUNS ?? '120';
  console.log(`\nRunning Summit Peak --deep-fuzz soak (PBT_NUM_RUNS=${runs} × ${seeds.length} seeds)...\n`);
  for (const seed of seeds) {
    const res = await runCommandCapture(
      JEST_BIN,
      ['--watchAll=false', '--maxWorkers=2', '__tests__/pbt/summitPeak'],
      { env: { PBT_NUM_RUNS: runs, PBT_SEED: String(seed) } }
    );
    if (res.code !== 0) {
      console.error(`\n✗ Deep-fuzz FAILED at seed=${seed}:\n${res.output.slice(-2000)}`);
      process.exit(1);
    }
    console.log(`  ✓ Deep-fuzz seed=${seed} (PBT_NUM_RUNS=${runs}) PASSED`);
  }
  console.log('\n✓ All Summit Peak deep-fuzz seeds passed!\n');
}

async function main(): Promise<void> {
  installSignalTraps();
  const argv = process.argv.slice(2);
  const dryRun = argv.includes('--dry-run');
  const verbose = argv.includes('--verbose');
  const deepFuzz = argv.includes('--deep-fuzz');

  if (deepFuzz) {
    await runDeepFuzz();
    return;
  }

  let selected = [...MUTANTS];
  const onlyIdx = argv.indexOf('--only');
  if (onlyIdx >= 0 && argv[onlyIdx + 1]) {
    const ids = new Set(argv[onlyIdx + 1].split(',').map(x => Number(x.trim())).filter(Number.isFinite));
    selected = selected.filter(m => ids.has(m.id));
  }

  console.log(`\nSummit Peak PBT Mutation Check (${dryRun ? 'DRY-RUN' : 'LIVE'}, ${selected.length} mutants)\n`);
  const results: MutantResult[] = [];
  for (const m of selected) {
    const r = await runSingleMutant(m, dryRun);
    results.push(r);
    const badge = r.status === 'KILLED' || r.status === 'VALID' ? '✓' : '✗';
    console.log(`  ${badge} #${String(m.id).padStart(2, '0')} [${r.status.padEnd(9)}] (${m.subsystem}) ${m.name} (${r.elapsedMs}ms)`);
    if (verbose && r.killedBy) console.log(`      Killed by: ${r.killedBy}`);
    if (r.status !== 'KILLED' && r.status !== 'VALID' && r.detail) {
      console.log(`      Detail: ${r.detail}`);
    }
  }

  const bad = results.filter(r => r.status !== 'KILLED' && r.status !== 'VALID');
  console.log(`\nSummary: ${results.length - bad.length}/${results.length} ${dryRun ? 'VALID' : 'KILLED'}, ${bad.length} failed.\n`);
  if (bad.length > 0) process.exit(1);
}

main().catch(err => {
  restoreAllBackups();
  console.error(err);
  process.exit(1);
});
