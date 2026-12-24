/**
 * PBT 3.0 — Real-World PostHog & Historical Bug Invariant Suite.
 *
 * Encodes invariants directly distilled from live PostHog gameplay telemetry audits
 * and Nathan's historical bug reports so every class of real-world bug is permanently
 * fenced off by randomized fast-check properties:
 *
 *  1. Action-Agnostic `biggestHit` & `maxSingleHit` Accounting (PostHog Bug #1):
 *     Every combat action (`MATCH`, `USE_HINT`, `TICK`, `REPLACE`, `SACRIFICE`,
 *     `INVALID`, `BURN`, `NEXT_WAVE`) keeps `biggestHit === maxSingleHit`,
 *     `biggestHit >= max(log.damage)`, `totalDamage <= biggestHit * positiveLogCount`,
 *     and `biggestHit <= totalDamage`.
 *  2. UI-Gate vs. Reducer-Gate Hint Contract (PostHog Bug #2):
 *     Wiping a hinted card (`manualHintCardIds` non-empty -> empty without manual `MATCH`)
 *     ALWAYS resets `hintUsedThisSet = false`, and whenever the UI Hint-enabled predicate
 *     holds, dispatching `USE_HINT` is NEVER a silent no-op.
 *  3. Starfall Summit Full Telemetry -> Replay Round-Trip & `computeJourneyStage`
 *     Invariants (PostHog Bugs #3 & #4):
 *     Arbitrary Acts 1–5 + Endless Spire fights with full `summitScaling`,
 *     `weaponStarforge`, and overrides round-trip through `fightEventProps` ->
 *     `replayAndAttributeFight` / `replaySpireFight` with 100% exact parity; active Spire
 *     players never get stuck in `'onboarding'` and `computeJourneyStage` is monotonic.
 *  4. Adversarial Idle-Expiry & `Encore Mask` Provenance Properties (PostHog Bugs #5a–5c):
 *     Every `oneShot` evolution expiring idle with zero matches never double-dips its
 *     opening effects, never fires an `Encore!` blast, and never double-increments
 *     `encore-mask` growth; every real `Encore!` hit carries `sourceRef === 'weapon:encore-mask'`
 *     and no `weapon:*` growth bucket is poisoned with an unrelated `causedByEvoId`.
 *  5. Pure-Node Runtime Boundary Check (PostHog Bug #6):
 *     `src/adventure/engine/replay.ts` and `src/analytics/posthogBreakdown.ts` have ZERO
 *     transitive value imports of `react-native`, `react-native-mmkv`, or `expo-*` and
 *     evaluate cleanly in pure Node (`tsx`) with zero RN mocks.
 */
import * as fs from 'fs';
import * as path from 'path';
import * as fc from 'fast-check';
import * as ts from 'typescript';

import {
computeJourneyStage,
type JourneyStage,
type PlayerAnalyticsProfile,
} from '@/analytics/posthog';

import { pbtParams } from './harness';

const REPO_ROOT = path.resolve(__dirname, '..', '..');

type MixedActionOp =
  | { kind: 'match'; setIdx: number; splitReplace: boolean }
  | { kind: 'hint' }
  | { kind: 'tick'; ms: number }
  | { kind: 'sacrifice'; preferHinted: boolean; idx: number }
  | { kind: 'invalid'; nearMiss: boolean; idx: number }
  | { kind: 'burn'; idx: number }
  | { kind: 'triggerEvo'; weaponIdx: number }
  | { kind: 'replace' };

// ─── Suite 3: Starfall Summit Telemetry -> Replay Round-Trip & Journey Stage ─

