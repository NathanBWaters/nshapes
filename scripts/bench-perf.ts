/**
 * Reproducible performance benchmark suite for TrioEvo (TrioEvo).
 *
 * Measures core card/set math, dealer/board sculpting, adventure combat engine
 * hot loops, bot decision/simulation throughput, and balance pipeline slices.
 *
 * Every benchmark emits an anti-DCE deterministic checksum so BEFORE vs AFTER
 * comparisons verify 100% behavioral equivalence alongside speedup ratios.
 *
 * Usage:
 *   npx tsx scripts/bench-perf.ts
 *   npx tsx scripts/bench-perf.ts --save /tmp/perf-before.json
 *   npx tsx scripts/bench-perf.ts --compare /tmp/perf-before.json
 *   npx tsx scripts/bench-perf.ts --json
 */
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import { performance } from 'perf_hooks';

import type { AttributeName, Card, CharacterName } from '../src/types';
import { createDeck, findAllCombinations, isValidCombination } from '../src/utils/gameUtils';
import { findSet } from '../src/utils/matchResolution';
import {
  allSets,
  countDifferentAttributes,
  hasAnySet,
  matchTypesOf,
} from '../src/adventure/engine/sets';
import { boardVariety, buildDeck, variedDeal } from '../src/adventure/engine/dealer';
import { liveRules, modifiersOf } from '../src/adventure/engine/sources';
import { growthModifiers } from '../src/adventure/data/weaponGrowth';
import { createRng } from '../src/adventure/engine/rng';
import { createRun, runReducer } from '../src/adventure/engine/run';
import { BOTS, chooseSet, simulateRun } from '../src/adventure/engine/bot';
import { getLevel } from '../src/adventure/data/levels';
import { createMaxedSave } from '../src/adventure/progress';
import { DEFAULT_CALIBRATED_HUMAN_BOT, runGauntlet } from '../src/adventure/balance/gauntlet';
import { computePowerRankings } from '../src/adventure/balance/powerRank';
import type { Snapshot } from '../src/adventure/balance/report';
import type { FullBalanceAtlasData } from '../src/adventure/balance/analytics';
import type { GauntletReport } from '../src/adventure/balance/gauntlet';

interface BenchResult {
  name: string;
  category: 'set_math' | 'dealer' | 'engine' | 'simulation' | 'balance';
  iterations: number;
  totalMs: number;
  msPerOp: number;
  opsPerSec: number;
  checksum: string;
}

interface BenchReport {
  timestamp: string;
  nodeVersion: string;
  results: BenchResult[];
}

const ROOT_DIR = path.resolve(__dirname, '..');

const bench = (
  name: string,
  category: BenchResult['category'],
  iterations: number,
  warmup: number,
  fn: (i: number) => number | string
): BenchResult => {
  for (let i = 0; i < warmup; i++) fn(i);
  const hash = crypto.createHash('sha256');
  let acc = 0;
  const t0 = performance.now();
  for (let i = 0; i < iterations; i++) {
    const out = fn(i);
    if (typeof out === 'number') {
      acc = (acc * 31 + Math.trunc(out * 1000)) | 0;
    } else {
      hash.update(out);
    }
  }
  const totalMs = performance.now() - t0;
  hash.update(String(acc));
  const msPerOp = totalMs / iterations;
  const opsPerSec = totalMs > 0 ? (iterations / totalMs) * 1000 : 0;
  return {
    name,
    category,
    iterations,
    totalMs,
    msPerOp,
    opsPerSec,
    checksum: hash.digest('hex').slice(0, 12),
  };
};

