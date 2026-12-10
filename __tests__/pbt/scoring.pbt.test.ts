/**
 * Ruthless Property-Based Testing (PBT) suite for NShapes scoring, receipts,
 * Balatro ignition math, live primed equation preview, damage story attribution,
 * fight log card tags, and replay text.
 *
 * Covers:
 *  1. Log Total Conservation & Monotonicity (`fightLog.ts`, `run.ts`)
 *  2. Pre-Mult Flat & Multiplier Algebra (`FightLogSetMath`, `loggedCardPoints`)
 *  3. Balatro Breakdown & Follow-Up Conservation (`buildBalatroBreakdown`, `ignitionFromLogEntry`, `lastSetIgnition`)
 *  4. `computePrimedEquation(run)` Live Preview Parity against actual scored Set math
 *  5. `buildDamageStory` / Spire Ledger / `fightLog` Tag Honesty / `fightReplayText`
 */
import * as fc from 'fast-check';
import type { Card, Color, Shading, Shape } from '@/types';
import type {
  AdventureWeapon,
  FightLogCard,
  FightLogEntry,
  FightLogMathItem,
  FightLogSetMath,
  RunState,
  SetIgnition,
} from '@/adventure/types';
import { BASE_RULES, SURGE_RULES } from '@/adventure/data/rules';
import { isCardMarked, type BountyState } from '@/adventure/engine/cardPredicates';
import { logCard } from '@/adventure/engine/fightLog';
import {
  buildDamageStory,
  buildDamageStoryFromReplay,
  buildSpireRunDamageStory,
  mergeSpireDamageLedger,
  type SpireFloorDamageSnapshot,
  type SpireSourceDamageEntry,
} from '@/adventure/engine/damageStory';
import { fightReplayOf } from '@/adventure/history';
import {
  buildBalatroBreakdown,
  buildIgnitionPlan,
  computePrimedEquation,
  heatTierFor,
  ignitionFromLogEntry,
} from '@/adventure/fx/MultiplierIgnition';
import {
  describeLines,
  entrySummary,
  entryTitle,
  explainLogCard,
  fightSummary,
  gearStats,
  gearStatText,
  loggedCardBonus,
  loggedCardPoints,
  setMathRows,
} from '@/adventure/components/fightReplayText';
import {
  ALL_FEATURES,
  SANDBOX_LEVEL_ID,
  SKILL_TREES,
  arbEvoMapForWeapons,
  arbFighterName,
  arbHeavyHitterTier,
  arbLabTier,
  arbLevelId,
  arbPbtStep,
  arbScalingPassiveForFighter,
  arbSeed,
  arbSkillNodesForFighter,
  arbWeaponLevel,
  arbWeaponLoadout,
  findValidSets,
  pbtParams,
  playFightSequence,
  playValidMatchDetailed,
  runReducer,
  startPbtFight,
  type PbtFightConfig,
  type PbtStep,
} from './harness';

// ─── Shared Helpers & Arbitraries ───────────────────────────────────────────