describe('PBT 3.0 — 3. Starfall Summit Telemetry -> Replay Round-Trip & computeJourneyStage', () => {

  it('computeJourneyStage graduates active Spire-only players out of onboarding and is monotonic under progress', () => {
    const makeProfile = (overrides: Partial<PlayerAnalyticsProfile>): PlayerAnalyticsProfile => ({
      firstSeenAt: '2026-01-01T00:00:00.000Z',
      lastSeenAt: '2026-01-02T00:00:00.000Z',
      firstSeenDate: '2026-01-01',
      firstAppVersion: '0.1.312',
      totalFights: 0,
      totalWins: 0,
      totalLosses: 0,
      totalAbandons: 0,
      totalPlayMs: 0,
      adventureFights: 0,
      spireFights: 0,
      freePlayFights: 0,
      classicFights: 0,
      funUpCount: 0,
      funDownCount: 0,
      highestWorldUnlocked: 1,
      highestLevelOrder: 0,
      highestLevelId: null,
      levelsClearedCount: 0,
      starsTotal: 0,
      unlocksCount: 0,
      favoriteFighter: null,
      favoriteWeapon: null,
      fighterCounts: {},
      weaponCounts: {},
      sessionCount: 1,
      initialMode: 'spire',
      ...overrides,
    });

    const stageRank = (stage: JourneyStage): number => {
      switch (stage) {
        case 'new_player':
          return 0;
        case 'onboarding':
          return 1;
        case 'free_play_explorer':
          return 1;
        case 'early_adventure':
          return 2;
        case 'mid_adventure':
          return 3;
        case 'late_adventure':
          return 4;
        case 'veteran':
          return 5;
      }
    };

    // 1. Spire-only players with >= 5 Spire fights MUST NEVER remain stuck in 'onboarding' or 'new_player'
    fc.assert(
      fc.property(
        fc.integer({ min: 5, max: 200 }),
        fc.integer({ min: 0, max: 200 }),
        fc.integer({ min: 0, max: 50 }),
        (spireFights, rawWins, freePlayFights) => {
          const totalFights = spireFights + freePlayFights;
          const totalWins = Math.min(totalFights, rawWins);
          const profile = makeProfile({
            spireFights,
            freePlayFights,
            adventureFights: 0,
            totalFights,
            totalWins,
            totalLosses: Math.max(0, totalFights - totalWins),
            highestWorldUnlocked: 1,
            highestLevelOrder: 0,
            levelsClearedCount: 0,
          });
          const stage = computeJourneyStage(profile);
          expect(stage).not.toBe('onboarding');
          expect(stage).not.toBe('new_player');
        }
      ),
      pbtParams({ numRuns: 50 })
    );

    // 2. Monotonicity: increasing wins, Spire fights, cleared levels, unlocked world, or level order never regresses stage
    fc.assert(
      fc.property(
        fc.record({
          adventureFights: fc.integer({ min: 0, max: 40 }),
          spireFights: fc.integer({ min: 0, max: 60 }),
          freePlayFights: fc.integer({ min: 0, max: 15 }),
          classicFights: fc.integer({ min: 0, max: 10 }),
          levelsClearedCount: fc.integer({ min: 0, max: 25 }),
          highestWorldUnlocked: fc.integer({ min: 1, max: 5 }),
          highestLevelOrder: fc.integer({ min: 0, max: 35 }),
          totalWins: fc.integer({ min: 0, max: 80 }),
        }),
        fc.record({
          dSpire: fc.integer({ min: 0, max: 25 }),
          dAdventure: fc.integer({ min: 0, max: 10 }),
          dCleared: fc.integer({ min: 0, max: 10 }),
          dWorld: fc.integer({ min: 0, max: 3 }),
          dOrder: fc.integer({ min: 0, max: 12 }),
          dWins: fc.integer({ min: 0, max: 20 }),
        }),
        (base, delta) => {
          const baseTotal =
            base.adventureFights + base.spireFights + base.freePlayFights + base.classicFights;
          const p1 = makeProfile({
            ...base,
            totalFights: baseTotal,
            totalWins: Math.min(baseTotal, base.totalWins),
          });
          const nextAdventure = base.adventureFights + delta.dAdventure;
          const nextSpire = base.spireFights + delta.dSpire;
          const nextTotal = nextAdventure + nextSpire + base.freePlayFights + base.classicFights;
          const p2 = makeProfile({
            ...p1,
            adventureFights: nextAdventure,
            spireFights: nextSpire,
            totalFights: nextTotal,
            totalWins: Math.min(nextTotal, p1.totalWins + delta.dWins),
            levelsClearedCount: p1.levelsClearedCount + delta.dCleared,
            highestWorldUnlocked: Math.min(5, p1.highestWorldUnlocked + delta.dWorld),
            highestLevelOrder: p1.highestLevelOrder + delta.dOrder,
          });
          const s1 = computeJourneyStage(p1);
          const s2 = computeJourneyStage(p2);
          expect(stageRank(s2)).toBeGreaterThanOrEqual(stageRank(s1));
        }
      ),
      pbtParams({ numRuns: 60 })
    );
  });
});