// Known 20-card 4D cap-set (maximum possible 4D board with ZERO valid Sets!)
// Built deterministically via greedy search over the 81-card 4D deck.
const buildCapSet20 = (deck81: readonly Card[], attrs4: AttributeName[]): Card[] => {
  // Deterministic well-known 20-card cap-set in AG(4, 3):
  // Coordinates in {0,1,2}^4 with no 3 collinear points.
  const coords: [number, number, number, number][] = [
    [0, 0, 0, 0], [0, 0, 0, 1], [0, 0, 1, 0], [0, 0, 1, 1],
    [0, 1, 0, 2], [0, 1, 2, 0], [0, 1, 2, 2], [0, 2, 1, 2],
    [0, 2, 2, 1], [0, 2, 2, 2], [1, 0, 2, 2], [1, 1, 0, 1],
    [1, 1, 1, 0], [1, 1, 1, 2], [1, 1, 2, 1], [1, 2, 0, 0],
    [1, 2, 0, 2], [1, 2, 2, 0], [2, 1, 0, 0], [2, 2, 1, 1],
  ];
  const byCoord = new Map<string, Card>();
  const shapes = ['oval', 'squiggle', 'diamond'] as const;
  const colors = ['red', 'green', 'purple'] as const;
  const numbers = [1, 2, 3] as const;
  const shadings = ['solid', 'striped', 'open'] as const;
  for (const c of deck81) {
    const k = `${shapes.indexOf(c.shape)},${colors.indexOf(c.color)},${numbers.indexOf(c.number)},${shadings.indexOf(c.shading)}`;
    byCoord.set(k, c);
  }
  const board = coords.map(t => byCoord.get(t.join(','))!).filter(Boolean);
  if (board.length !== 20 || hasAnySet(board, attrs4)) {
    // Fallback deterministic greedy cap-set construction if coordinates ever differ
    const rng = createRng(1337);
    const shuffled = rng.shuffle([...deck81]);
    const cap: Card[] = [];
    for (const c of shuffled) {
      if (!hasAnySet([...cap, c], attrs4)) cap.push(c);
      if (cap.length === 20) break;
    }
    return cap;
  }
  return board;
};

