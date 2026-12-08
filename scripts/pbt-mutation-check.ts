#!/usr/bin/env npx tsx
/**
 * PBT Mutation-Test Proof & Deep-Fuzz Harness (`scripts/pbt-mutation-check.ts`).
 *
 * Proves that NShapes' fast-check Property-Based Testing (PBT) suite (`__tests__/pbt/`)
 * catches real, subtle future regressions across every subsystem by injecting 35 surgical
 * single-concern mutants into the current working tree ONE at a time, running each
 * mutant's paired PBT suite with `--bail`, and immediately restoring the exact original
 * file contents in a `finally` block (with `SIGINT`/`SIGTERM`/`SIGHUP` + exception
 * cleanup traps so `src/` is NEVER left dirty even on Ctrl-C).
 *
 * Modes:
 *   npx tsx scripts/pbt-mutation-check.ts               # Run all 35 mutants (exits 0 iff 35/35 KILLED)
 *   npx tsx scripts/pbt-mutation-check.ts --dry-run     # Verify all 35 mutant patterns match cleanly (read-only)
 *   npx tsx scripts/pbt-mutation-check.ts --only 1,4,11 # Run a subset of mutants by ID
 *   npx tsx scripts/pbt-mutation-check.ts --verbose     # Print killing failure snippets for each mutant
 *   npx tsx scripts/pbt-mutation-check.ts --deep-fuzz   # Soak unmodified __tests__/pbt across high PBT_NUM_RUNS & seeds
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
  /** Syntactically valid replacement introducing the targeted regression. */
  readonly replace: string;
}