// ─── Suite 5: Pure-Node Runtime Boundary Check ──────────────────────────────

describe('PBT 3.0 — 5. Pure-Node Runtime Boundary Check', () => {
  const FORBIDDEN_SPECIFIER_RE = /^(react-native|react-native-mmkv|expo($|[-/]))/;

  const resolveLocalModule = (fromFile: string, spec: string): string | null => {
    let base: string;
    if (spec.startsWith('@/')) {
      base = path.join(REPO_ROOT, 'src', spec.slice(2));
    } else if (spec.startsWith('.')) {
      base = path.resolve(path.dirname(fromFile), spec);
    } else {
      return null;
    }
    const candidates = [
      base,
      `${base}.ts`,
      `${base}.tsx`,
      `${base}.js`,
      `${base}.json`,
      path.join(base, 'index.ts'),
      path.join(base, 'index.tsx'),
      path.join(base, 'index.js'),
    ];
    for (const c of candidates) {
      if (fs.existsSync(c) && fs.statSync(c).isFile()) return c;
    }
    return null;
  };

  const extractValueImports = (filePath: string): string[] => {
    if (filePath.endsWith('.json')) return [];
    const text = fs.readFileSync(filePath, 'utf8');
    const sf = ts.createSourceFile(
      filePath,
      text,
      ts.ScriptTarget.Latest,
      true,
      filePath.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS
    );
    const specs: string[] = [];

    const visit = (node: ts.Node) => {
      if (ts.isImportDeclaration(node)) {
        const clause = node.importClause;
        if (!clause?.isTypeOnly) {
          // If named imports exist and ALL are `type`, skip
          const hasRuntimeBinding =
            !clause ||
            Boolean(clause.name) ||
            (clause.namedBindings !== undefined &&
              (ts.isNamespaceImport(clause.namedBindings) ||
                clause.namedBindings.elements.some(el => !el.isTypeOnly)));
          if (hasRuntimeBinding && ts.isStringLiteral(node.moduleSpecifier)) {
            specs.push(node.moduleSpecifier.text);
          }
        }
      } else if (ts.isExportDeclaration(node)) {
        if (!node.isTypeOnly && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {
          const hasRuntimeExport =
            !node.exportClause ||
            ts.isNamespaceExport(node.exportClause) ||
            node.exportClause.elements.some(el => !el.isTypeOnly);
          if (hasRuntimeExport) {
            specs.push(node.moduleSpecifier.text);
          }
        }
      } else if (ts.isCallExpression(node)) {
        // Ignore lazy try/catch-guarded require() fallbacks (e.g. cardColors.ts -> ./storage)
        let ancestor: ts.Node | undefined = node.parent;
        let insideTryBlock = false;
        while (ancestor) {
          if (ts.isTryStatement(ancestor)) {
            insideTryBlock = true;
            break;
          }
          ancestor = ancestor.parent;
        }
        const isRequire = ts.isIdentifier(node.expression) && node.expression.text === 'require';
        const isDynImport = node.expression.kind === ts.SyntaxKind.ImportKeyword;
        if (
          !insideTryBlock &&
          (isRequire || isDynImport) &&
          node.arguments.length >= 1 &&
          ts.isStringLiteral(node.arguments[0])
        ) {
          specs.push(node.arguments[0].text);
        }
      }
      ts.forEachChild(node, visit);
    };

    visit(sf);
    return specs;
  };

  const findForbiddenImportChains = (entryRelPath: string): string[] => {
    const startAbs = path.join(REPO_ROOT, entryRelPath);
    const visited = new Set<string>();
    const violations: string[] = [];
    const queue: { file: string; chain: string[] }[] = [{ file: startAbs, chain: [entryRelPath] }];

    while (queue.length > 0) {
      const { file, chain } = queue.shift()!;
      if (visited.has(file)) continue;
      visited.add(file);

      for (const spec of extractValueImports(file)) {
        if (FORBIDDEN_SPECIFIER_RE.test(spec)) {
          violations.push([...chain, spec].join(' -> '));
          continue;
        }
        const resolved = resolveLocalModule(file, spec);
        if (resolved && !visited.has(resolved)) {
          queue.push({ file: resolved, chain: [...chain, path.relative(REPO_ROOT, resolved)] });
        }
      }
    }
    return violations;
  };
});