const runBenchmarks = (): BenchReport => {
  const attrs2: AttributeName[] = ['shape', 'color'];
  const attrs3: AttributeName[] = ['shape', 'color', 'number'];
  const attrs4: AttributeName[] = ['shape', 'color', 'number', 'shading'];

  const rng = createRng(20260413);
  const deck81 = createDeck(attrs4);
  const deck27 = createDeck(attrs3);
  const deck9 = createDeck(attrs2);

  // Pre-build deterministic boards
  const board12_3d = rng.shuffle([...deck27]).slice(0, 12);
  const board12_4d = rng.shuffle([...deck81]).slice(0, 12);
  const board15_4d = rng.shuffle([...deck81]).slice(0, 15);
  const board21_4d = rng.shuffle([...deck81]).slice(0, 21);
  const capSet20_4d = buildCapSet20(deck81, attrs4);
  const board15_wild = board15_4d.map((c, idx) => (idx === 4 ? { ...c, isWild: true } : c));

  // Pre-build 4,096 mixed valid + invalid 4D triples for isValidCombination / countDifferentAttributes
  const triples4d: Card[][] = [];
  const sets21 = allSets(board21_4d, attrs4);
  for (let i = 0; i < 4096; i++) {
    if (i % 4 === 0 && sets21.length > 0) {
      triples4d.push(sets21[i % sets21.length]);
    } else {
      const a = deck81[(i * 7) % 81];
      const b = deck81[(i * 13 + 11) % 81];
      const c = deck81[(i * 29 + 37) % 81];
      triples4d.push([a, b, c]);
    }
  }

  // Dealer inputs (real 2D 9-card board + 3D 12-card board with 2-copy decks)
  const level1_3 = getLevel('1-3');
  const level2_6 = getLevel('2-6');
  const dealDeck2d = rng.shuffle(buildDeck(level1_3, attrs2));
  const dealBoard2d = dealDeck2d.slice(0, 9);
  const dealRest2d = dealDeck2d.slice(9);
  // Make sure dealRest2d has >= 12 cards (2 copies of 9 = 18; add another copy to simulate full window)
  const dealWindowDeck2d = [...dealRest2d, ...deck9.map(c => ({ ...c, id: `${c.id}-w2` }))].slice(0, 15);

  const dealDeck3d = rng.shuffle(buildDeck(level2_6, attrs3));
  const dealBoard3d = dealDeck3d.slice(0, 12);
  const dealWindowDeck3d = dealDeck3d.slice(12, 27);

  // Rich mid-fight Adventure state for reducer/source/bot micro-benchmarks
  const baseSave = createMaxedSave();
  const richSave = {
    ...baseSave,
    selectedFighter: 'Emperor Penguin' as CharacterName,
    unlockedFighters: ['Emperor Penguin' as CharacterName],
    charms: ['blast-powder', 'flint-spark', 'rainbow-charm', 'echo-stone', 'connector', 'mirror-shard'],
  };
  const level4_10 = getLevel('4-10');
  let midFight = createRun(level4_10, richSave, { seed: 4242 });
  // Advance 8 ticks + 4 valid matches so evolutions, growth, gear, and logs are populated
  for (let step = 0; step < 4 && midFight.status === 'playing'; step++) {
    midFight = runReducer(midFight, { type: 'TICK', ms: 1000 });
    midFight = runReducer(midFight, { type: 'TICK', ms: 1000 });
    const sets = allSets(midFight.board, midFight.attributes);
    if (sets.length > 0) {
      midFight = runReducer(midFight, { type: 'MATCH', cards: sets[0], resolveWeapons: true });
      const ids = midFight.replacing.length > 0 ? midFight.replacing : sets[0].map(c => c.id);
      midFight = runReducer(midFight, { type: 'REPLACE', ids });
    }
  }
  const midFightSets = allSets(midFight.board, midFight.attributes);
  const midFightMods = modifiersOf({
    weapons: midFight.weapons,
    weaponEvolutions: midFight.weaponEvolutions,
    growth: growthModifiers(midFight.growth ?? {}),
    boardLength: midFight.board.length,
    weaponBuilds: midFight.weaponBuilds,
    blankEvolutionRules: midFight.blankEvolutionRules,
  });

  // Simulation suite scenarios (30 diverse seeded fights across campaign worlds, fighters, belts)
  const simScenarios: {
    label: string;
    levelId: string;
    fighter: CharacterName;
    charms: string[];
    seed: number;
    bot: typeof BOTS.average;
  }[] = [
    { label: '1-3_tabby', levelId: '1-3', fighter: 'Orange Tabby', charms: ['blast-powder', 'mending-charm'], seed: 1001, bot: BOTS.average },
    { label: '1-3_corgi', levelId: '1-3', fighter: 'Corgi', charms: ['flint-spark', 'war-drum'], seed: 1002, bot: BOTS.average },
    { label: '1-10_tabby', levelId: '1-10', fighter: 'Orange Tabby', charms: ['blast-powder', 'flint-spark', 'mending-charm'], seed: 2001, bot: BOTS.average },
    { label: '1-10_fox', levelId: '1-10', fighter: 'Sly Fox', charms: ['rainbow-charm', 'echo-stone', 'connector'], seed: 2002, bot: BOTS.expert },
    { label: '1-10_panda', levelId: '1-10', fighter: 'Panda', charms: ['life-vessel', 'thorn-bush', 'mending-charm'], seed: 2003, bot: DEFAULT_CALIBRATED_HUMAN_BOT },
    { label: '2-6_corgi', levelId: '2-6', fighter: 'Corgi', charms: ['blast-powder', 'field-stone', 'mending-charm', 'connector'], seed: 3001, bot: BOTS.average },
    { label: '2-6_penguin', levelId: '2-6', fighter: 'Emperor Penguin', charms: ['rainbow-charm', 'catalyst-prism', 'time-drop', 'mending-charm'], seed: 3002, bot: BOTS.average },
    { label: '2-6_raccoon', levelId: '2-6', fighter: 'Bandit Raccoon', charms: ['mirror-shard', 'bounty-poster', 'magnet', 'flint-spark'], seed: 3003, bot: DEFAULT_CALIBRATED_HUMAN_BOT },
    { label: '2-6_monkey', levelId: '2-6', fighter: 'Monkey', charms: ['pinata', 'greedy-chest', 'wild-card', 'echo-stone'], seed: 3004, bot: BOTS.expert },
    { label: '2-6_turtle', levelId: '2-6', fighter: 'Cairn Turtle', charms: ['field-stone', 'growth-seed', 'web-weaver', 'mending-charm'], seed: 3005, bot: BOTS.average },
    { label: '3-10_fox', levelId: '3-10', fighter: 'Sly Fox', charms: ['blast-powder', 'prismatic-ray', 'chaos-shard', 'echo-stone', 'connector'], seed: 4001, bot: BOTS.average },
    { label: '3-10_ember', levelId: '3-10', fighter: 'Ember Tiger', charms: ['flint-spark', 'cascade-core', 'echo-stone', 'soul-harvest', 'mending-charm'], seed: 4002, bot: BOTS.expert },
    { label: '3-10_hare', levelId: '3-10', fighter: 'March Hare', charms: ['chrono-shard', 'time-drop', 'temporal-rift', 'war-drum', 'mending-charm'], seed: 4003, bot: DEFAULT_CALIBRATED_HUMAN_BOT },
    { label: '3-10_platypus', levelId: '3-10', fighter: 'Crafty Platypus', charms: ['fog-lantern', 'decoy', 'twin-seed', 'mirror-shard', 'mending-charm'], seed: 4004, bot: BOTS.average },
    { label: '3-10_axolotl', levelId: '3-10', fighter: 'Axolotl', charms: ['life-vessel', 'mending-charm', 'life-link', 'soul-harvest', 'devils-bargain'], seed: 4005, bot: BOTS.average },
    { label: '4-10_penguin', levelId: '4-10', fighter: 'Emperor Penguin', charms: ['rainbow-charm', 'catalyst-prism', 'echo-stone', 'chain-reaction', 'field-stone', 'mending-charm'], seed: 5001, bot: BOTS.average },
    { label: '4-10_fox', levelId: '4-10', fighter: 'Sly Fox', charms: ['blast-powder', 'flint-spark', 'prismatic-ray', 'connector', 'neural-network', 'mending-charm'], seed: 5002, bot: BOTS.expert },
    { label: '4-10_panda', levelId: '4-10', fighter: 'Panda', charms: ['glass-sword', 'tightrope', 'snowball', 'war-drum', 'life-vessel', 'mending-charm'], seed: 5003, bot: DEFAULT_CALIBRATED_HUMAN_BOT },
    { label: '4-10_pig', levelId: '4-10', fighter: 'Plump Pig', charms: ['fortunes-favor', 'fortunes-blessing', 'rust', 'greedy-chest', 'pinata', 'mending-charm'], seed: 5004, bot: BOTS.average },
    { label: '4-10_sloth', levelId: '4-10', fighter: 'Sleepy Sloth', charms: ['ice-block', 'tar-pit', 'chain-gang', 'cursed-idol', 'long-fuse', 'mending-charm'], seed: 5005, bot: BOTS.average },
    { label: '4-10_capybara', levelId: '4-10', fighter: 'Chill Capybara', charms: ['crystal-orb', 'seeker-lens', 'clarity-lens', 'rally-horn', 'amplifier-coil', 'mending-charm'], seed: 5006, bot: BOTS.expert },
    { label: '5-5_tabby', levelId: '5-5', fighter: 'Orange Tabby', charms: ['blast-powder', 'flint-spark', 'echo-stone', 'chain-reaction', 'connector', 'mending-charm'], seed: 6001, bot: BOTS.expert },
    { label: '5-5_penguin', levelId: '5-5', fighter: 'Emperor Penguin', charms: ['rainbow-charm', 'catalyst-prism', 'echo-stone', 'field-stone', 'mirror-shard', 'mending-charm'], seed: 6002, bot: BOTS.average },
    { label: '5-5_monkey', levelId: '5-5', fighter: 'Monkey', charms: ['pinata', 'wild-card', 'magnet', 'bounty-poster', 'understudy', 'mending-charm'], seed: 6003, bot: DEFAULT_CALIBRATED_HUMAN_BOT },
  ];

  const preparedSims = simScenarios.map(sc => ({
    ...sc,
    level: getLevel(sc.levelId),
    save: {
      ...baseSave,
      selectedFighter: sc.fighter,
      unlockedFighters: [sc.fighter],
      charms: sc.charms,
    },
  }));

  const results: BenchResult[] = [];

  // 1. Core Set Math
  results.push(
    bench('isValidCombination (4D mixed triples)', 'set_math', 40_000, 1_000, i => {
      const r = isValidCombination(triples4d[i & 4095], attrs4);
      return (r.isValid ? 1 : 0) + r.invalidAttributes.length * 10 + (r.errorMessage.length > 0 ? 100 : 0);
    })
  );

  results.push(
    bench('findAllCombinations (12-card 4D)', 'set_math', 500, 30, () => {
      const sets = findAllCombinations(board12_4d, attrs4);
      let s = sets.length;
      for (let i = 0; i < sets.length; i++) s += sets[i][0].number;
      return s;
    })
  );

  results.push(
    bench('findAllCombinations (21-card 4D MAX_BOARD)', 'set_math', 100, 10, () => {
      const sets = findAllCombinations(board21_4d, attrs4);
      let s = sets.length;
      for (let i = 0; i < sets.length; i++) s += sets[i][0].number + sets[i][2].number;
      return s;
    })
  );

  results.push(
    bench('findSet (20-card 4D cap-set worst-case)', 'set_math', 100, 10, () => {
      const found = findSet(capSet20_4d, attrs4);
      return found ? found.length : 0;
    })
  );

  results.push(
    bench('findSet (12-card 4D)', 'set_math', 1_000, 50, () => {
      const found = findSet(board12_4d, attrs4);
      return found ? found[0].number + found[1].number + found[2].number : 0;
    })
  );

  results.push(
    bench('allSets (12-card 3D)', 'set_math', 3_000, 200, () => {
      const sets = allSets(board12_3d, attrs3);
      return sets.length;
    })
  );

  results.push(
    bench('allSets (15-card 4D)', 'set_math', 2_000, 150, () => {
      const sets = allSets(board15_4d, attrs4);
      return sets.length;
    })
  );

  results.push(
    bench('allSets (21-card 4D MAX_BOARD)', 'set_math', 1_000, 100, () => {
      const sets = allSets(board21_4d, attrs4);
      return sets.length;
    })
  );

  results.push(
    bench('allSets (15-card 4D + Wild)', 'set_math', 1_000, 100, () => {
      const sets = allSets(board15_wild, attrs4);
      return sets.length;
    })
  );

  results.push(
    bench('hasAnySet (20-card 4D cap-set worst-case)', 'set_math', 1_000, 100, () => {
      return hasAnySet(capSet20_4d, attrs4) ? 1 : 0;
    })
  );

  results.push(
    bench('countDifferentAttributes + matchTypesOf (4D)', 'set_math', 50_000, 2_000, i => {
      const t = triples4d[i & 4095];
      return countDifferentAttributes(t, attrs4) + matchTypesOf(t, attrs4).length * 10;
    })
  );

  results.push(
    bench('createDeck (4D 81 cards)', 'set_math', 5_000, 200, () => {
      const d = createDeck(attrs4);
      return d.length + d[0].number + d[80].number;
    })
  );

  // 2. Dealer & Board Sculpting
  results.push(
    bench('boardVariety (12-card 3D)', 'dealer', 1_500, 100, () => {
      const v = boardVariety(board12_3d, attrs3);
      return v.sets * 100 + v.kinds;
    })
  );

  results.push(
    bench('variedDeal (2D 9-card, 3 slots, window 12)', 'dealer', 40, 5, () => {
      const picks = variedDeal(dealBoard2d, [0, 4, 8], dealWindowDeck2d, attrs2);
      return picks ? picks[0] * 100 + picks[1] * 10 + picks[2] : -1;
    })
  );

  results.push(
    bench('variedDeal (3D 12-card, 3 slots, window 12)', 'dealer', 25, 3, () => {
      const picks = variedDeal(dealBoard3d, [1, 5, 9], dealWindowDeck3d, attrs3);
      return picks ? picks[0] * 100 + picks[1] * 10 + picks[2] : -1;
    })
  );

  // 3. Engine Hot Loops
  results.push(
    bench('modifiersOf + liveRules (6 weapons + evos)', 'engine', 5_000, 200, () => {
      const inp = {
        weapons: midFight.weapons,
        weaponEvolutions: midFight.weaponEvolutions,
        growth: growthModifiers(midFight.growth ?? {}),
        boardLength: midFight.board.length,
        weaponBuilds: midFight.weaponBuilds,
        blankEvolutionRules: midFight.blankEvolutionRules,
      };
      const m = modifiersOf(inp);
      const r = liveRules(inp);
      return Object.keys(m).length + r.length * 100;
    })
  );

  results.push(
    bench('runReducer(TICK 1000ms) mid-fight', 'engine', 500, 30, () => {
      const next = runReducer(midFight, { type: 'TICK', ms: 1000 });
      return Math.round(next.elapsedMs + (next.timeLeft ?? 0) * 10 + next.foeHp);
    })
  );

  results.push(
    bench('chooseSet (bot move scoring, 6 weapons + evos)', 'engine', 500, 30, i => {
      const picked = chooseSet(midFight, midFightSets, BOTS.expert, createRng(9000 + i), midFightMods);
      return picked.reduce((sum, c) => sum + c.number, 0);
    })
  );

  // 4. End-to-End Simulation
  results.push(
    bench(`simulateRun (${preparedSims.length} diverse full fights)`, 'simulation', 1, 0, () => {
      const digests: string[] = [];
      for (const sc of preparedSims) {
        const res = simulateRun(sc.level, sc.save, sc.bot, sc.seed);
        const s = res.state;
        digests.push(
          `${sc.label}:${s.status}:${s.endReason ?? ''}:${s.foeHp}:${s.totalDamage}:${s.matches}:${s.mistakes}:${s.coins}:${res.stars}:${s.hearts ?? 'null'}:${Math.round(s.elapsedMs)}:${s.biggestHit}:${s.log.length}`
        );
      }
      return digests.join('|');
    })
  );

  // 5. Balance Tooling Pipeline
  const snapPath = path.join(ROOT_DIR, 'docs/balance-snapshot.json');
  const analyticsPath = path.join(ROOT_DIR, 'docs/balance-analytics.json');
  const gauntletPath = path.join(ROOT_DIR, 'docs/balance-gauntlet.json');
  if (fs.existsSync(snapPath) && fs.existsSync(analyticsPath)) {
    const snapshot = JSON.parse(fs.readFileSync(snapPath, 'utf8')) as Snapshot;
    const analytics = JSON.parse(fs.readFileSync(analyticsPath, 'utf8')) as FullBalanceAtlasData;
    const gauntlet = fs.existsSync(gauntletPath)
      ? (JSON.parse(fs.readFileSync(gauntletPath, 'utf8')) as GauntletReport)
      : null;
    results.push(
      bench('computePowerRankings (balance:power)', 'balance', 20, 3, () => {
        const rep = computePowerRankings({ snapshot, analytics, gauntlet });
        const w = rep.categories.weapons.entries;
        const e = rep.categories.evolutions.entries;
        const f = rep.categories.fighters.entries;
        return `${w.length}:${e.length}:${f.length}:${w[0]?.id}:${w[0]?.powerMult}`;
      })
    );
  }

  results.push(
    bench('runGauntlet mini-slice (2 weapons, 2 evos, 2 fighters, 6 tiers)', 'balance', 1, 0, () => {
      const rep = runGauntlet({
        weaponIds: ['blast-powder', 'rainbow-charm'],
        evolutionIds: ['blast-powder:cluster-charge', 'rainbow-charm:prismatic-flare'],
        fighterNames: ['Orange Tabby', 'Emperor Penguin'],
        weaponSeedsOverride: { T1: 1, T2: 1, T3: 1, T4: 1, T5: 1, T6: 1 },
        fighterSeedsOverride: { T1: 1, T2: 1, T3: 1, T4: 1, T5: 1, T6: 1 },
        evoSeedsOverride: { T1: 0, T2: 0, T3: 1, T4: 1, T5: 1, T6: 0 },
      });
      return [
        ...rep.weapons.map(w => `${w.id}:${w.avgBotLift}:${w.humanBotLift}:${w.spireLift}`),
        ...rep.evolutions.map(e => `${e.id}:${e.avgBotLift}:${e.humanBotLift}`),
        ...rep.fighters.map(f => `${f.id}:${f.avgBotScore}:${f.humanBotScore}`),
      ].join('|');
    })
  );

  return {
    timestamp: new Date().toISOString(),
    nodeVersion: process.version,
    results,
  };
};