const FORBIDDEN_TEXT_RE = /\bNaN\b|\bInfinity\b|\bundefined\b|\[object\s/;

const assertCleanText = (val: unknown, label: string): void => {
  if (typeof val !== 'string') {
    throw new Error(`Expected string for ${label}, got ${typeof val}`);
  }
  if (FORBIDDEN_TEXT_RE.test(val)) {
    throw new Error(`Forbidden token in ${label}: ${JSON.stringify(val)}`);
  }
};

const assertNonEmptyCleanText = (val: unknown, label: string): void => {
  assertCleanText(val, label);
  if ((val as string).trim().length === 0) {
    throw new Error(`Expected non-empty text for ${label}`);
  }
};

const assertFiniteNumber = (val: unknown, label: string): number => {
  if (typeof val !== 'number' || !Number.isFinite(val)) {
    throw new Error(`Expected finite number for ${label}, got ${String(val)}`);
  }
  return val;
};

const round1 = (n: number): number => Math.round(n * 10) / 10;

const sumCollateral = (collateral: FightLogSetMath['collateral']): number =>
  Object.values(collateral).reduce<number>((sum, v) => sum + (Number.isFinite(v) ? (v ?? 0) : 0), 0);

const arbMixedStep: fc.Arbitrary<PbtStep> = fc.oneof(
  { weight: 10, arbitrary: arbPbtStep },
  {
    weight: 1,
    arbitrary: fc.record({
      kind: fc.constant<'sacrifice'>('sacrifice'),
      index: fc.integer({ min: 0, max: 11 }),
    }),
  }
);

const arbScoringSteps = (min = 4, max = 12): fc.Arbitrary<PbtStep[]> =>
  fc.array(arbMixedStep, { minLength: min, maxLength: max });

/** Randomized multi-system fight config spanning all fighters, weapons Lv 1–5, evos, scaling passives, skill nodes, timed & untimed levels. */
const arbScoringFightConfig: fc.Arbitrary<PbtFightConfig> = fc
  .record({
    seed: arbSeed,
    fighter: arbFighterName,
    weapons: arbWeaponLoadout(1, 5),
    levelId: arbLevelId,
    heavyHitterTier: arbHeavyHitterTier,
    evolutionLabTier: arbLabTier,
  })
  .chain(base =>
    fc
      .record({
        equippedEvolutions: arbEvoMapForWeapons(
          base.weapons.map(w => w.id),
          { optional: true }
        ),
        scalingPassive: arbScalingPassiveForFighter(base.fighter, { nullable: true }),
        skillNodes: arbSkillNodesForFighter(base.fighter, {
          min: 0,
          max: 5,
          includeScalingNodes: false,
        }),
      })
      .map(extra => ({
        ...base,
        ...extra,
      }))
  );

const FEATURES_NO_PURITY = ALL_FEATURES.filter(f => f !== 'purity');

const isPlainScoringCard = (c: Card, bounty?: BountyState | null): boolean =>
  !c.holo &&
  (c.bonusPoints ?? 0) === 0 &&
  !c.bounty &&
  c.chest === undefined &&
  !c.hot &&
  !c.doubler &&
  !c.magnet &&
  !c.marked &&
  !c.isWild &&
  !c.isFaceDown &&
  !c.hasBomb &&
  !c.hasCountdown &&
  !c.snare &&
  c.thornAt === undefined &&
  c.fuseAt === undefined &&
  c.tar === undefined &&
  (c.health ?? 1) === 1 &&
  !c.wasSticky &&
  (c.cairnTier ?? 0) === 0 &&
  !c.veiled &&
  c.emberUntil === undefined &&
  c.emberSetsLeft === undefined &&
  !isCardMarked(c, bounty);

/** Pick a valid Set whose cards have zero per-card/slot/rainbow modifiers so `computePrimedEquation` predicts its exact hit. */
const findCleanPlainSet = (
  state: RunState,
  opts?: { allowHolo?: boolean; allowRainbow?: boolean }
): Card[] | null => {
  const sets = findValidSets(state);
  const slotIndex = new Map<string, number>();
  state.board.forEach((c, i) => slotIndex.set(c.id, i));

  for (const set of sets) {
    if (!opts?.allowRainbow && new Set(set.map(c => c.color)).size === 3) continue;
    const allClean = set.every(c => {
      const idx = slotIndex.get(c.id) ?? -1;
      if (idx < 0) return false;
      if ((state.slotBonus?.[idx] ?? 0) !== 0) return false;
      if (opts?.allowHolo && c.holo) {
        return isPlainScoringCard({ ...c, holo: false }, state.gear.bounty);
      }
      return isPlainScoringCard(c, state.gear.bounty);
    });
    if (allClean) return set;
  }
  return null;
};

/** Mark the given cards as `selected: true` on a shallow copy of `state` for `computePrimedEquation`. */
const withSelectedCards = (state: RunState, cards: readonly Card[]): RunState => {
  const ids = new Set(cards.map(c => c.id));
  return {
    ...state,
    board: state.board.map(c => (ids.has(c.id) ? { ...c, selected: true } : { ...c, selected: false })),
  };
};

const lastSetLogEntry = (run: RunState): FightLogEntry | undefined => {
  for (let i = run.log.length - 1; i >= 0; i--) {
    if (run.log[i].kind === 'set') return run.log[i];
  }
  return undefined;
};

const assertCleanBalatroBreakdown = (
  bd: ReturnType<typeof buildBalatroBreakdown>,
  ctx: string
): void => {
  assertFiniteNumber(bd.finalBase, `${ctx}.finalBase`);
  assertFiniteNumber(bd.finalMult, `${ctx}.finalMult`);
  assertFiniteNumber(bd.finalBonus, `${ctx}.finalBonus`);
  assertFiniteNumber(bd.finalTotal, `${ctx}.finalTotal`);
  expect([0, 1, 2, 3]).toContain(bd.heatTier);
  assertNonEmptyCleanText(bd.receiptLine, `${ctx}.receiptLine`);
  expect(bd.steps.length).toBeGreaterThanOrEqual(1);
  for (let i = 0; i < bd.steps.length; i++) {
    const step = bd.steps[i];
    assertNonEmptyCleanText(step.key, `${ctx}.steps[${i}].key`);
    assertNonEmptyCleanText(step.label, `${ctx}.steps[${i}].label`);
    assertNonEmptyCleanText(step.value, `${ctx}.steps[${i}].value`);
    if (step.rawLabel !== undefined) assertCleanText(step.rawLabel, `${ctx}.steps[${i}].rawLabel`);
    if (step.note !== undefined) assertCleanText(step.note, `${ctx}.steps[${i}].note`);
    if (step.explain !== undefined) assertCleanText(step.explain, `${ctx}.steps[${i}].explain`);
    if (step.sourceRef !== undefined) assertCleanText(step.sourceRef, `${ctx}.steps[${i}].sourceRef`);
    assertFiniteNumber(step.baseAfter, `${ctx}.steps[${i}].baseAfter`);
    assertFiniteNumber(step.multAfter, `${ctx}.steps[${i}].multAfter`);
    assertFiniteNumber(step.bonusAfter, `${ctx}.steps[${i}].bonusAfter`);
  }
};

const assertCleanPrimedEquation = (
  primed: ReturnType<typeof computePrimedEquation>,
  ctx: string
): void => {
  assertFiniteNumber(primed.base, `${ctx}.base`);
  assertFiniteNumber(primed.mult, `${ctx}.mult`);
  assertFiniteNumber(primed.total, `${ctx}.total`);
  expect(primed.base).toBeGreaterThanOrEqual(0);
  expect(primed.mult).toBeGreaterThan(0);
  expect(primed.total).toBe(Math.round(primed.base * primed.mult));
  assertNonEmptyCleanText(primed.summaryLine, `${ctx}.summaryLine`);
  expect(primed.items.length).toBeGreaterThanOrEqual(1);
  for (let i = 0; i < primed.items.length; i++) {
    const it = primed.items[i];
    assertNonEmptyCleanText(it.label, `${ctx}.items[${i}].label`);
    assertNonEmptyCleanText(it.value, `${ctx}.items[${i}].value`);
    expect(['base', 'mult']).toContain(it.kind);
    if (it.rawLabel !== undefined) assertCleanText(it.rawLabel, `${ctx}.items[${i}].rawLabel`);
    if (it.note !== undefined) assertCleanText(it.note, `${ctx}.items[${i}].note`);
    if (it.sourceRef !== undefined) assertCleanText(it.sourceRef, `${ctx}.items[${i}].sourceRef`);
    if (it.explain !== undefined) assertNonEmptyCleanText(it.explain, `${ctx}.items[${i}].explain`);
  }
};

// ─── 1. Log Total Conservation & Monotonicity ───────────────────────────────

describe('1. Log Total Conservation & Monotonicity', () => {
  it('conserves run.totalDamage, monotonic timestamps, setDamage bounds, and Set + Echo counts across randomized multi-step fights', () => {
    fc.assert(
      fc.property(arbScoringFightConfig, arbScoringSteps(5, 12), (cfg, steps) => {
        const initial = startPbtFight(cfg);
        const { finalState: run } = playFightSequence(initial, steps, { autoNextWave: true });

        expect(run.log.length).toBeGreaterThanOrEqual(1);

        let prevT = -Infinity;
        let logDamageSum = 0;
        let setEntryCount = 0;
        let echoMatchCount = 0;

        for (let i = 0; i < run.log.length; i++) {
          const e = run.log[i];
          const t = assertFiniteNumber(e.t, `log[${i}].t`);
          const dmg = assertFiniteNumber(e.damage, `log[${i}].damage`);
          const setDmg = assertFiniteNumber(e.setDamage, `log[${i}].setDamage`);
          assertFiniteNumber(e.foeHp, `log[${i}].foeHp`);
          assertFiniteNumber(e.foeMaxHp, `log[${i}].foeMaxHp`);

          expect(t).toBeGreaterThanOrEqual(prevT);
          prevT = t;
          expect(dmg).toBeGreaterThanOrEqual(0);
          expect(setDmg).toBeGreaterThanOrEqual(0);
          logDamageSum += dmg;

          if (e.kind === 'set') {
            setEntryCount += 1;
            expect(e.set).toBeDefined();
            expect(setDmg).toBe(e.set?.hit ?? 0);
            expect(setDmg).toBeLessThanOrEqual(dmg);
            expect(e.cards).toHaveLength(3);
          } else {
            expect(setDmg).toBe(0);
          }

          for (const l of e.lines) {
            if (l.text === 'Echo Match') echoMatchCount += 1;
          }
        }

        const logEvicted = Boolean(run.level.rules.sandbox && run.log.length >= 400);
        if (!logEvicted) {
          expect(logDamageSum).toBe(run.totalDamage);
          expect(setEntryCount).toBe(run.manualMatches);
          expect(setEntryCount + echoMatchCount).toBe(run.matches);
        }
      }),
      pbtParams({ numRuns: 28 })
    );
  });
});

// ─── 2. Pre-Mult Flat & Multiplier Algebra (`FightLogSetMath`) ──────────────

describe('2. Pre-Mult Flat & Multiplier Algebra (FightLogSetMath)', () => {
  it('satisfies pre-mult flat sum, cardBonus/slotBonus/cardPowerItems, multiplier product, and rounded hit across randomized fights', () => {
    fc.assert(
      fc.property(arbScoringFightConfig, arbScoringSteps(5, 12), (cfg, steps) => {
        const initial = startPbtFight(cfg);
        const { finalState: run } = playFightSequence(initial, steps, { autoNextWave: true });

        for (let i = 0; i < run.log.length; i++) {
          const entry = run.log[i];
          if (entry.kind !== 'set') continue;
          const m = entry.set;
          expect(m).toBeDefined();
          if (!m) continue;

          const ctx = `log[${i}] (${run.fighter}@${run.level.id})`;
          const cardsPts = assertFiniteNumber(m.cards, `${ctx}.cards`);
          const baseCards = assertFiniteNumber(
            m.baseCards ?? Math.min(cardsPts, (m.cardCount ?? 3) * BASE_RULES.cardBasePoints),
            `${ctx}.baseCards`
          );
          const cardBonus = assertFiniteNumber(m.cardBonus ?? 0, `${ctx}.cardBonus`);
          const flatBonus = assertFiniteNumber(m.flatBonus, `${ctx}.flatBonus`);
          const baseBeforeMult = assertFiniteNumber(m.baseDamageBeforeMult ?? 0, `${ctx}.baseDamageBeforeMult`);
          const multiplier = assertFiniteNumber(m.multiplier, `${ctx}.multiplier`);
          const extra = assertFiniteNumber(m.extra, `${ctx}.extra`);
          const hit = assertFiniteNumber(m.hit, `${ctx}.hit`);

          const collSum = sumCollateral(m.collateral);
          const flatCount = m.flatItems?.length ?? 0;

          // 2a. cards + collateral + flatBonus ≈ baseDamageBeforeMult (floor clamped to 0 via Minimum damage floor)
          const flatSumTol = Math.max(0.35, 0.15 * flatCount + 0.25);
          expect(Math.abs(cardsPts + collSum + flatBonus - baseBeforeMult)).toBeLessThanOrEqual(flatSumTol);
          expect(baseBeforeMult).toBeGreaterThanOrEqual(0);

          // 2b. sum(flatItems) ≈ flatBonus
          if (m.flatItems && m.flatItems.length > 0) {
            const flatItemsSum = m.flatItems.reduce((s, item) => s + assertFiniteNumber(item.amount, `${ctx}.flatItem`), 0);
            expect(Math.abs(flatItemsSum - flatBonus)).toBeLessThanOrEqual(flatSumTol);
          } else {
            expect(Math.abs(flatBonus)).toBeLessThanOrEqual(0.2);
          }

          // 2c. baseCards + cardBonus ≈ cards
          expect(Math.abs(baseCards + cardBonus - cardsPts)).toBeLessThanOrEqual(0.2);

          // 2d. cardPowerItems & slotBonusItems consistency
          if (m.cardPowerItems && m.cardPowerItems.length > 0) {
            const cpSum = m.cardPowerItems.reduce((s, it) => s + assertFiniteNumber(it.amount, `${ctx}.cardPowerItem`), 0);
            expect(cpSum).toBeLessThanOrEqual(cardBonus + 0.25);
          }
          if (m.slotBonusItems && m.slotBonusItems.length > 0) {
            const sbSum = m.slotBonusItems.reduce((s, it) => s + assertFiniteNumber(it.amount, `${ctx}.slotBonusItem`), 0);
            expect(Math.abs(sbSum - (m.slotBonus ?? 0))).toBeLessThanOrEqual(0.3);
          }

          // 2e. clamp(prod(multItems), 0.01, maxTotalMultiplier) ≈ multiplier
          const multItemsProd = (m.multItems ?? []).reduce(
            (prod, it) => prod * assertFiniteNumber(it.amount, `${ctx}.multItem`),
            1
          );
          const expectedMult = Math.min(BASE_RULES.maxTotalMultiplier, Math.max(0.01, multItemsProd));
          const multTol = Math.max(0.025, 0.025 * Math.max(expectedMult, multiplier));
          expect(Math.abs(expectedMult - multiplier)).toBeLessThanOrEqual(multTol);

          // 2f. Math.round(baseDamageBeforeMult * multiplier + extra) === hit (allowing 0.05*mult rounding from 0.1-rounded base)
          const predictedHit = Math.max(0, Math.round(baseBeforeMult * multiplier + extra));
          const hitTol = Math.max(1, Math.ceil(0.055 * multiplier) + 1);
          expect(Math.abs(predictedHit - hit)).toBeLessThanOrEqual(hitTol);
        }
      }),
      pbtParams({ numRuns: 28 })
    );
  });

  it('conserves sum(entry.cards.map(loggedCardPoints)) === entry.set.cards even when fightScaling.cardPowerMult !== 1', () => {
    fc.assert(
      fc.property(arbSeed, arbFighterName, arbWeaponLevel, (seed, fighter, level) => {
        let run = startPbtFight({
          seed,
          fighter,
          levelId: SANDBOX_LEVEL_ID,
          weapons: [{ id: 'prismatic-ray', level }],
          equippedEvolutions: { 'prismatic-ray': 'prismatic-ray:orbital-lance' },
          evolutionLabTier: 3,
        });

        // Awaken + ascend Dull the Beam so lasers mark cards with +80 Card Power AND raise cardPowerMult above 1.
        run = runReducer(run, { type: 'DEV_TRIGGER_EVO', weaponId: 'prismatic-ray' });
        run = runReducer(run, { type: 'DEV_TRIGGER_EVO', weaponId: 'prismatic-ray' });

        for (let step = 0; step < 8 && run.status === 'playing'; step++) {
          const res = playValidMatchDetailed(run, step, {
            resolveWeapons: true,
            // Prefer matching a Set containing a Power card so cardPowerMult divergence is exercised
            predicate: set => set.some(c => (c.bonusPoints ?? 0) > 0),
          });
          if (!res.matched) break;
          run = res.state;
        }

        for (const entry of run.log) {
          if (entry.kind !== 'set' || !entry.set || !entry.cards) continue;
          const loggedSum = entry.cards.reduce((s, c) => s + loggedCardPoints(c), 0);
          expect(Math.abs(loggedSum - entry.set.cards)).toBeLessThanOrEqual(0.25);
        }
      }),
      pbtParams({ numRuns: 18 })
    );
  });
});

// ─── 3. Balatro Breakdown & Follow-Up Conservation ──────────────────────────

describe('3. Balatro Breakdown & Follow-Up Conservation', () => {
  it('reconciles buildBalatroBreakdown, ignitionFromLogEntry, buildIgnitionPlan, and live lastSetIgnition cleanly with zero NaN/undefined', () => {
    fc.assert(
      fc.property(arbScoringFightConfig, arbScoringSteps(4, 10), (cfg, steps) => {
        const initial = startPbtFight(cfg);
        const { finalState: run } = playFightSequence(initial, steps, { autoNextWave: true });
        const held = run.weapons.map(w => w.id);

        for (let i = 0; i < run.log.length; i++) {
          const entry = run.log[i];
          if (entry.kind !== 'set' || !entry.set) continue;
          const m = entry.set;
          const ign = ignitionFromLogEntry(entry, held, run.foeName);
          expect(ign).not.toBeNull();
          if (!ign) continue;

          const ctx = `log[${i}] (${run.fighter}@${run.level.id})`;
          const bd = buildBalatroBreakdown(ign);
          assertCleanBalatroBreakdown(bd, ctx);

          // Plan sanity
          const plan = buildIgnitionPlan(ign);
          assertFiniteNumber(plan.total, `${ctx}.plan.total`);
          expect(plan.heatTier).toBe(heatTierFor(plan.total));
          expect(plan.steps.length).toBeLessThanOrEqual(6);
          for (const st of plan.steps) {
            assertNonEmptyCleanText(st.label, `${ctx}.plan.label`);
            assertNonEmptyCleanText(st.value, `${ctx}.plan.value`);
          }

          // Base & mult parity against FightLogSetMath
          const baseBeforeMult = m.baseDamageBeforeMult ?? 0;
          expect(Math.abs(bd.finalBase - baseBeforeMult)).toBeLessThanOrEqual(0.5);
          const multTol = Math.max(0.03, 0.03 * Math.max(bd.finalMult, m.multiplier));
          expect(Math.abs(bd.finalMult - m.multiplier)).toBeLessThanOrEqual(multTol);

          // Follow-up & total equation conservation
          const followUpSum = (ign.followUps ?? []).reduce((s, f) => s + f.amount, 0);
          const fuCount = ign.followUps?.length ?? 0;
          expect(Math.abs(entry.damage - (m.hit + followUpSum))).toBeLessThanOrEqual(1 + fuCount);

          const eqTotal = Math.round(bd.finalBase * bd.finalMult + bd.finalBonus);
          const eqTol = Math.max(2, Math.ceil(0.06 * bd.finalMult) + fuCount + 1);
          expect(Math.abs(eqTotal - bd.finalTotal)).toBeLessThanOrEqual(eqTol);
        }

        // Live lastSetIgnition parity with last 'set' log entry
        const lastSet = lastSetLogEntry(run);
        if (run.lastSetIgnition && lastSet && lastSet.set) {
          const liveBd = buildBalatroBreakdown(run.lastSetIgnition);
          assertCleanBalatroBreakdown(liveBd, 'live.lastSetIgnition');
          const logIgn = ignitionFromLogEntry(lastSet, held, run.foeName)!;
          const logBd = buildBalatroBreakdown(logIgn);

          expect(Math.abs(liveBd.finalBase - logBd.finalBase)).toBeLessThanOrEqual(0.5);
          expect(Math.abs(liveBd.finalMult - logBd.finalMult)).toBeLessThanOrEqual(
            Math.max(0.03, 0.03 * Math.max(liveBd.finalMult, logBd.finalMult))
          );
          expect(Math.abs(liveBd.finalBonus - logBd.finalBonus)).toBeLessThanOrEqual(1);
          expect(Math.abs(liveBd.finalTotal - logBd.finalTotal)).toBeLessThanOrEqual(1);
        }
      }),
      pbtParams({ numRuns: 24 })
    );
  });

  it('conserves Echo Match follow-up damage in Balatro breakdown & ignitionFromLogEntry during Shading Surge and Rainbow matches', () => {
    let observedRainbowEcho = 0;
    let observedSurgeEcho = 0;

    fc.assert(
      fc.property(
        arbSeed,
        fc.constantFrom<'surge' | 'rainbow'>('surge', 'rainbow'),
        (seed, mode) => {
          const levelId = mode === 'surge' ? '3-1' : SANDBOX_LEVEL_ID;
          let run = startPbtFight({
            seed,
            fighter: 'Orange Tabby',
            levelId,
            foeHp: 20_000,
            weapons: [
              { id: 'echo-stone', level: 5 },
              { id: 'chain-reaction', level: 5 },
              ...(mode === 'rainbow' ? [{ id: 'rainbow-charm', level: 5 }] : []),
            ],
            ...(mode === 'surge' ? { timerSeconds: 180 } : {}),
          });

          if (mode === 'surge') {
            // Advance into active Shading Surge window (`calmMs = 45000`)
            for (let t = 0; t < 46 && run.status === 'playing' && !run.surge?.active; t++) {
              run = runReducer(run, { type: 'TICK', ms: 1000 });
            }
          }

          const held = run.weapons.map(w => w.id);
          for (let step = 0; step < 8 && run.status === 'playing'; step++) {
            const res = playValidMatchDetailed(run, step, { resolveWeapons: true });
            if (!res.matched) break;
            run = res.state;
          }

          for (const entry of run.log) {
            if (entry.kind !== 'set' || !entry.set) continue;
            const rainbowEcho = entry.lines.some(
              l => l.text === 'Echo Match' && l.type === 'rainbow'
            );
            const surgeEcho = entry.lines.some(
              l => l.text === 'Echo Match' && l.type === 'surge_hit'
            );
            if (!rainbowEcho && !surgeEcho) continue;
            if (rainbowEcho) observedRainbowEcho += 1;
            if (surgeEcho) observedSurgeEcho += 1;

            const ign = ignitionFromLogEntry(entry, held, run.foeName)!;
            const bd = buildBalatroBreakdown(ign);
            const followUpSum = (ign.followUps ?? []).reduce((s, f) => s + f.amount, 0);
            const fuCount = ign.followUps?.length ?? 0;

            expect(Math.abs(entry.damage - (entry.set.hit + followUpSum))).toBeLessThanOrEqual(1 + fuCount);
            const eqTotal = Math.round(bd.finalBase * bd.finalMult + bd.finalBonus);
            expect(Math.abs(eqTotal - bd.finalTotal)).toBeLessThanOrEqual(
              Math.max(2, Math.ceil(0.06 * bd.finalMult) + fuCount + 1)
            );
          }
        }
      ),
      pbtParams({ numRuns: 24 })
    );

    // Non-vacuous reachability: both Rainbow Echo and Surge Echo follow-ups must actually fire
    expect(observedRainbowEcho).toBeGreaterThan(0);
    expect(observedSurgeEcho).toBeGreaterThan(0);
  });

  it('does not lose base damage to mid-loop 0-clamping when a negative flatItem precedes positive flatItems (Eight-Arm Encore)', () => {
    const arbNegativeFirst = fc.record({
      cards: fc.integer({ min: 6, max: 12 }),
      negativeFlat: fc.integer({ min: -30, max: -7 }),
      positiveFlat: fc.integer({ min: 1, max: 40 }),
    });

    fc.assert(
      fc.property(arbNegativeFirst, s => {
        const rawFlatItems: FightLogMathItem[] = [
          {
            label: 'Eight-Arm Encore',
            amount: s.negativeFlat,
            note: '1st & 2nd cards give 0 bonus power',
            sourceRef: 'scaling_passive:octopus_kraken_choreography',
          },
          {
            label: 'Heavy Hitter',
            amount: s.positiveFlat,
            note: 'Workshop upgrade',
          },
        ];
        const unclampedBase = s.cards + s.negativeFlat + s.positiveFlat;
        const flatItems: FightLogMathItem[] =
          unclampedBase < 0
            ? [
                ...rawFlatItems,
                {
                  label: 'Minimum damage floor',
                  amount: -unclampedBase,
                  note: 'Match damage cannot drop below 0',
                },
              ]
            : rawFlatItems;

        const baseDamageBeforeMult = Math.max(0, round1(unclampedBase));
        const flatBonus = round1(baseDamageBeforeMult - s.cards);
        const hit = Math.max(0, Math.round(baseDamageBeforeMult));

        const ign: SetIgnition = {
          id: 1,
          math: {
            cards: s.cards,
            cardCount: 3,
            baseCards: 6,
            ...(s.cards > 6 ? { cardBonus: s.cards - 6 } : {}),
            baseDamageBeforeMult,
            collateral: {},
            flatBonus,
            flatItems,
            multiplier: 1,
            multItems: [],
            rainbow: false,
            extra: 0,
            hit,
            diffTraits: 2,
            graceUsed: false,
            sinceLastMs: 1500,
            combo: 1,
          },
          turnDamage: hit,
          lethal: false,
          isBossOrElite: false,
          foeName: 'Training Dummy',
        };

        const bd = buildBalatroBreakdown(ign);
        assertCleanBalatroBreakdown(bd, 'synthetic-neg-first');
        expect(Math.abs(bd.finalBase - baseDamageBeforeMult)).toBeLessThanOrEqual(0.2);
        expect(Math.abs(Math.round(bd.finalBase * bd.finalMult + bd.finalBonus) - bd.finalTotal)).toBeLessThanOrEqual(1);
      }),
      pbtParams({ numRuns: 35 })
    );
  });

  it('accounts for collateral.fire inside buildBalatroBreakdown base tally', () => {
    const arbFireColl = fc.record({
      cards: fc.integer({ min: 6, max: 14 }),
      fireCollateral: fc.integer({ min: 1, max: 25 }),
      blastCollateral: fc.integer({ min: 0, max: 12 }),
    });

    fc.assert(
      fc.property(arbFireColl, s => {
        const collateral: FightLogSetMath['collateral'] = {
          fire: s.fireCollateral,
          ...(s.blastCollateral > 0 ? { explosion: s.blastCollateral } : {}),
        };
        const baseDamageBeforeMult = s.cards + s.fireCollateral + s.blastCollateral;
        const ign: SetIgnition = {
          id: 1,
          math: {
            cards: s.cards,
            cardCount: 3,
            baseCards: 6,
            ...(s.cards > 6 ? { cardBonus: s.cards - 6 } : {}),
            baseDamageBeforeMult,
            collateral,
            flatBonus: 0,
            flatItems: [],
            multiplier: 1,
            multItems: [],
            rainbow: false,
            extra: 0,
            hit: baseDamageBeforeMult,
            diffTraits: 2,
            graceUsed: false,
            sinceLastMs: 1500,
            combo: 1,
          },
          turnDamage: baseDamageBeforeMult,
          lethal: false,
          isBossOrElite: false,
          foeName: 'Training Dummy',
        };

        const bd = buildBalatroBreakdown(ign);
        assertCleanBalatroBreakdown(bd, 'synthetic-fire-coll');
        expect(Math.abs(bd.finalBase - baseDamageBeforeMult)).toBeLessThanOrEqual(0.2);
        expect(Math.abs(Math.round(bd.finalBase * bd.finalMult + bd.finalBonus) - bd.finalTotal)).toBeLessThanOrEqual(1);
      }),
      pbtParams({ numRuns: 30 })
    );
  });

  it('respects engine 0.005 mult threshold and maxTotalMultiplier cap in buildBalatroBreakdown', () => {
    const arbMultMath = fc.record({
      cards: fc.integer({ min: 6, max: 18 }),
      tinyMult: fc.constantFrom(1.006, 1.008, 1.05, 1.5),
      bigMult: fc.constantFrom(1, 2, 100_000, BASE_RULES.maxTotalMultiplier),
      extra: fc.integer({ min: 0, max: 10 }),
    });

    fc.assert(
      fc.property(arbMultMath, s => {
        const multItems: FightLogMathItem[] = [
          { label: 'Micro Scale', amount: s.tinyMult, sourceRef: 'bonus:mult' },
          ...(s.bigMult > 1 ? [{ label: 'Hyper Scale', amount: s.bigMult, sourceRef: 'bonus:mult' }] : []),
        ];
        const multiplier = Math.min(BASE_RULES.maxTotalMultiplier, Math.max(0.01, s.tinyMult * s.bigMult));
        const hit = Math.max(0, Math.round(s.cards * multiplier + s.extra));

        const ign: SetIgnition = {
          id: 1,
          math: {
            cards: s.cards,
            cardCount: 3,
            baseCards: 6,
            ...(s.cards > 6 ? { cardBonus: s.cards - 6 } : {}),
            baseDamageBeforeMult: s.cards,
            collateral: {},
            flatBonus: 0,
            flatItems: [],
            multiplier,
            multItems,
            rainbow: false,
            extra: s.extra,
            hit,
            diffTraits: 2,
            graceUsed: false,
            sinceLastMs: 1500,
            combo: 1,
          },
          turnDamage: hit,
          lethal: false,
          isBossOrElite: false,
          foeName: 'Training Dummy',
        };

        const bd = buildBalatroBreakdown(ign);
        assertCleanBalatroBreakdown(bd, 'synthetic-mult');

        const multTol = Math.max(0.004, 0.004 * Math.max(bd.finalMult, multiplier));
        expect(Math.abs(bd.finalMult - multiplier)).toBeLessThanOrEqual(multTol);
        const eqTotal = Math.round(bd.finalBase * bd.finalMult + bd.finalBonus);
        expect(Math.abs(eqTotal - bd.finalTotal)).toBeLessThanOrEqual(Math.max(2, Math.ceil(0.01 * bd.finalMult) + 1));
      }),
      pbtParams({ numRuns: 35 })
    );
  });

  it('keeps live run.lastSetIgnition synced with log entry damage when REPLACE triggers Sticky/Piñata break damage', () => {
    const reinforcedRibNode = SKILL_TREES['Cairn Turtle'].find(n => n.name === 'Reinforced Rib');
    expect(reinforcedRibNode).toBeDefined();

    fc.assert(
      fc.property(arbSeed, arbWeaponLevel, (seed, level) => {
        let run = startPbtFight({
          seed,
          fighter: 'Cairn Turtle',
          levelId: SANDBOX_LEVEL_ID,
          weapons: [{ id: 'pinata', level }],
          skillNodes: [reinforcedRibNode!.id],
        });

        const held = run.weapons.map(w => w.id);

        for (let step = 0; step < 10 && run.status === 'playing'; step++) {
          const res = playValidMatchDetailed(run, step, {
            resolveWeapons: true,
            // Prefer matching a Piñata / cracked sticky card to trigger stickyBroken during REPLACE
            predicate: set => set.some(c => (c.bounty ?? 0) > 0 || (c.health ?? 1) > 1 || Boolean(c.wasSticky)),
          });
          if (!res.matched) break;
          run = res.state;

          if (res.state.totalDamage > res.afterMatch.totalDamage) {
            const lastSet = lastSetLogEntry(run);
            expect(lastSet).toBeDefined();
            expect(run.lastSetIgnition).not.toBeNull();
            if (lastSet && run.lastSetIgnition) {
              const liveBd = buildBalatroBreakdown(run.lastSetIgnition);
              const logBd = buildBalatroBreakdown(ignitionFromLogEntry(lastSet, held, run.foeName)!);
              expect(run.lastSetIgnition.turnDamage).toBe(lastSet.damage);
              expect(liveBd.finalTotal).toBe(logBd.finalTotal);
            }
          }
        }
      }),
      pbtParams({ numRuns: 20 })
    );
  });
});

// ─── 4. `computePrimedEquation(run)` Live Preview Parity ────────────────────

describe('4. computePrimedEquation(run) Live Preview Parity', () => {
  it('always produces finite items, clean copy, and total === Math.round(base * mult) across randomized fights', () => {
    fc.assert(
      fc.property(arbScoringFightConfig, arbScoringSteps(4, 10), (cfg, steps) => {
        const initial = startPbtFight(cfg);
        assertCleanPrimedEquation(computePrimedEquation(initial), 'initial');

        playFightSequence(initial, steps, {
          autoNextWave: true,
          onStep: rec => {
            if (rec.skipped) return;
            assertCleanPrimedEquation(
              computePrimedEquation(rec.state),
              `step[${rec.index}](${rec.step.kind})`
            );
          },
        });
      }),
      pbtParams({ numRuns: 24 })
    );
  });

  it('matches actual scored plain Set math across standing modifiers, graceHeldDamage, untimed Clock Slow, devils-bargain, conditionalDamage, and fightScaling', () => {
    const fullBellyNode = SKILL_TREES.Axolotl.find(n => n.name === 'Full Belly');
    expect(fullBellyNode).toBeDefined();

    type Scenario =
      | 'grace_held'
      | 'untimed_clock_slow'
      | 'devils_bargain'
      | 'conditional_damage'
      | 'fight_scaling_stats'
      | 'growth_compounding';

    fc.assert(
      fc.property(
        arbSeed,
        fc.constantFrom<Scenario>(
          'grace_held',
          'untimed_clock_slow',
          'devils_bargain',
          'conditional_damage',
          'fight_scaling_stats',
          'growth_compounding'
        ),
        arbWeaponLevel,
        arbHeavyHitterTier,
        (seed, scenario, level, heavyHitterTier) => {
          let run: RunState;
          switch (scenario) {
            case 'grace_held':
              run = startPbtFight({
                seed,
                fighter: 'Axolotl',
                levelId: SANDBOX_LEVEL_ID,
                features: FEATURES_NO_PURITY,
                weapons: [{ id: 'second-chance', level }],
                heavyHitterTier,
              });
              break;
            case 'untimed_clock_slow':
              run = startPbtFight({
                seed,
                fighter: 'Axolotl',
                levelId: SANDBOX_LEVEL_ID,
                timed: false,
                features: FEATURES_NO_PURITY,
                weapons: [{ id: 'chrono-shard', level }],
                heavyHitterTier,
              });
              break;
            case 'devils_bargain':
              run = startPbtFight({
                seed,
                fighter: 'Axolotl',
                levelId: SANDBOX_LEVEL_ID,
                features: FEATURES_NO_PURITY,
                weapons: [{ id: 'devils-bargain', level }],
                hearts: 5,
                heavyHitterTier,
              });
              // Lose 1 heart so missingHeartDamage activates
              run = { ...run, hearts: Math.max(1, (run.hearts ?? 4) - 1) };
              break;
            case 'conditional_damage':
              run = startPbtFight({
                seed,
                fighter: 'Axolotl',
                levelId: SANDBOX_LEVEL_ID,
                features: FEATURES_NO_PURITY,
                weapons: [],
                skillNodes: [fullBellyNode!.id],
                heavyHitterTier,
              });
              // Skip wave-opener heal interaction by setting setsThisWave > 0
              run = { ...run, setsThisWave: 1 };
              break;
            case 'fight_scaling_stats':
              run = startPbtFight({
                seed,
                fighter: 'Sly Fox',
                levelId: SANDBOX_LEVEL_ID,
                features: FEATURES_NO_PURITY,
                weapons: [
                  { id: 'snowball', level },
                  { id: 'glass-sword', level },
                ],
                heavyHitterTier,
              });
              run = {
                ...run,
                gear: { ...run.gear, snowball: 3, glassBroken: false },
                fightScaling: {
                  ...(run.fightScaling ?? {}),
                  snowballStepBonus: 2,
                  glassDamageBonus: 6,
                  holoMultBonus: 0.25,
                },
              };
              break;
            case 'growth_compounding':
              run = startPbtFight({
                seed,
                fighter: 'Axolotl',
                levelId: SANDBOX_LEVEL_ID,
                features: FEATURES_NO_PURITY,
                weapons: [{ id: 'war-drum', level }],
                heavyHitterTier,
              });
              // Drive enough matches to trigger War Drum growth stacks, then compare on next clean plain Set
              for (let k = 0; k < 4 && run.status === 'playing'; k++) {
                run = playValidMatchDetailed(run, k, { resolveWeapons: true }).state;
              }
              break;
          }

          const picked = findCleanPlainSet(run, { allowHolo: true });
          if (!picked) return;

          const selectedRun = withSelectedCards(run, picked);
          const primed = computePrimedEquation(selectedRun);
          assertCleanPrimedEquation(primed, `scenario:${scenario}`);

          const after = runReducer(selectedRun, {
            type: 'MATCH',
            cards: picked,
            resolveWeapons: false,
          });
          const entry = lastSetLogEntry(after);
          expect(entry?.set).toBeDefined();
          const m = entry!.set!;
          if (sumCollateral(m.collateral) > 0) return;

          expect(Math.abs(primed.base - (m.baseDamageBeforeMult ?? 0))).toBeLessThanOrEqual(0.5);
          const multTol = Math.max(0.03, 0.03 * Math.max(primed.mult, m.multiplier));
          expect(Math.abs(primed.mult - m.multiplier)).toBeLessThanOrEqual(multTol);
          expect(Math.abs(primed.total - m.hit)).toBeLessThanOrEqual(
            Math.max(2, Math.ceil(0.06 * m.multiplier) + 1)
          );
        }
      ),
      pbtParams({ numRuns: 30 })
    );
  });

  it('tracks manualMatches (not total matches) for everyNthSet after Echo Matches and respects spent maxPerFight/maxPerWave caps', () => {
    fc.assert(
      fc.property(
        arbSeed,
        fc.constantFrom<'post_echo_every_nth' | 'spent_max_per_fight'>('post_echo_every_nth', 'spent_max_per_fight'),
        (seed, mode) => {
          if (mode === 'post_echo_every_nth') {
            let run = startPbtFight({
              seed,
              fighter: 'Axolotl',
              levelId: SANDBOX_LEVEL_ID,
              features: FEATURES_NO_PURITY,
              weapons: [
                { id: 'rally-horn', level: 5 },
                { id: 'echo-stone', level: 5 },
              ],
            });

            // Play up to 10 matches looking for a state right after an Echo where (matches+1)%4 !== (manualMatches+1)%4
            for (let step = 0; step < 10 && run.status === 'playing'; step++) {
              const primedTrigger = (run.matches + 1) % 4 === 0;
              const engineTrigger = (run.manualMatches + 1) % 4 === 0;
              if (run.matches > run.manualMatches && primedTrigger !== engineTrigger) {
                const picked = findCleanPlainSet(run, { allowHolo: true });
                if (picked) {
                  const sel = withSelectedCards(run, picked);
                  const primed = computePrimedEquation(sel);
                  const after = runReducer(sel, { type: 'MATCH', cards: picked, resolveWeapons: false });
                  const m = lastSetLogEntry(after)!.set!;
                  if (sumCollateral(m.collateral) === 0) {
                    expect(Math.abs(primed.base - (m.baseDamageBeforeMult ?? 0))).toBeLessThanOrEqual(0.5);
                  }
                  return;
                }
              }
              const res = playValidMatchDetailed(run, step, { resolveWeapons: true });
              if (!res.matched) break;
              run = res.state;
            }
            return;
          }

          // Spent maxPerFight rule: weapon fires once on Match #1, must NOT remain primed on Match #2
          const base = startPbtFight({
            seed,
            fighter: 'Axolotl',
            levelId: SANDBOX_LEVEL_ID,
            features: FEATURES_NO_PURITY,
            weapons: [],
          });
          const oneShotWeapon: AdventureWeapon = {
            id: 'pbt-oneshot-test',
            name: 'One-Shot Gong',
            description: 'First match only: +15 damage.',
            shortDescription: 'First match +15',
            icon: 'lorc/crossed-swords',
            rarity: 'common',
            level: 1,
            price: 0,
            effects: {},
            rules: [
              {
                trigger: { on: 'set' },
                maxPerFight: 1,
                effects: [{ do: 'damage', amount: 15 }],
                callout: 'Gong!',
              },
            ],
          };
          let run: RunState = { ...base, weapons: [oneShotWeapon] };
          // Consume the once-per-fight rule legitimately on Match #1
          run = playValidMatchDetailed(run, 0, { resolveWeapons: false }).state;

          const picked2 = findCleanPlainSet(run, { allowHolo: true });
          if (!picked2) return;
          const sel2 = withSelectedCards(run, picked2);
          const primed2 = computePrimedEquation(sel2);
          const after2 = runReducer(sel2, { type: 'MATCH', cards: picked2, resolveWeapons: false });
          const m2 = lastSetLogEntry(after2)!.set!;
          expect(Math.abs(primed2.base - (m2.baseDamageBeforeMult ?? 0))).toBeLessThanOrEqual(0.5);
        }
      ),
      pbtParams({ numRuns: 24 })
    );
  });

  it('respects Scaling Passive overrides of core passives (tabby_cataclysm_purr, panda_zen_counterweight, penguin_aurora_refraction)', () => {
    fc.assert(
      fc.property(
        arbSeed,
        fc.constantFrom<'tabby' | 'panda' | 'penguin'>('tabby', 'panda', 'penguin'),
        (seed, which) => {
          let run: RunState;
          if (which === 'tabby') {
            run = startPbtFight({
              seed,
              fighter: 'Orange Tabby',
              scalingPassive: 'tabby_cataclysm_purr',
              levelId: SANDBOX_LEVEL_ID,
              features: FEATURES_NO_PURITY,
              weapons: [],
              hearts: 5,
            });
          } else if (which === 'panda') {
            run = startPbtFight({
              seed,
              fighter: 'Panda',
              scalingPassive: 'panda_zen_counterweight',
              levelId: SANDBOX_LEVEL_ID,
              features: FEATURES_NO_PURITY,
              weapons: [],
              hearts: 5,
            });
            // Store Grudge via a real mistake (or simulate 1 stored Grudge stack)
            run = { ...run, passive: { ...run.passive, grudge: 1 } };
          } else {
            run = startPbtFight({
              seed,
              fighter: 'Emperor Penguin',
              scalingPassive: 'penguin_aurora_refraction',
              levelId: SANDBOX_LEVEL_ID,
              features: FEATURES_NO_PURITY,
              weapons: [],
            });
            // Wait past Patience threshold (6.5s+)
            for (let t = 0; t < 7; t++) {
              run = runReducer(run, { type: 'TICK', ms: 1000 });
            }
          }

          const picked = findCleanPlainSet(run, { allowHolo: false });
          if (!picked) return;
          const sel = withSelectedCards(run, picked);
          const primed = computePrimedEquation(sel);
          const after = runReducer(sel, { type: 'MATCH', cards: picked, resolveWeapons: false });
          const m = lastSetLogEntry(after)!.set!;

          expect(Math.abs(primed.base - (m.baseDamageBeforeMult ?? 0))).toBeLessThanOrEqual(0.5);
          const multTol = Math.max(0.03, 0.03 * Math.max(primed.mult, m.multiplier));
          expect(Math.abs(primed.mult - m.multiplier)).toBeLessThanOrEqual(multTol);
        }
      ),
      pbtParams({ numRuns: 24 })
    );
  });
});

// ─── 5. `buildDamageStory` & `fightReplayText` & `fightLog` Tag Honesty ─────

describe('5. buildDamageStory, fightReplayText & fightLog Tag Honesty', () => {
  it('conserves damage totals, shares, monotonic curves, beats, and RunState-vs-Replay parity in buildDamageStory', () => {
    fc.assert(
      fc.property(arbScoringFightConfig, arbScoringSteps(4, 10), (cfg, steps) => {
        const initial = startPbtFight(cfg);
        const { finalState: run } = playFightSequence(initial, steps, { autoNextWave: true });

        const story = buildDamageStory(run);
        const replay = fightReplayOf(run);
        const replayStory = buildDamageStoryFromReplay(replay);

        assertNonEmptyCleanText(story.headline, 'story.headline');
        assertFiniteNumber(story.totalDamage, 'story.totalDamage');
        assertFiniteNumber(story.durationMs, 'story.durationMs');
        expect(story.xAxisMode).toBe('time');

        const logPosSum = round1(
          run.log.reduce((s, e) => s + (Number.isFinite(e.damage) && e.damage > 0 ? e.damage : 0), 0)
        );
        const expectedTotal = logPosSum > 0 ? logPosSum : round1(run.totalDamage);
        expect(Math.abs(story.totalDamage - expectedTotal)).toBeLessThanOrEqual(0.2);

        // Sources sum conservation, shares, descending order, monotonic cumulative curves
        let srcSum = 0;
        let shareSum = 0;
        for (let i = 0; i < story.sources.length; i++) {
          const s = story.sources[i];
          assertNonEmptyCleanText(s.id, `sources[${i}].id`);
          assertNonEmptyCleanText(s.name, `sources[${i}].name`);
          assertFiniteNumber(s.totalDamage, `sources[${i}].totalDamage`);
          assertFiniteNumber(s.share, `sources[${i}].share`);
          assertFiniteNumber(s.biggestHit, `sources[${i}].biggestHit`);
          expect(s.totalDamage).toBeGreaterThan(0);
          expect(s.hits).toBeGreaterThanOrEqual(1);
          expect(s.cumulative).toHaveLength(story.points.length);

          if (i > 0) {
            expect(story.sources[i - 1].totalDamage + 0.05).toBeGreaterThanOrEqual(s.totalDamage);
          }

          for (let p = 1; p < s.cumulative.length; p++) {
            expect(s.cumulative[p]).toBeGreaterThanOrEqual(s.cumulative[p - 1] - 0.05);
          }
          expect(Math.abs(s.cumulative[s.cumulative.length - 1] - s.totalDamage)).toBeLessThanOrEqual(0.2);

          srcSum += s.totalDamage;
          shareSum += s.share;
        }

        expect(Math.abs(srcSum - story.totalDamage)).toBeLessThanOrEqual(story.sources.length * 0.2 + 0.5);
        if (story.totalDamage > 0 && story.sources.length > 0) {
          expect(Math.abs(shareSum - 1)).toBeLessThanOrEqual(0.025);
        }

        // Chart sources & timeline points
        expect(story.chartSources.length).toBeLessThanOrEqual(5);
        expect(story.chartSources.map(s => s.id)).toEqual(story.sources.slice(0, 5).map(s => s.id));

        expect(story.points.length).toBeGreaterThanOrEqual(1);
        expect(story.points[0].totalCumulative).toBe(0);
        for (let p = 0; p < story.points.length; p++) {
          const pt = story.points[p];
          assertNonEmptyCleanText(pt.label, `points[${p}].label`);
          if (pt.callout !== undefined) assertCleanText(pt.callout, `points[${p}].callout`);
          assertFiniteNumber(pt.totalCumulative, `points[${p}].totalCumulative`);
          assertFiniteNumber(pt.stepDamage, `points[${p}].stepDamage`);
          if (p > 0) {
            expect(pt.totalCumulative).toBeGreaterThanOrEqual(story.points[p - 1].totalCumulative - 0.05);
          }
        }
        expect(Math.abs(story.points[story.points.length - 1].totalCumulative - story.totalDamage)).toBeLessThanOrEqual(0.2);

        // Crescendo beats
        expect(story.crescendoBeats.length).toBeLessThanOrEqual(7);
        for (let b = 0; b < story.crescendoBeats.length; b++) {
          const beat = story.crescendoBeats[b];
          assertNonEmptyCleanText(beat.label, `beats[${b}].label`);
          assertFiniteNumber(beat.damage, `beats[${b}].damage`);
          expect(beat.progress).toBeGreaterThanOrEqual(0.06);
          expect(beat.progress).toBeLessThanOrEqual(0.985);
          if (b > 0) {
            expect(beat.pointIndex).toBeGreaterThan(story.crescendoBeats[b - 1].pointIndex);
            expect(beat.progress).toBeGreaterThanOrEqual(story.crescendoBeats[b - 1].progress);
          }
        }

        // Exact RunState vs FightReplayData parity
        expect(replayStory.totalDamage).toBe(story.totalDamage);
        expect(replayStory.headline).toBe(story.headline);
        expect(replayStory.points.length).toBe(story.points.length);
        expect(replayStory.sources.map(s => [s.id, s.totalDamage])).toEqual(
          story.sources.map(s => [s.id, s.totalDamage])
        );
      }),
      pbtParams({ numRuns: 24 })
    );
  });

  it('conserves multi-floor damage in mergeSpireDamageLedger and buildSpireRunDamageStory', () => {
    fc.assert(
      fc.property(
        fc.array(fc.tuple(arbScoringFightConfig, arbScoringSteps(3, 6)), { minLength: 2, maxLength: 3 }),
        floors => {
          let sourceDamage: Record<string, SpireSourceDamageEntry> | undefined;
          let floorLedger: SpireFloorDamageSnapshot[] | undefined;
          let expectedSum = 0;

          floors.forEach(([cfg, steps], idx) => {
            const run = playFightSequence(startPbtFight(cfg), steps, { autoNextWave: true }).finalState;
            const single = buildDamageStory(run);
            expectedSum += single.totalDamage;
            const merged = mergeSpireDamageLedger(sourceDamage, floorLedger, idx + 1, run);
            sourceDamage = merged.sourceDamage;
            floorLedger = merged.floorLedger;
          });

          const spireStory = buildSpireRunDamageStory(sourceDamage, floorLedger);
          if (expectedSum < 0.05) {
            expect(spireStory).toBeNull();
            return;
          }
          expect(spireStory).not.toBeNull();
          if (!spireStory) return;

          expect(spireStory.xAxisMode).toBe('floors');
          expect(spireStory.points).toHaveLength(floors.length + 1);
          assertNonEmptyCleanText(spireStory.headline, 'spire.headline');
          expect(Math.abs(spireStory.totalDamage - round1(expectedSum))).toBeLessThanOrEqual(floors.length * 0.2 + 0.3);

          const srcSum = spireStory.sources.reduce((s, x) => s + x.totalDamage, 0);
          expect(Math.abs(srcSum - spireStory.totalDamage)).toBeLessThanOrEqual(spireStory.sources.length * 0.3 + 0.5);
        }
      ),
      pbtParams({ numRuns: 14 })
    );
  });

  it('never misattributes Rainbow or Shading Surge Echo Matches to generic Triggered Effects in buildDamageStory', () => {
    const jackpotNode = SKILL_TREES.Panda.find(n => n.name === 'Jackpot');
    expect(jackpotNode).toBeDefined();

    fc.assert(
      fc.property(
        arbSeed,
        fc.constantFrom<'surge' | 'rainbow'>('surge', 'rainbow'),
        (seed, mode) => {
          let run = startPbtFight({
            seed,
            fighter: 'Panda',
            skillNodes: [jackpotNode!.id],
            levelId: mode === 'surge' ? '3-1' : SANDBOX_LEVEL_ID,
            foeHp: 20_000,
            weapons: mode === 'rainbow' ? [{ id: 'rainbow-charm', level: 5 }] : [],
            ...(mode === 'surge' ? { timerSeconds: 180 } : {}),
          });

          if (mode === 'surge') {
            for (let t = 0; t < 46 && run.status === 'playing' && !run.surge?.active; t++) {
              run = runReducer(run, { type: 'TICK', ms: 1000 });
            }
          }

          // Arm Grudge so Jackpot triggers a pure E.autoSet Echo Match (no side-rider strike line masking it!)
          run = { ...run, passive: { ...run.passive, grudge: 1 } };

          for (let step = 0; step < 3 && run.status === 'playing'; step++) {
            const res = playValidMatchDetailed(run, step, { resolveWeapons: true });
            if (!res.matched) break;
            run = res.state;
          }

          const specialEchoDamage = run.log.reduce((sum, e) => {
            if (e.kind !== 'set') return sum;
            return (
              sum +
              e.lines
                .filter(l => l.text === 'Echo Match' && (l.type === 'surge_hit' || l.type === 'rainbow'))
                .reduce((s, l) => s + (l.amount ?? 0), 0)
            );
          }, 0);
          if (specialEchoDamage <= 0) return;

          const story = buildDamageStory(run);
          const triggeredFallback = story.sources.find(s => s.id === 'fx:triggered');
          expect(triggeredFallback).toBeUndefined();
          const jackpotAttr = story.sources.find(s => s.id === `node:${jackpotNode!.id}`)?.totalDamage ?? 0;
          expect(jackpotAttr).toBeGreaterThanOrEqual(specialEchoDamage - 1);
        }
      ),
      pbtParams({ numRuns: 20 })
    );
  });

  it('reflects dynamic holoMultBonus in fightLog Holo card tags instead of hardcoded ×1.2', () => {
    fc.assert(
      fc.property(arbSeed, fc.constantFrom(0.1, 0.15, 0.25, 0.4), (seed, holoBonus) => {
        let run = startPbtFight({
          seed,
          fighter: 'Emperor Penguin',
          scalingPassive: 'penguin_aurora_refraction',
          levelId: SANDBOX_LEVEL_ID,
          weapons: [],
        });

        // Apply active fightScaling.holoMultBonus and guarantee a Holo card inside a valid Set
        const validSets = findValidSets(run);
        if (validSets.length === 0) return;
        const targetSet = validSets[0];
        const holoCardId = targetSet[0].id;
        run = {
          ...run,
          fightScaling: {
            ...(run.fightScaling ?? {}),
            holoMultBonus: holoBonus,
          },
          board: run.board.map(c => (c.id === holoCardId ? { ...c, holo: true } : c)),
        };

        const picked = targetSet.map(c => run.board.find(b => b.id === c.id)!);
        const after = runReducer(run, { type: 'MATCH', cards: picked, resolveWeapons: false });
        const entry = lastSetLogEntry(after);
        expect(entry?.cards).toBeDefined();

        const loggedHolo = entry!.cards!.find(c => c.tags.some(t => t.startsWith('Holo')));
        expect(loggedHolo).toBeDefined();
        const holoTag = loggedHolo!.tags.find(t => t.startsWith('Holo'))!;
        const expectedMult = Math.round((1 + (BASE_RULES.holoCardMult ?? 0.2) + holoBonus) * 100) / 100;
        expect(holoTag).toContain(`×${expectedMult}`);
      }),
      pbtParams({ numRuns: 20 })
    );
  });

  it('emits a Mark tag in fightLog.logCard for every marked card including uncracked Sticky Piñatas', () => {
    const arbShape = fc.constantFrom<Shape>('diamond', 'oval', 'squiggle');
    const arbColor = fc.constantFrom<Color>('red', 'green', 'purple');
    const arbNumber = fc.constantFrom<Card['number']>(1, 2, 3);
    const arbShading = fc.constantFrom<Shading>('solid', 'striped', 'open');

    const arbMarkedCard: fc.Arbitrary<{ card: Card; bounty: BountyState | null; paid: boolean }> = fc.record({
      shape: arbShape,
      color: arbColor,
      number: arbNumber,
      shading: arbShading,
      flavor: fc.constantFrom<'marked' | 'magnet' | 'pinata_sticky' | 'pinata_cracked' | 'wanted' | 'chest' | 'doubler' | 'hot'>(
        'marked',
        'magnet',
        'pinata_sticky',
        'pinata_cracked',
        'wanted',
        'chest',
        'doubler',
        'hot'
      ),
      bountyAmt: fc.integer({ min: 5, max: 50 }),
      health: fc.integer({ min: 2, max: 4 }),
    }).map(spec => {
      const card: Card = {
        id: `pbt-card-${spec.flavor}`,
        shape: spec.shape,
        color: spec.color,
        number: spec.number,
        shading: spec.shading,
        selected: false,
      };
      let bounty: BountyState | null = null;
      let paid = false;
      switch (spec.flavor) {
        case 'marked':
          card.marked = true;
          break;
        case 'magnet':
          card.magnet = true;
          break;
        case 'pinata_sticky':
          card.bounty = spec.bountyAmt;
          card.health = spec.health;
          paid = false;
          break;
        case 'pinata_cracked':
          card.bounty = spec.bountyAmt;
          card.health = 1;
          paid = true;
          break;
        case 'wanted':
          bounty = { attribute: 'color', value: spec.color, left: 3 };
          break;
        case 'chest':
          card.chest = spec.bountyAmt;
          break;
        case 'doubler':
          card.doubler = true;
          break;
        case 'hot':
          card.hot = true;
          break;
      }
      return { card, bounty, paid };
    });

    fc.assert(
      fc.property(arbMarkedCard, ({ card, bounty, paid }) => {
        expect(isCardMarked(card, bounty)).toBe(true);
        const logged = logCard(card, bounty, {
          paidPinataIds: paid ? new Set([card.id]) : new Set(),
        });
        const hasMarkTag = logged.tags.some(t => t === 'Mark' || t.startsWith('Mark:'));
        expect(hasMarkTag).toBe(true);
      }),
      pbtParams({ numRuns: 40 })
    );
  });

  it('explains BOTH Holo and Power simultaneously in explainLogCard when a card has both', () => {
    const arbHoloPowerCard: fc.Arbitrary<FightLogCard> = fc
      .record({
        shape: fc.constantFrom<Shape>('diamond', 'oval', 'squiggle'),
        color: fc.constantFrom<Color>('red', 'green', 'purple'),
        number: fc.constantFrom<Card['number']>(1, 2, 3),
        shading: fc.constantFrom<Shading>('solid', 'striped', 'open'),
        powerAmt: fc.integer({ min: 1, max: 50 }),
      })
      .map(spec => {
        const bonusPoints = BASE_RULES.holoCardBonus + spec.powerAmt;
        return {
          shape: spec.shape,
          color: spec.color,
          number: spec.number,
          shading: spec.shading,
          points: BASE_RULES.cardBasePoints + bonusPoints,
          bonusPoints,
          tags: [
            `Holo +${BASE_RULES.holoCardBonus} ×${1 + BASE_RULES.holoCardMult}`,
            `Power +${spec.powerAmt}`,
          ],
        };
      });

    fc.assert(
      fc.property(arbHoloPowerCard, card => {
        const exp = explainLogCard(card);
        assertNonEmptyCleanText(exp.title, 'explainLogCard.title');
        assertNonEmptyCleanText(exp.summary, 'explainLogCard.summary');
        expect(exp.points).toBe(loggedCardPoints(card));
        expect(exp.bonus).toBe(loggedCardBonus(card));
        const joinedNotes = exp.notes.join(' | ').toLowerCase();
        expect(joinedNotes).toContain('holo');
        expect(joinedNotes).toContain('power');
      }),
      pbtParams({ numRuns: 30 })
    );
  });

  it('explains Tar and Mark: Wanted card tags in explainLogCard with zero NaN/undefined', () => {
    const arbTaggedCard: fc.Arbitrary<FightLogCard> = fc
      .record({
        shape: fc.constantFrom<Shape>('diamond', 'oval', 'squiggle'),
        color: fc.constantFrom<Color>('red', 'green', 'purple'),
        number: fc.constantFrom<Card['number']>(1, 2, 3),
        shading: fc.constantFrom<Shading>('solid', 'striped', 'open'),
        tag: fc.constantFrom<'Tar' | 'Mark: Wanted'>('Tar', 'Mark: Wanted'),
      })
      .map(spec => ({
        shape: spec.shape,
        color: spec.color,
        number: spec.number,
        shading: spec.shading,
        points: BASE_RULES.cardBasePoints,
        tags: [spec.tag],
      }));

    fc.assert(
      fc.property(arbTaggedCard, card => {
        const exp = explainLogCard(card);
        assertNonEmptyCleanText(exp.title, 'explainLogCard.title');
        assertNonEmptyCleanText(exp.summary, 'explainLogCard.summary');
        for (let i = 0; i < exp.notes.length; i++) {
          assertNonEmptyCleanText(exp.notes[i], `explainLogCard.notes[${i}]`);
        }
        const joinedNotes = exp.notes.join(' | ').toLowerCase();
        if (card.tags.includes('Tar')) {
          expect(joinedNotes).toContain('tar');
        }
        if (card.tags.includes('Mark: Wanted')) {
          expect(joinedNotes).toMatch(/wanted|bounty/);
        }
      }),
      pbtParams({ numRuns: 30 })
    );
  });

  it('produces clean, NaN-free setMathRows, describeLines, entryTitle, entrySummary, gearStats, and fightSummary across randomized fights', () => {
    fc.assert(
      fc.property(arbScoringFightConfig, arbScoringSteps(4, 10), (cfg, steps) => {
        const initial = startPbtFight(cfg);
        const { finalState: run } = playFightSequence(initial, steps, { autoNextWave: true });
        const held = run.weapons.map(w => w.id);

        let setNo = 0;
        let totalSetDamage = 0;

        for (let i = 0; i < run.log.length; i++) {
          const e = run.log[i];
          if (e.kind === 'set') setNo += 1;
          totalSetDamage += e.setDamage;

          assertNonEmptyCleanText(entryTitle(e, setNo), `entryTitle[${i}]`);
          assertCleanText(entrySummary(e, held), `entrySummary[${i}]`);

          for (const excl of [false, true]) {
            const lines = describeLines(e.lines, held, { excludeSetMathRules: excl });
            for (let j = 0; j < lines.length; j++) {
              const l = lines[j];
              assertNonEmptyCleanText(l.label, `describeLines[${i}][${j}].label`);
              if (l.source !== undefined) assertCleanText(l.source, `describeLines[${i}][${j}].source`);
              if (l.sourceRef !== undefined) assertCleanText(l.sourceRef, `describeLines[${i}][${j}].sourceRef`);
              expect(l.count).toBeGreaterThanOrEqual(1);
              if (l.damage !== undefined) assertFiniteNumber(l.damage, `describeLines[${i}][${j}].damage`);
            }
          }

          if (e.kind === 'set' && e.set) {
            const rows = setMathRows(e.set, { lines: e.lines, cards: e.cards, held });
            expect(rows.length).toBeGreaterThanOrEqual(2);
            const lastRow = rows[rows.length - 1];
            expect(lastRow).toEqual({
              label: 'Match hit',
              value: String(e.set.hit),
              total: true,
            });
            for (let r = 0; r < rows.length; r++) {
              assertNonEmptyCleanText(rows[r].label, `setMathRows[${i}][${r}].label`);
              assertNonEmptyCleanText(rows[r].value, `setMathRows[${i}][${r}].value`);
              if (rows[r].sub !== undefined) assertCleanText(rows[r].sub, `setMathRows[${i}][${r}].sub`);
              if (rows[r].explain !== undefined) assertCleanText(rows[r].explain, `setMathRows[${i}][${r}].explain`);
              if (rows[r].sourceRef !== undefined) assertCleanText(rows[r].sourceRef, `setMathRows[${i}][${r}].sourceRef`);
            }
            for (const c of e.cards ?? []) {
              const exp = explainLogCard(c);
              assertNonEmptyCleanText(exp.title, `cardExplain[${i}].title`);
              assertNonEmptyCleanText(exp.summary, `cardExplain[${i}].summary`);
              for (const n of exp.notes) assertNonEmptyCleanText(n, `cardExplain[${i}].note`);
            }
          }
        }

        const stats = gearStats(run.log, held);
        for (const [ref, stat] of Object.entries(stats)) {
          assertNonEmptyCleanText(ref, 'gearStats.ref');
          expect(stat.fired).toBeGreaterThanOrEqual(0);
          assertFiniteNumber(stat.damage, `gearStats[${ref}].damage`);
          assertNonEmptyCleanText(gearStatText(stat, run.totalDamage, 'always'), `gearStatText.always[${ref}]`);
          assertNonEmptyCleanText(gearStatText(stat, run.totalDamage, 'other'), `gearStatText.other[${ref}]`);
        }
        assertNonEmptyCleanText(gearStatText(undefined, run.totalDamage, 'always'), 'gearStatText.undef.always');
        assertNonEmptyCleanText(gearStatText(undefined, run.totalDamage, 'other'), 'gearStatText.undef.other');

        const bestEntry = Object.entries(stats).sort((a, b) => b[1].damage - a[1].damage)[0];
        const summary = fightSummary({
          totalDamage: run.totalDamage,
          ms: run.elapsedMs,
          sets: run.matches,
          mistakes: run.mistakes,
          setDamage: totalSetDamage,
          timeLeft: run.timeLeft,
          ...(bestEntry && bestEntry[1].damage > 0
            ? { best: { name: bestEntry[0], damage: bestEntry[1].damage } }
            : {}),
        });
        assertNonEmptyCleanText(summary, 'fightSummary');
        // Generalized Trait Surge delivers pure +1D ×10 via dimensionMultiplier (SURGE_RULES.multiplier === 1)
        expect(SURGE_RULES.multiplier).toBe(1);
      }),
      pbtParams({ numRuns: 24 })
    );
  });
});