export interface MutantSpec {
  readonly id: number;
  readonly name: string;
  readonly subsystem: string;
  readonly file: string;
  readonly testFile: string;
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
 * 35 realistic, subtle regression mutants spanning every NShapes subsystem
 * (15 PBT 2.0 core + 8 PBT 3.0 PostHog + 12 PBT 4.0 Combat/Summit/Economy/Prism/Social):
 *   1. Weapon growth cap            (`growth.ts`                -> `weapons.pbt.test.ts`)
 *   2. Untimed free Ascension       (`fight.ts`                 -> `evolutions.pbt.test.ts`)
 *   3. Uncapped holoMultBonus       (`rules/engine.ts`          -> `evolutions.pbt.test.ts`)
 *   4. Echo ladderRungAtLeast leak  (`rules/engine.ts`          -> `passives.pbt.test.ts`)
 *   5. Scaling passive decay cap    (`passives.ts`              -> `passives.pbt.test.ts`)
 *   6. Reducer in-place mutation    (`fight.ts`                 -> `statefulModel.pbt.test.ts`)
 *   7. Math.random() determinism    (`run.ts`                   -> `statefulModel.pbt.test.ts`)
 *   8. Heavy Hitter off-by-one      (`run.ts`                   -> `statefulModel.pbt.test.ts`)
 *   9. Rainbow Echo followUp drop   (`MultiplierIgnition.tsx`   -> `scoring.pbt.test.ts`)
 *  10. Missing scaling_passive UI   (`DamageSourceExplainer.tsx`-> `uiExplanations.pbt.test.tsx`)
 *  11. Evolution copy-vs-code lie   (`weaponEvolutions.ts`      -> `copyTruth.pbt.test.tsx`)
 *  12. Enemy pointsMultiplier m²    (`run.ts`                   -> `enemiesAndModes.pbt.test.ts`)
 *  13. Spire malformed shop crash   (`spire/save.ts`            -> `enemiesAndModes.pbt.test.ts`)
 *  14. Co-Op COOP_SYNC_BOSS NaN     (`run.ts`                   -> `enemiesAndModes.pbt.test.ts`)
 *  15. Co-Op circular JSON crash    (`coop/protocol.ts`         -> `enemiesAndModes.pbt.test.ts`)
 *  16. Non-MATCH biggestHit drop    (`run.ts`                   -> `realWorldInvariants.pbt.test.ts`)
 *  17. Dead Hint wipe-reset drop    (`run.ts`                   -> `realWorldInvariants.pbt.test.ts`)
 *  18. Spire replay summitScaling   (`posthogBreakdown.ts`      -> `realWorldInvariants.pbt.test.ts`)
 *  19. JourneyStage ignores Spire   (`posthog.ts`               -> `realWorldInvariants.pbt.test.ts`)
 *  20. Encore idle 1-shot double    (`evolutions.ts`            -> `realWorldInvariants.pbt.test.ts`)
 *  21. Encore! provenance strip     (`evolutions.ts`            -> `realWorldInvariants.pbt.test.ts`)
 *  22. Sticky causedByEvoId poison  (`fight.ts`                 -> `realWorldInvariants.pbt.test.ts`)
 *  23. replay.ts RN/MMKV leak       (`replay.ts`                -> `realWorldInvariants.pbt.test.ts`)
 *  24. 5-trait background split     (`gameUtils.ts`             -> `combatSoundness.pbt.test.ts`)
 *  25. Entropy nextAccum=100 leak   (`entropy.ts`               -> `combatSoundness.pbt.test.ts`)
 *  26. Sculptor banishment bypass   (`dealer.ts`                -> `combatSoundness.pbt.test.ts`)
 *  27. Replacing Hot Potato hurt    (`gear.ts`                  -> `combatSoundness.pbt.test.ts`)
 *  28. Summit shop buy<sell profit  (`spire/engine/runState.ts` -> `summitAndCoopSoundness.pbt.test.ts`)
 *  29. Co-Op gift 50c cash printer  (`spire/engine/coopHelpers` -> `summitAndCoopSoundness.pbt.test.ts`)
 *  30. Impossible hintsLeft roll    (`spire/engine/challenges`  -> `summitAndCoopSoundness.pbt.test.ts`)
 *  31. Recap ally damage dead ??    (`spire/engine/summitRecap` -> `summitAndCoopSoundness.pbt.test.ts`)
 *  32. normalizeSkillNodes cap skip (`adventure/progress.ts`    -> `economyPrismSocial.pbt.test.ts`)
 *  33. Prism Ante 68 NaN overflow   (`prism/data/blinds.ts`     -> `economyPrismSocial.pbt.test.ts`)
 *  34. Username invisible /g drop   (`social/username.ts`       -> `economyPrismSocial.pbt.test.ts`)
 *  35. Highlight wave-1 KO clincher (`social/highlightReel.ts`  -> `economyPrismSocial.pbt.test.ts`)
 */
export const MUTANTS: readonly MutantSpec[] = [
  {
    id: 1,
    name: 'Weapon growth cap regression',
    subsystem: 'Weapons/Growth',
    file: 'src/adventure/engine/growth.ts',
    testFile: '__tests__/pbt/weapons.pbt.test.ts',
    patches: [
      {
        find: '      if (track.stacks >= (def.max ?? Infinity)) return;',
        replace: '      // [MUTANT-1] removed maxed-track early return',
      },
    ],
  },
  {
    id: 2,
    name: 'Untimed free Ascension regression',
    subsystem: 'Evolutions/Untimed',
    file: 'src/adventure/engine/fight.ts',
    testFile: '__tests__/pbt/evolutions.pbt.test.ts',
    patches: [
      {
        find: "    if (extMs > 0) d._hooks.extendEvolutions?.(d, extMs, 'all', undefined, { advancePermanent: false });",
        replace: "    if (extMs > 0) d._hooks.extendEvolutions?.(d, extMs, 'all', undefined);",
      },
    ],
  },
  {
    id: 3,
    name: 'Uncapped holoMultBonus regression',
    subsystem: 'Evolutions/Scaling',
    file: 'src/adventure/rules/engine.ts',
    testFile: '__tests__/pbt/evolutions.pbt.test.ts',
    patches: [
      {
        find: "    case 'holoMultBonus': fs.holoMultBonus = applyDelta(fs.holoMultBonus ?? 0, 0, true, BASE_RULES.maxHoloMultBonus); break;",
        replace: "    case 'holoMultBonus': fs.holoMultBonus = applyDelta(fs.holoMultBonus ?? 0, 0, true); break;",
      },
    ],
  },
  {
    id: 4,
    name: 'Echo isolation ladderRungAtLeast leak',
    subsystem: 'Passives/Echo',
    file: 'src/adventure/rules/engine.ts',
    testFile: '__tests__/pbt/passives.pbt.test.ts',
    patches: [
      {
        find: [
          "    case 'ladderRungAtLeast':",
          '      if (d._setCtx?.isEcho) return false;',
          '      return (d._setCtx?.ladderRung ?? d.passive.prismRung) >= c.n;',
        ].join('\n'),
        replace: [
          "    case 'ladderRungAtLeast':",
          '      return (d._setCtx?.ladderRung ?? d.passive.prismRung) >= c.n;',
        ].join('\n'),
      },
    ],
  },
  {
    id: 5,
    name: 'Scaling passive decay past-cap bug',
    subsystem: 'Passives/Decay',
    file: 'src/adventure/engine/passives.ts',
    testFile: '__tests__/pbt/passives.pbt.test.ts',
    patches: [
      {
        find: '  const effStacks = Math.min(curStacks, maxCapStacks);',
        replace: '  const effStacks = curStacks;',
      },
    ],
  },
  {
    id: 6,
    name: 'Reducer in-place state mutation',
    subsystem: 'Engine/Immutability',
    file: 'src/adventure/engine/fight.ts',
    testFile: '__tests__/pbt/statefulModel.pbt.test.ts',
    patches: [
      {
        find: '  events: [...s.events],',
        replace: '  events: s.events,',
      },
    ],
  },
  {
    id: 7,
    name: 'Determinism / Math.random() leak',
    subsystem: 'Engine/Determinism',
    file: 'src/adventure/engine/run.ts',
    testFile: '__tests__/pbt/statefulModel.pbt.test.ts',
    patches: [
      {
        find: '  const allRewards = normalizeAdventureRewards(d, cards, rawRewards);',
        replace:
          '  const allRewards = normalizeAdventureRewards(d, cards, rawRewards); if (Math.random() < 0.5) d.fightBaseDamageBonus += 1;',
      },
    ],
  },
  {
    id: 8,
    name: 'Heavy Hitter linearity off-by-one',
    subsystem: 'Scoring/Metamorphic',
    file: 'src/adventure/engine/run.ts',
    testFile: '__tests__/pbt/statefulModel.pbt.test.ts',
    patches: [
      {
        find: [
          '    traps.bonus +',
          '    d.bonusDamagePerMatch +',
          '    (m.setDamage ?? 0) +',
        ].join('\n'),
        replace: [
          '    traps.bonus +',
          '    (d.bonusDamagePerMatch > 0 ? d.bonusDamagePerMatch + 1 : 0) +',
          '    (m.setDamage ?? 0) +',
        ].join('\n'),
      },
    ],
  },
  {
    id: 9,
    name: 'Balatro receipt Rainbow Echo followUp drop',
    subsystem: 'Scoring/Receipt',
    file: 'src/adventure/fx/MultiplierIgnition.tsx',
    testFile: '__tests__/pbt/scoring.pbt.test.ts',
    patches: [
      {
        find: [
          'export const FOLLOW_UP_DAMAGE_LINE_TYPES: ReadonlySet<RunEventType> = new Set([',
          "  'hit',",
          "  'rainbow',",
          "  'surge_hit',",
        ].join('\n'),
        replace: [
          'export const FOLLOW_UP_DAMAGE_LINE_TYPES: ReadonlySet<RunEventType> = new Set([',
          "  'hit',",
          "  'surge_hit',",
        ].join('\n'),
      },
    ],
  },
  {
    id: 10,
    name: 'DamageSourceExplainer missing scaling_passive',
    subsystem: 'UI/Explainers',
    file: 'src/adventure/components/DamageSourceExplainer.tsx',
    testFile: '__tests__/pbt/uiExplanations.pbt.test.tsx',
    patches: [
      {
        find: "  if (prefix === 'scaling_passive') {",
        replace: "  if (prefix === '__disabled_scaling_passive__') {",
      },
    ],
  },
  {
    id: 11,
    name: 'Copy-vs-Code lie on evolution tagline',
    subsystem: 'Copy/Truth',
    file: 'src/adventure/data/weaponEvolutions.ts',
    testFile: '__tests__/pbt/copyTruth.pbt.test.tsx',
    patches: [
      {
        find: "    tagline: 'Spends 5 seconds to make your next match deal 3× damage and permanently boost all future matches by ×1.4, then ends.',",
        replace:
          "    tagline: 'Spends 5 seconds to make your next match deal 3× damage and permanently boost all future matches by ×1.9, then ends.',",
      },
    ],
  },
  {
    id: 12,
    name: 'Enemy pointsMultiplier squaring regression',
    subsystem: 'Enemies/Scoring',
    file: 'src/adventure/engine/run.ts',
    testFile: '__tests__/pbt/enemiesAndModes.pbt.test.ts',
    patches: [
      {
        find: [
          '  const enemyMult =',
          '    resEnemyMult !== 1 && statEnemyMult !== 1 && Math.abs(resEnemyMult - statEnemyMult) < 1e-6',
          '      ? resEnemyMult',
          '      : resEnemyMult * statEnemyMult;',
        ].join('\n'),
        replace: '  const enemyMult = resEnemyMult * statEnemyMult;',
      },
    ],
  },
  {
    id: 13,
    name: 'Spire save hydration malformed shop crash',
    subsystem: 'Spire/Persistence',
    file: 'src/spire/save.ts',
    testFile: '__tests__/pbt/enemiesAndModes.pbt.test.ts',
    patches: [
      {
        find: '    !Array.isArray(parsed.map.nodes) ||',
        replace: '    false ||',
      },
      {
        find: '    isRecord(parsed.shop) && Array.isArray(parsed.shop.upgrades)',
        replace: '    parsed.shop',
      },
    ],
  },
  {
    id: 14,
    name: 'Co-Op COOP_SYNC_BOSS NaN guard removal',
    subsystem: 'Co-Op/Engine',
    file: 'src/adventure/engine/run.ts',
    testFile: '__tests__/pbt/enemiesAndModes.pbt.test.ts',
    patches: [
      {
        find: '      const nextHp = Number.isFinite(action.foeHp)',
        replace: '      const nextHp = true',
      },
    ],
  },
  {
    id: 15,
    name: 'Co-Op parseClientMessage circular JSON crash',
    subsystem: 'Co-Op/Protocol',
    file: 'src/coop/protocol.ts',
    testFile: '__tests__/pbt/enemiesAndModes.pbt.test.ts',
    patches: [
      {
        find: [
          'function tryJsonStringify(v: unknown): string | null {',
          '  try {',
          '    const serialized = JSON.stringify(v);',
          "    return typeof serialized === 'string' ? serialized : null;",
          '  } catch {',
          '    return null;',
          '  }',
          '}',
        ].join('\n'),
        replace: [
          'function tryJsonStringify(v: unknown): string | null {',
          '  const serialized = JSON.stringify(v);',
          "  return typeof serialized === 'string' ? serialized : null;",
          '}',
        ].join('\n'),
      },
    ],
  },
  // ── PBT 3.0 PostHog Real-World Regression Mutants (#16–#23) ───────────────
  {
    id: 16,
    name: 'Non-MATCH biggestHit/maxSingleHit drop',
    subsystem: 'Combat/Accounting',
    file: 'src/adventure/engine/run.ts',
    testFile: '__tests__/pbt/realWorldInvariants.pbt.test.ts',
    patches: [
      {
        find: [
          '  syncBiggestHit(d, d.totalDamage - actionStartDamage);',
          '  resolve(d);',
          '  recordLog(d, state, loggedAction);',
          '  const lastLogDamage = d.log.length > 0 ? d.log[d.log.length - 1].damage : 0;',
          '  const prevBiggest = d.biggestHit;',
          '  syncBiggestHit(d, Math.max(d.totalDamage - actionStartDamage, lastLogDamage));',
        ].join('\n'),
        replace: [
          '  // [MUTANT-16] removed action-agnostic biggestHit sync',
          '  resolve(d);',
          '  recordLog(d, state, loggedAction);',
          '  const prevBiggest = d.biggestHit;',
        ].join('\n'),
      },
    ],
  },
  {
    id: 17,
    name: 'Dead Hint button wipe-reset regression',
    subsystem: 'Combat/HintContract',
    file: 'src/adventure/engine/run.ts',
    testFile: '__tests__/pbt/realWorldInvariants.pbt.test.ts',
    patches: [
      {
        find: [
          "      if (action.type !== 'USE_HINT') {",
          '        d.hintUsedThisSet = false;',
          '      }',
        ].join('\n'),
        replace: '      // [MUTANT-17] dropped hintUsedThisSet reset on hinted-card board wipe',
      },
    ],
  },
  {
    id: 18,
    name: 'Spire replay missing summitScaling parity',
    subsystem: 'Spire/Replay',
    file: 'src/analytics/posthogBreakdown.ts',
    testFile: '__tests__/pbt/realWorldInvariants.pbt.test.ts',
    patches: [
      {
        find: '      ...(params.summitScaling ? { summitScaling: params.summitScaling } : {}),',
        replace: '      // [MUTANT-18] dropped summitScaling from replaySpireFight',
      },
    ],
  },
  {
    id: 19,
    name: 'computeJourneyStage ignores Spire fights',
    subsystem: 'Analytics/Journey',
    file: 'src/analytics/posthog.ts',
    testFile: '__tests__/pbt/realWorldInvariants.pbt.test.ts',
    patches: [
      {
        find: [
          '  if (',
          '    p.levelsClearedCount >= 12 ||',
          '    p.highestWorldUnlocked >= 4 ||',
          '    p.spireFights >= 15 ||',
          '    spireFloor >= 15 ||',
          '    spireAct >= 3',
          '  ) {',
          "    return 'veteran';",
          '  }',
          '  if (',
          '    p.highestLevelOrder >= 15 ||',
          '    p.highestWorldUnlocked >= 3 ||',
          '    p.spireFights >= 8 ||',
          '    spireFloor >= 8 ||',
          '    spireAct >= 2',
          '  ) {',
          "    return 'late_adventure';",
          '  }',
          '  if (',
          '    p.highestLevelOrder >= 7 ||',
          '    p.highestWorldUnlocked >= 2 ||',
          '    p.spireFights >= 4 ||',
          '    spireFloor >= 4',
          '  ) {',
          "    return 'mid_adventure';",
          '  }',
          '  if (',
          '    (p.adventureFights > 0 && p.levelsClearedCount >= 1) ||',
          '    p.spireFights >= 2 ||',
          '    (p.spireFights >= 1 && p.totalWins >= 1) ||',
          '    spireFloor >= 2',
          '  ) {',
          "    return 'early_adventure';",
          '  }',
        ].join('\n'),
        replace: [
          "  if (p.levelsClearedCount >= 12 || p.highestWorldUnlocked >= 4) return 'veteran';",
          "  if (p.highestLevelOrder >= 15 || p.highestWorldUnlocked >= 3) return 'late_adventure';",
          "  if (p.highestLevelOrder >= 7 || p.highestWorldUnlocked >= 2) return 'mid_adventure';",
          "  if (p.adventureFights > 0 && p.levelsClearedCount >= 1) return 'early_adventure';",
        ].join('\n'),
      },
    ],
  },
  {
    id: 20,
    name: 'Encore idle 1-shot expiry double-dip',
    subsystem: 'Evolutions/Encore',
    file: 'src/adventure/engine/evolutions.ts',
    testFile: '__tests__/pbt/realWorldInvariants.pbt.test.ts',
    patches: [
      {
        find: '    const isIdleOneShotExpiry = Boolean(ex.def?.oneShot);',
        replace: '    const isIdleOneShotExpiry = false; // [MUTANT-20]',
      },
    ],
  },
  {
    id: 21,
    name: 'Encore! blast provenance sourceRef strip',
    subsystem: 'Evolutions/Provenance',
    file: 'src/adventure/engine/evolutions.ts',
    testFile: '__tests__/pbt/realWorldInvariants.pbt.test.ts',
    patches: [
      {
        find: "  d._chain = ['weapon:encore-mask'];",
        replace: '  // [MUTANT-21] dropped weapon:encore-mask provenance chain',
      },
    ],
  },
  {
    id: 22,
    name: 'Sticky causedByEvoId weapon bucket poison',
    subsystem: 'Scaling/Provenance',
    file: 'src/adventure/engine/fight.ts',
    testFile: '__tests__/pbt/realWorldInvariants.pbt.test.ts',
    patches: [
      {
        find: [
          "  const causedByEvoId = sourceRef.startsWith('evo:')",
          '    ? sourceRef.slice(4)',
          "    : sourceRef.startsWith('weapon:') ||",
          "        sourceRef.startsWith('scaling_passive:') ||",
          "        sourceRef.startsWith('passive:') ||",
          "        sourceRef.startsWith('node:') ||",
          "        sourceRef.startsWith('summit:')",
          '      ? undefined',
          '      : (prev?.causedByEvoId ?? currentEvoInChain(d));',
        ].join('\n'),
        replace: '  const causedByEvoId = prev?.causedByEvoId ?? currentEvoInChain(d);',
      },
    ],
  },
  {
    id: 23,
    name: 'replay.ts RN/MMKV pure-Node import leak',
    subsystem: 'Runtime/Boundary',
    file: 'src/adventure/engine/replay.ts',
    testFile: '__tests__/pbt/realWorldInvariants.pbt.test.ts',
    patches: [
      {
        find: "import { normalizeLoadout } from '@/rig/loadout';",
        replace: "import { normalizeLoadout } from '@/rig/wardrobeStore';",
      },
    ],
  },
  {
    id: 24,
    name: '5-trait background undefined vs white split',
    subsystem: 'Combat/SetAlgebra',
    file: 'src/utils/gameUtils.ts',
    testFile: '__tests__/pbt/combatSoundness.pbt.test.ts',
    patches: [
      {
        find: "    checkAttribute('background', card => card.background ?? 'white');",
        replace: "    checkAttribute('background', card => card.background); // [MUTANT-24]",
      },
    ],
  },
  {
    id: 25,
    name: 'Entropy nextAccum === 100 rounding leak',
    subsystem: 'Combat/Entropy',
    file: 'src/adventure/engine/entropy.ts',
    testFile: '__tests__/pbt/combatSoundness.pbt.test.ts',
    patches: [
      {
        find: [
          '  if (nextAccum >= 100) {',
          '    triggers += 1;',
          '    nextAccum = 0;',
          '  }',
        ].join('\n'),
        replace: '  // [MUTANT-25] removed >= 100 post-tidy rollover',
      },
    ],
  },
  {
    id: 26,
    name: 'sculptRefillCards forceColor banishment bypass',
    subsystem: 'Combat/Dealer',
    file: 'src/adventure/engine/dealer.ts',
    testFile: '__tests__/pbt/combatSoundness.pbt.test.ts',
    patches: [
      {
        find: [
          '        const forcedColor = allowedColors.includes(bias.forceColor)',
          '          ? bias.forceColor',
          '          : pickFrom(allowedColors, ctx.rng);',
        ].join('\n'),
        replace: '        const forcedColor = bias.forceColor; // [MUTANT-26]',
      },
    ],
  },
  {
    id: 27,
    name: 'Hot Potato hurts player from d.replacing',
    subsystem: 'Combat/Replacing',
    file: 'src/adventure/engine/gear.ts',
    testFile: '__tests__/pbt/combatSoundness.pbt.test.ts',
    patches: [
      {
        find: '  if (on(m.potatoDamage) && d.board.some((c, i) => touchable(d, i) && c.hot)) hurt(d, TRICK_RULES.potatoHearts);',
        replace: '  if (on(m.potatoDamage) && d.board.some(c => c.hot)) hurt(d, TRICK_RULES.potatoHearts); // [MUTANT-27]',
      },
    ],
  },
  {
    id: 28,
    name: 'Summit standalone shop buy<sell arbitrage',
    subsystem: 'Summit/Economy',
    file: 'src/spire/engine/runState.ts',
    testFile: '__tests__/pbt/summitAndCoopSoundness.pbt.test.ts',
    patches: [
      {
        find: [
          '  const sellFloor = spireWeaponSellValue(weaponId, lv) + 5;',
          '  const base = Math.max(40, sellFloor, Math.round(((w?.price ?? 25) * 2.1 + (lv - 1) * 22) * priceScale));',
          '  return onSale ? Math.max(25, sellFloor, Math.round(base * 0.55)) : base;',
        ].join('\n'),
        replace: [
          '  const base = Math.max(40, Math.round(((w?.price ?? 25) * 2.1 + (lv - 1) * 22) * priceScale));',
          '  return onSale ? Math.max(25, Math.round(base * 0.55)) : base; // [MUTANT-28]',
        ].join('\n'),
      },
    ],
  },
  {
    id: 29,
    name: 'Co-Op full-belt weapon gift 50c cash printer',
    subsystem: 'CoOp/Gifting',
    file: 'src/spire/engine/coopHelpers.ts',
    testFile: '__tests__/pbt/summitAndCoopSoundness.pbt.test.ts',
    patches: [
      {
        find: 'export const COOP_WEAPON_GIFT_FALLBACK_COINS = 20;',
        replace: 'export const COOP_WEAPON_GIFT_FALLBACK_COINS = 50; // [MUTANT-29]',
      },
      {
        find: '  const cost = Math.max(offer.price, minSafePrice);',
        replace: '  const cost = offer.price; // [MUTANT-29]',
      },
    ],
  },
  {
    id: 30,
    name: 'Impossible hintsLeft challenge vs 0 hints / Reaper',
    subsystem: 'Summit/Challenges',
    file: 'src/spire/engine/challenges.ts',
    testFile: '__tests__/pbt/summitAndCoopSoundness.pbt.test.ts',
    patches: [
      {
        find: [
          '  const canUseHintsLeft =',
          '    effectiveStartingHints >= 1 && !encounterDisablesManualHints(encounter);',
        ].join('\n'),
        replace: '  const canUseHintsLeft = true; // [MUTANT-30]',
      },
    ],
  },
  {
    id: 31,
    name: 'Summit recap dead ?? zeroing ally damage',
    subsystem: 'Summit/Recap',
    file: 'src/spire/engine/summitRecap.ts',
    testFile: '__tests__/pbt/summitAndCoopSoundness.pbt.test.ts',
    patches: [
      {
        find: '            (isLocal ? finiteOrUndef(run.stats.totalDamage) : undefined) ??',
        replace: '            (isLocal ? finiteOrUndef(run.stats.totalDamage) : 0) ?? // [MUTANT-31]',
      },
    ],
  },
  {
    id: 32,
    name: 'normalizeSkillNodes ACTIVE_TREE_CAP bypass',
    subsystem: 'Adventure/Progress',
    file: 'src/adventure/progress.ts',
    testFile: '__tests__/pbt/economyPrismSocial.pbt.test.ts',
    patches: [
      {
        find: '  const starBudget = Math.min(totalStarsEarned(save), ACTIVE_TREE_CAP);',
        replace: '  const starBudget = totalStarsEarned(save); // [MUTANT-32]',
      },
    ],
  },
  {
    id: 33,
    name: 'Prism Endless Ante 68+ NaN target overflow',
    subsystem: 'Prism/Blinds',
    file: 'src/prism/data/blinds.ts',
    testFile: '__tests__/pbt/economyPrismSocial.pbt.test.ts',
    patches: [
      {
        find: [
          '  if (!Number.isFinite(raw) || raw >= MAX_SMALL_BLIND_TARGET) {',
          '    return MAX_SMALL_BLIND_TARGET;',
          '  }',
        ].join('\n'),
        replace: '  // [MUTANT-33] removed Endless finite/safe-int target cap',
      },
      {
        find: '  return Number.isFinite(rounded) ? Math.min(MAX_SMALL_BLIND_TARGET, rounded) : MAX_SMALL_BLIND_TARGET;',
        replace: '  return rounded; // [MUTANT-33]',
      },
    ],
  },
  {
    id: 34,
    name: 'Username invisible regex missing /g flag',
    subsystem: 'Social/Moderation',
    file: 'src/social/username.ts',
    testFile: '__tests__/pbt/economyPrismSocial.pbt.test.ts',
    patches: [
      {
        find: [
          'const DISALLOWED_INVISIBLE_GLOBAL_RE =',
          '  /[\\u0000-\\u001F\\u007F-\\u009F\\u200B-\\u200F\\u202A-\\u202E\\u2060-\\u206F\\uFEFF]/g;',
        ].join('\n'),
        replace: 'const DISALLOWED_INVISIBLE_GLOBAL_RE = DISALLOWED_INVISIBLE_RE; // [MUTANT-34]',
      },
    ],
  },
  {
    id: 35,
    name: 'Highlight reel wave-1 KO clincher out-of-order',
    subsystem: 'Social/HighlightReel',
    file: 'src/social/highlightReel.ts',
    testFile: '__tests__/pbt/economyPrismSocial.pbt.test.ts',
    patches: [
      {
        find: '  const clincher = candidates[candidates.length - 1];',
        replace: [
          '  let clincher = candidates[candidates.length - 1]; // [MUTANT-35]',
          '  for (let i = candidates.length - 1; i >= 0; i--) {',
          '    if (candidates[i].entry.foeHp <= 0) { clincher = candidates[i]; break; }',
          '  }',
        ].join('\n'),
      },
    ],
  },
];

// ─── Safe Atomic Apply-and-Restore Guard ────────────────────────────────────

interface ActiveBackup {
  readonly relPath: string;
  readonly absPath: string;
  readonly original: string;
}

let activeBackup: ActiveBackup | null = null;
let activeChild: ChildProcess | null = null;
let cleanupInProgress = false;

const restoreActiveBackupSync = (reason?: string): void => {
  if (!activeBackup) return;
  const backup = activeBackup;
  activeBackup = null;
  try {
    fs.writeFileSync(backup.absPath, backup.original, 'utf8');
    const verified = fs.readFileSync(backup.absPath, 'utf8');
    if (verified !== backup.original) {
      console.error(`[pbt-mutation-check] CRITICAL: post-restore mismatch on ${backup.relPath}`);
    } else if (reason) {
      console.error(`[pbt-mutation-check] Cleanup (${reason}): restored ${backup.relPath} cleanly.`);
    }
  } catch (err) {
    console.error(`[pbt-mutation-check] CRITICAL: failed to restore ${backup.relPath}:`, err);
  }
};

const installSignalTraps = (): void => {
  const handleTermination = (signal: NodeJS.Signals, exitCode: number) => {
    if (cleanupInProgress) return;
    cleanupInProgress = true;
    if (activeChild && !activeChild.killed) {
      try {
        activeChild.kill('SIGTERM');
      } catch {
        // child already exited
      }
    }
    restoreActiveBackupSync(signal);
    process.exit(exitCode);
  };

  process.on('SIGINT', () => handleTermination('SIGINT', 130));
  process.on('SIGTERM', () => handleTermination('SIGTERM', 143));
  process.on('SIGHUP', () => handleTermination('SIGHUP', 129));
  process.on('uncaughtException', err => {
    console.error('[pbt-mutation-check] Uncaught exception:', err);
    restoreActiveBackupSync('uncaughtException');
    process.exit(1);
  });
  process.on('unhandledRejection', err => {
    console.error('[pbt-mutation-check] Unhandled rejection:', err);
    restoreActiveBackupSync('unhandledRejection');
    process.exit(1);
  });
  process.on('exit', () => {
    // Final safety net in case anything exits abruptly while a backup is active
    restoreActiveBackupSync('exit');
  });
};

// ─── Patch Matching & Verification ──────────────────────────────────────────

const countOccurrences = (haystack: string, needle: string): number => {
  if (!needle) return 0;
  let count = 0;
  let pos = 0;
  while (true) {
    const idx = haystack.indexOf(needle, pos);
    if (idx === -1) break;
    count += 1;
    pos = idx + needle.length;
  }
  return count;
};

interface ApplyPreview {
  readonly ok: boolean;
  readonly mutated?: string;
  readonly lineNumbers?: readonly number[];
  readonly error?: string;
}

const previewMutation = (original: string, mutant: MutantSpec): ApplyPreview => {
  const useCrlf = original.includes('\r\n');
  let working = original;
  const lineNumbers: number[] = [];

  for (let i = 0; i < mutant.patches.length; i++) {
    const patch = mutant.patches[i];
    const findStr = useCrlf ? patch.find.replace(/\n/g, '\r\n') : patch.find;
    const replaceStr = useCrlf ? patch.replace.replace(/\n/g, '\r\n') : patch.replace;
    const count = countOccurrences(working, findStr);
    if (count === 0) {
      return {
        ok: false,
        error: `Patch #${i + 1} not found in ${mutant.file}: ${JSON.stringify(patch.find.slice(0, 90))}`,
      };
    }
    if (count > 1) {
      return {
        ok: false,
        error: `Patch #${i + 1} matched ${count} times (must be unique) in ${mutant.file}`,
      };
    }
    const idx = working.indexOf(findStr);
    const lineNo = working.slice(0, idx).split('\n').length;
    lineNumbers.push(lineNo);
    working = `${working.slice(0, idx)}${replaceStr}${working.slice(idx + findStr.length)}`;
  }

  if (working === original) {
    return { ok: false, error: `Mutation produced zero diff in ${mutant.file}` };
  }
  return { ok: true, mutated: working, lineNumbers };
};

// ─── Jest Runner & Failure Attribution ──────────────────────────────────────

interface JestExecResult {
  readonly exitCode: number;
  readonly output: string;
  readonly elapsedMs: number;
}

const runJest = (args: readonly string[], extraEnv?: Readonly<Record<string, string>>): Promise<JestExecResult> =>
  new Promise((resolve, reject) => {
    const started = Date.now();
    const useDirectBin = fs.existsSync(JEST_BIN);
    const cmd = useDirectBin ? JEST_BIN : 'npx';
    const fullArgs = useDirectBin ? [...args] : ['jest', ...args];

    const child = spawn(cmd, fullArgs, {
      cwd: REPO_ROOT,
      env: {
        ...process.env,
        NO_COLOR: '1',
        FORCE_COLOR: '0',
        ...extraEnv,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    activeChild = child;
    const chunks: string[] = [];

    child.stdout?.on('data', (buf: Buffer) => chunks.push(buf.toString('utf8')));
    child.stderr?.on('data', (buf: Buffer) => chunks.push(buf.toString('utf8')));

    child.on('error', err => {
      if (activeChild === child) activeChild = null;
      reject(err);
    });

    child.on('close', code => {
      if (activeChild === child) activeChild = null;
      resolve({
        exitCode: code ?? 1,
        output: chunks.join('').replace(ANSI_RE, ''),
        elapsedMs: Date.now() - started,
      });
    });
  });

const extractKillingTestName = (output: string, testFile: string): string => {
  const base = path.basename(testFile);
  // Prefer Jest's `● Suite › test name` header line
  const bulletMatch = output.match(/^\s*●\s+(.+)$/m);
  if (bulletMatch?.[1]) {
    const cleaned = bulletMatch[1].trim();
    const parts = cleaned.split(' › ');
    const leaf = parts[parts.length - 1] ?? cleaned;
    return `${base} :: ${leaf}`;
  }
  // Fallback to Jest's `✕ test name (12 ms)` line
  const crossMatch = output.match(/^\s*[✕×]\s+(.+?)(?:\s+\(\d+\s*m?s\))?$/m);
  if (crossMatch?.[1]) {
    return `${base} :: ${crossMatch[1].trim()}`;
  }
  return base;
};

const extractFailureSnippet = (output: string): string => {
  const lines = output.split('\n');
  const startIdx = lines.findIndex(l => /^\s*●\s+/.test(l) || /SyntaxError:/.test(l));
  if (startIdx === -1) return lines.slice(-12).join('\n').trim();
  return lines.slice(startIdx, startIdx + 12).join('\n').trim();
};

const isSyntaxOrTransformFailure = (output: string): boolean =>
  /SyntaxError:/.test(output) || /Test suite failed to run/.test(output);

const runSingleMutant = async (
  mutant: MutantSpec,
  opts: { dryRun: boolean; numRuns?: number; seed?: number }
): Promise<MutantResult> => {
  const absPath = path.join(REPO_ROOT, mutant.file);
  const absTestPath = path.join(REPO_ROOT, mutant.testFile);

  if (!fs.existsSync(absPath)) {
    return {
      mutant,
      status: 'APPLY_ERR',
      killedBy: '—',
      elapsedMs: 0,
      detail: `Target file not found: ${mutant.file}`,
    };
  }
  if (!fs.existsSync(absTestPath)) {
    return {
      mutant,
      status: 'APPLY_ERR',
      killedBy: '—',
      elapsedMs: 0,
      detail: `Paired PBT test file not found: ${mutant.testFile}`,
    };
  }

  const original = fs.readFileSync(absPath, 'utf8');
  const preview = previewMutation(original, mutant);
  if (!preview.ok || preview.mutated === undefined) {
    return {
      mutant,
      status: 'APPLY_ERR',
      killedBy: '—',
      elapsedMs: 0,
      detail: preview.error ?? 'Unknown patch application error',
    };
  }

  if (opts.dryRun) {
    const linesStr = (preview.lineNumbers ?? []).map(n => `L${n}`).join(',');
    return {
      mutant,
      status: 'VALID',
      killedBy: `${path.basename(mutant.testFile)} (${linesStr})`,
      elapsedMs: 0,
    };
  }

  if (activeBackup !== null) {
    throw new Error('Refusing to apply a second mutant while another backup is still active.');
  }

  const extraEnv: Record<string, string> = {};
  if (opts.numRuns !== undefined) extraEnv.PBT_NUM_RUNS = String(opts.numRuns);
  if (opts.seed !== undefined) extraEnv.PBT_SEED = String(opts.seed);

  activeBackup = { relPath: mutant.file, absPath, original };
  try {
    fs.writeFileSync(absPath, preview.mutated, 'utf8');
    const execRes = await runJest(
      ['--watchAll=false', '--bail', '--no-coverage', '--runInBand', mutant.testFile],
      extraEnv
    );

    if (execRes.exitCode === 0) {
      return {
        mutant,
        status: 'SURVIVED',
        killedBy: `— (${path.basename(mutant.testFile)} passed!)`,
        elapsedMs: execRes.elapsedMs,
        detail: `Mutant survived ${mutant.testFile}`,
      };
    }

    if (isSyntaxOrTransformFailure(execRes.output)) {
      return {
        mutant,
        status: 'SYNTAX_ERR',
        killedBy: `SYNTAX/TRANSFORM ERROR`,
        elapsedMs: execRes.elapsedMs,
        detail: extractFailureSnippet(execRes.output),
      };
    }

    return {
      mutant,
      status: 'KILLED',
      killedBy: extractKillingTestName(execRes.output, mutant.testFile),
      elapsedMs: execRes.elapsedMs,
      detail: extractFailureSnippet(execRes.output),
    };
  } finally {
    restoreActiveBackupSync();
  }
};

// ─── Deep-Fuzz Mode (Unmodified Source Soak) ────────────────────────────────

const parseJestCounts = (output: string): { suites: string; tests: string } => {
  const suitesMatch = output.match(/Test Suites:\s+([^\n]+)/);
  const testsMatch = output.match(/Tests:\s+([^\n]+)/);
  return {
    suites: suitesMatch?.[1]?.trim() ?? 'unknown',
    tests: testsMatch?.[1]?.trim() ?? 'unknown',
  };
};

const runDeepFuzz = async (runs: number, seeds: readonly number[]): Promise<number> => {
  console.log(`\nPBT Deep-Fuzz Soak — PBT_NUM_RUNS=${runs}, seeds=[${seeds.join(', ')}]`);
  console.log('Target: __tests__/pbt (unmodified working tree, --testTimeout=60000)\n');

  let allPassed = true;
  const startedAll = Date.now();

  for (const seed of seeds) {
    const res = await runJest(
      ['--watchAll=false', '--no-coverage', '--testTimeout=60000', '__tests__/pbt'],
      {
        PBT_NUM_RUNS: String(runs),
        PBT_SEED: String(seed),
      }
    );
    const secs = (res.elapsedMs / 1000).toFixed(2);
    const counts = parseJestCounts(res.output);
    if (res.exitCode === 0) {
      console.log(`  PASS  seed=${seed}  runs=${runs}  (${secs}s)  | Suites: ${counts.suites} | Tests: ${counts.tests}`);
    } else {
      allPassed = false;
      console.error(`  FAIL  seed=${seed}  runs=${runs}  (${secs}s)  | Suites: ${counts.suites} | Tests: ${counts.tests}`);
      console.error(extractFailureSnippet(res.output));
    }
  }

  const totalSecs = ((Date.now() - startedAll) / 1000).toFixed(2);
  console.log(`\nDeep-Fuzz Result: ${allPassed ? 'PASS' : 'FAIL'} (${seeds.length} seeds × PBT_NUM_RUNS=${runs} in ${totalSecs}s)`);
  return allPassed ? 0 : 1;
};

// ─── Formatting & CLI Entrypoint ────────────────────────────────────────────

const truncate = (s: string, maxLen: number): string =>
  s.length <= maxLen ? s : `${s.slice(0, Math.max(1, maxLen - 1))}…`;

const pad = (s: string, width: number): string =>
  s.length >= width ? s : `${s}${' '.repeat(width - s.length)}`;

const formatSeconds = (ms: number): string => (ms <= 0 ? '—' : `${(ms / 1000).toFixed(2)}s`);

const printResultsTable = (results: readonly MutantResult[], dryRun: boolean, totalMs: number): void => {
  const colId = 8;
  const colTarget = 42;
  const colStatus = 10;
  const colKilledBy = 52;
  const colTime = 7;

  const header = [
    pad('Mutant #', colId),
    pad('Target', colTarget),
    pad('Status', colStatus),
    pad(dryRun ? 'Paired PBT (Line)' : 'Killed By', colKilledBy),
    pad('Time', colTime),
  ].join(' | ');
  const sep = [
    '-'.repeat(colId),
    '-'.repeat(colTarget),
    '-'.repeat(colStatus),
    '-'.repeat(colKilledBy),
    '-'.repeat(colTime),
  ].join('-+-');

  console.log('');
  console.log(header);
  console.log(sep);

  for (const r of results) {
    const numLabel = `#${String(r.mutant.id).padStart(2, '0')}`;
    const targetLabel = `${path.basename(r.mutant.file)}: ${r.mutant.name}`;
    const row = [
      pad(numLabel, colId),
      pad(truncate(targetLabel, colTarget), colTarget),
      pad(r.status, colStatus),
      pad(truncate(r.killedBy, colKilledBy), colKilledBy),
      pad(formatSeconds(r.elapsedMs), colTime),
    ].join(' | ');
    console.log(row);
  }

  console.log(sep);

  const total = results.length;
  if (dryRun) {
    const valid = results.filter(r => r.status === 'VALID').length;
    const pct = total > 0 ? Math.round((valid / total) * 100) : 0;
    console.log(`Dry-Run Match Score: ${valid}/${total} = ${pct}% (zero files modified)`);
  } else {
    const killed = results.filter(r => r.status === 'KILLED').length;
    const pct = total > 0 ? Math.round((killed / total) * 100) : 0;
    console.log(`Kill Score: ${killed}/${total} = ${pct}% (total ${(totalMs / 1000).toFixed(2)}s)`);
  }
  console.log('');
};

interface CliOptions {
  readonly dryRun: boolean;
  readonly verbose: boolean;
  readonly deepFuzz: boolean;
  readonly help: boolean;
  readonly onlyIds: readonly number[] | null;
  readonly numRuns?: number;
  readonly seed?: number;
  readonly seeds: readonly number[];
}

const parseArgs = (argv: readonly string[]): CliOptions => {
  let dryRun = false;
  let verbose = false;
  let deepFuzz = false;
  let help = false;
  let onlyIds: number[] | null = null;
  let numRuns: number | undefined;
  let seed: number | undefined;
  let seeds: number[] = [20260417, 1337, 99999];

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--dry-run') {
      dryRun = true;
    } else if (arg === '--verbose' || arg === '-v') {
      verbose = true;
    } else if (arg === '--deep-fuzz') {
      deepFuzz = true;
    } else if (arg === '--help' || arg === '-h') {
      help = true;
    } else if (arg === '--only' && argv[i + 1]) {
      onlyIds = argv[++i]
        .split(',')
        .map(s => Number(s.trim()))
        .filter(n => Number.isInteger(n) && n > 0);
    } else if ((arg === '--runs' || arg === '--num-runs') && argv[i + 1]) {
      const n = Number(argv[++i]);
      if (Number.isInteger(n) && n > 0) numRuns = n;
    } else if (arg === '--seed' && argv[i + 1]) {
      const s = Number(argv[++i]);
      if (Number.isInteger(s)) seed = s;
    } else if (arg === '--seeds' && argv[i + 1]) {
      const parsed = argv[++i]
        .split(',')
        .map(s => Number(s.trim()))
        .filter(n => Number.isInteger(n));
      if (parsed.length > 0) seeds = parsed;
    } else {
      throw new Error(`Unknown CLI flag: ${arg} (use --help for usage)`);
    }
  }

  return { dryRun, verbose, deepFuzz, help, onlyIds, numRuns, seed, seeds };
};

const printUsage = (): void => {
  console.log(`
Usage: npx tsx scripts/pbt-mutation-check.ts [options]

Options:
  --dry-run              Verify all 35 mutant search patterns match uniquely in src/ (read-only)
  --only <ids>           Run only the comma-separated mutant IDs (e.g. --only 1,4,11)
  --verbose, -v          Show failure excerpts for each mutant
  --runs, --num-runs <N> Override PBT_NUM_RUNS passed to Jest
  --seed <S>             Override PBT_SEED passed to Jest
  --deep-fuzz            Run unmodified __tests__/pbt soak across high runs & multiple seeds
  --seeds <s1,s2,...>    Comma-separated seeds for --deep-fuzz (default: 20260417,1337,99999)
  --help, -h             Show this help
`.trim());
};

const main = async (): Promise<void> => {
  installSignalTraps();
  const opts = parseArgs(process.argv.slice(2));

  if (opts.help) {
    printUsage();
    process.exit(0);
  }

  if (opts.deepFuzz) {
    const code = await runDeepFuzz(opts.numRuns ?? 60, opts.seeds);
    process.exit(code);
  }

  const selected = opts.onlyIds
    ? MUTANTS.filter(m => opts.onlyIds!.includes(m.id))
    : MUTANTS;

  if (selected.length === 0) {
    console.error('[pbt-mutation-check] No mutants matched --only filter.');
    process.exit(1);
  }

  console.log(
    opts.dryRun
      ? `PBT Mutation Dry-Run — verifying ${selected.length} mutant targets (read-only)...`
      : `PBT Mutation-Test Proof — running ${selected.length} surgical mutants sequentially...`
  );

  const startedAll = Date.now();
  const results: MutantResult[] = [];

  for (const mutant of selected) {
    const res = await runSingleMutant(mutant, {
      dryRun: opts.dryRun,
      numRuns: opts.numRuns,
      seed: opts.seed,
    });
    results.push(res);

    if (!opts.dryRun) {
      const icon = res.status === 'KILLED' ? '✓' : '✗';
      console.log(
        `  ${icon} #${String(mutant.id).padStart(2, '0')} [${res.status.padEnd(8)}] ${mutant.name} (${formatSeconds(res.elapsedMs)})`
      );
    }

    if (res.status === 'APPLY_ERR' || res.status === 'SYNTAX_ERR' || res.status === 'SURVIVED') {
      if (res.detail) {
        console.error(`      ${res.detail.split('\n').join('\n      ')}`);
      }
    } else if (opts.verbose && res.detail) {
      console.log(`      ${res.detail.split('\n').join('\n      ')}`);
    }
  }

  const totalMs = Date.now() - startedAll;
  printResultsTable(results, opts.dryRun, totalMs);

  const allPassed = opts.dryRun
    ? results.every(r => r.status === 'VALID')
    : results.every(r => r.status === 'KILLED');

  process.exit(allPassed ? 0 : 1);
};

if (require.main === module) {
  main().catch(err => {
    console.error('[pbt-mutation-check] Fatal error:', err);
    restoreActiveBackupSync('fatal');
    process.exit(1);
  });
}