const fmtMs = (ms: number): string =>
  ms >= 1000 ? `${(ms / 1000).toFixed(2)}s` : ms >= 1 ? `${ms.toFixed(2)}ms` : `${(ms * 1000).toFixed(2)}µs`;

const fmtOps = (ops: number): string =>
  ops >= 1_000_000
    ? `${(ops / 1_000_000).toFixed(2)}M/s`
    : ops >= 1_000
      ? `${(ops / 1_000).toFixed(1)}k/s`
      : `${ops.toFixed(1)}/s`;

function main() {
  const args = process.argv.slice(2);
  const getArg = (flag: string): string | undefined => {
    const idx = args.indexOf(flag);
    return idx >= 0 && idx + 1 < args.length ? args[idx + 1] : undefined;
  };
  const jsonMode = args.includes('--json');
  const savePath = getArg('--save');
  const comparePath = getArg('--compare');

  const report = runBenchmarks();

  if (savePath) {
    fs.writeFileSync(savePath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  }

  if (jsonMode) {
    console.log(JSON.stringify(report, null, 2));
    return;
  }

  if (comparePath && fs.existsSync(comparePath)) {
    const before = JSON.parse(fs.readFileSync(comparePath, 'utf8')) as BenchReport;
    const beforeMap = new Map(before.results.map(r => [r.name, r]));
    console.log('\n| Benchmark | Before | After | Speedup | Checksum Match |');
    console.log('|---|---:|---:|---:|:---:|');
    for (const after of report.results) {
      const b = beforeMap.get(after.name);
      if (!b) {
        console.log(`| ${after.name} | N/A | ${fmtMs(after.msPerOp)} (${fmtOps(after.opsPerSec)}) | N/A | ${after.checksum} |`);
        continue;
      }
      const speedup = b.msPerOp / Math.max(1e-9, after.msPerOp);
      const match = b.checksum === after.checksum ? 'PASS' : `DIFF (${b.checksum} vs ${after.checksum})`;
      const badge = speedup >= 100 ? `**${speedup.toFixed(1)}x**` : `${speedup.toFixed(2)}x`;
      console.log(
        `| ${after.name} | ${fmtMs(b.msPerOp)} (${fmtOps(b.opsPerSec)}) | ${fmtMs(after.msPerOp)} (${fmtOps(after.opsPerSec)}) | ${badge} | ${match} |`
      );
    }
    return;
  }

  console.log(`\nTrioEvo Performance Benchmark (${report.nodeVersion})`);
  console.log('| Benchmark | Iters | Total | Per-Op | Ops/Sec | Checksum |');
  console.log('|---|---:|---:|---:|---:|---|');
  for (const r of report.results) {
    console.log(
      `| ${r.name} | ${r.iterations} | ${fmtMs(r.totalMs)} | ${fmtMs(r.msPerOp)} | ${fmtOps(r.opsPerSec)} | \`${r.checksum}\` |`
    );
  }
}

main();
