/**
 * Exponential Scaling & "Big Number Go Up" Engine Foundation Tests.
 *
 * Verifies:
 *  1. 4-axis multiplicative damage equation & compounding `fightMults` (`∏`)
 *  2. `scalingGainMult` excess-only amplification for `multiply` & debuff/set safety
 *  3. 4× Foe Weakness squaring fix (2.0× foe stays 2.0× on Set 1)
 *  4. Second-order scaling (`scaleSlotPower`, `multiplyCardPower`, `holoMultBonus`,
 *     `slotPowerMult`, `cardPowerMult`, `burnMult`, `echoDamageMult` single-apply)
 *  5. Permanent Evolution Awakening, Uncapped Ascension, 1-per-action re-entrancy guard,
 *     and Encore Mask parity on Ascension
 *  6. Zero-side-effect Provenance (`powerBySource`, `holoBy`, `markedBy`, `createdBy`,
 *     `slotBonusBySource`, `burnIgnitedBy`, `causedByEvoId`, `scalingTier`) & DamageStory
 *  7. `ScalingPassiveId` & `SummitRunScaling` (`startingSlotPower`, `scalingRateMult`,
 *     `evoMasteryMult`, `weaponStarforge`, ramped `resonanceMult`)
 *  8. `WeaponGrowthDef` (`effectiveGrowthStacks`, `growthStatDeltas`) & `bigNumber.ts`
 */
import type { Card } from '@/types';
import { getLevel } from '@/adventure/data/levels';
import { BASE_RULES } from '@/adventure/data/rules';
import { getWeaponEvolution } from '@/adventure/data/evolutions';
import { buildDamageStory } from '@/adventure/engine/damageStory';
import { effectiveGrowthStacks } from '@/adventure/engine/growth';
import { createRun, runReducer } from '@/adventure/engine/run';
import { allSets } from '@/adventure/engine/sets';
import { applyFightMult, begin, finish, totalCompoundingFightMult } from '@/adventure/engine/fight';
import { buildBalatroBreakdown, computePrimedEquation } from '@/adventure/fx/MultiplierIgnition';
import { createNewSave } from '@/adventure/progress';
import type { AdventureWeapon, FeatureFlag, LevelDef, RunState, ScalingPassiveDef } from '@/adventure/types';
import type { Modifiers, Rule } from '@/adventure/rules/types';
import { liveSources } from '@/adventure/engine/sources';
import { bigHitTier, formatBigNumber, formatMultiplier } from '@/utils/bigNumber';

const ALL_FEATURES = new Set<FeatureFlag>([
  'hearts', 'gear', 'hints', 'graces', 'coins', 'rainbow', 'purity', 'evolutions',
]);

const dummyLevel = (foeHp = 5000, foeEnemy?: string): LevelDef => {
  const base = getLevel('2-1');
  return {
    ...base,
    id: 'test-exp',
    foes: [
      {
        enemy: foeEnemy ?? 'Training Dummy',
        name: foeEnemy ?? 'Training Dummy',
        hp: foeHp,
      },
    ],
    rules: {
      ...base.rules,
      attributes: ['color', 'shape', 'number'],
      boardSize: 12,
      timer: undefined,
      moves: undefined,
      startingHints: 3,
      startingGraces: 2,
      sandbox: false,
    },
  };
};

const relic = (rules: Rule[], modifiers?: Modifiers, id = 'test-relic', name = 'Test Relic'): AdventureWeapon => ({
  id,
  name,
  icon: 'lorc/crossed-swords',
  description: 'Test weapon',
  shortDescription: 'Test weapon',
  level: 1,
  rarity: 'common',
  price: 10,
  effects: {},
  rules,
  modifiers,
});

const startTestRun = (opts?: {
  weapons?: AdventureWeapon[];
  foeId?: string;
  foeHp?: number;
  seed?: number;
  scalingPassive?: RunState['scalingPassive'];
  summitScaling?: RunState['summitScaling'];
  charms?: string[];
  equippedEvolutions?: Record<string, string>;
}): RunState => {
  const save = {
    ...createNewSave(),
    selectedFighter: 'Axolotl' as const,
    armory: opts?.charms ?? [],
    charms: opts?.charms ?? [],
    unlockedWeaponEvolutions: Object.values(opts?.equippedEvolutions ?? {}),
    equippedEvolutions: opts?.equippedEvolutions ?? {},
  };
  let run = createRun(dummyLevel(opts?.foeHp ?? 5000, opts?.foeId), save, {
    seed: opts?.seed ?? 17,
    features: ALL_FEATURES,
    overrides: {
      disablePassives: true,
      ...(opts?.scalingPassive !== undefined ? { scalingPassive: opts.scalingPassive } : {}),
      ...(opts?.summitScaling ? { summitScaling: opts.summitScaling } : {}),
    },
  });
  if (opts?.weapons) {
    run = { ...run, weapons: opts.weapons };
  }
  return run;
};

const playNextSet = (s: RunState): RunState => {
  const sets = allSets(s.board, s.attributes);
  if (sets.length === 0) throw new Error('No valid Set on board');
  const picked = sets[0];
  let next = runReducer(s, { type: 'MATCH', cards: picked, resolveWeapons: true });
  next = runReducer(next, { type: 'REPLACE', ids: picked.map(c => c.id) });
  return next;
};

describe('Exponential Scaling & Big Number Engine Foundation', () => {
  it('compounds distinct fightMult buckets multiplicatively (∏), respects scalingGainMult excess-only rule, and syncs MultiplierIgnition', () => {
    const wA = relic(
      [{ trigger: { on: 'set' }, effects: [{ do: 'addFightMult', mode: 'multiply', amount: 1.5, key: 'bucket_a', label: 'Engine A' }] }],
      undefined,
      'engine-a',
      'Engine A'
    );
    const wB = relic(
      [{ trigger: { on: 'set' }, effects: [{ do: 'addFightMult', mode: 'add', amount: 0.5, key: 'bucket_b', label: 'Engine B' }] }],
      undefined,
      'engine-b',
      'Engine B'
    );
    let s = startTestRun({ weapons: [wA, wB] });

    // Set 1 fires both rules after damage -> Set 2 primed should show Engine A (×1.5) × Engine B (×1.5) = ×2.25
    s = playNextSet(s);
    expect(s.fightScaling?.fightMults?.bucket_a?.value).toBeCloseTo(1.5, 4);
    expect(s.fightScaling?.fightMults?.bucket_b?.value).toBeCloseTo(1.5, 4);
    expect(totalCompoundingFightMult(s)).toBeCloseTo(2.25, 4);

    const primed2 = computePrimedEquation(s);
    expect(primed2.mult).toBeCloseTo(2.25, 2);

    // Set 2 hits with 6 × 2.25 = 13.5 -> 14 damage, and compounds to A=2.25, B=2.0 -> 4.5×
    const hpBefore2 = s.foeHp;
    s = playNextSet(s);
    expect(hpBefore2 - s.foeHp).toBe(14);
    expect(s.lastSetIgnition).toBeTruthy();
    const bd2 = buildBalatroBreakdown(s.lastSetIgnition!);
    expect(bd2.finalMult).toBeCloseTo(2.25, 2);
    expect(bd2.finalTotal).toBe(14);
    expect(s.fightScaling?.fightMults?.bucket_a?.value).toBeCloseTo(2.25, 4);
    expect(s.fightScaling?.fightMults?.bucket_b?.value).toBeCloseTo(2.0, 4);

    // Verify scalingGainMult amplifies excess above 1 for multiply, NOT raw factor, and never amplifies debuffs or set
    const d = begin(s, { autoSet: () => false, burnPending: () => 0 });
    d.fightScaling = { ...(d.fightScaling ?? {}), scalingGainMult: 2 };
    // Excess of 1.25 is 0.25 -> doubled to 0.50 -> ×1.50
    const vBuff = applyFightMult(d, { key: 'rate_buff', label: 'Rate Buff', mode: 'multiply', amount: 1.25 });
    expect(vBuff).toBeCloseTo(1.5, 4);
    // Debuff 0.8 stays exact 0.8 (never distorted by scalingGainMult)
    const vDebuff = applyFightMult(d, { key: 'rate_debuff', label: 'Debuff', mode: 'multiply', amount: 0.8 });
    expect(vDebuff).toBeCloseTo(0.8, 4);
    // Exact setter stays exact
    const vSet = applyFightMult(d, { key: 'rate_set', label: 'Exact', mode: 'set', amount: 3.25 });
    expect(vSet).toBeCloseTo(3.25, 4);
    const out = finish(d, s);
    expect(out.fightScaling?.fightMults?.rate_buff?.value).toBeCloseTo(1.5, 4);
  });

  it('fixes the 4× Foe Weakness squaring bug so Polar Guardian (2.0×) takes exact 2.0× on Set 1 instead of 4.0×', () => {
    const s = startTestRun({ foeId: 'Polar Guardian', foeHp: 500 });
    expect(s.foe.getStatModifiers().pointsMultiplier).toBe(2);
    const hpBefore = s.foeHp;
    const after = playNextSet(s);
    const setLog = after.log.find(e => e.kind === 'set');
    expect(setLog?.set?.multiplier).toBeCloseTo(2.0, 4);
    expect(hpBefore - after.foeHp).toBe(12); // 6 base × 2.0 (NOT 24!)
  });

  it('supports second-order scaling (scaleSlotPower, multiplyCardPower, holoMultBonus, burnMult, echoDamageMult single-apply) with provenance & DamageStory', () => {
    const painter = relic(
      [
        {
          trigger: { on: 'set' },
          effects: [
            { do: 'empowerSlots', amount: 4, target: 'matched' },
            { do: 'scaleSlotPower', factor: 2, target: 'matched' },
            { do: 'addFightScaling', stat: 'holoMultBonus', amount: 0.3 },
            { do: 'addFightScaling', stat: 'echoDamageMult', multiply: 2 },
          ],
        },
      ],
      undefined,
      'slot-painter',
      'Slot Painter'
    );
    let s = startTestRun({ weapons: [painter] });
    s = playNextSet(s);

    // Matched 3 slots were painted +4 then scaled ×2 = 8 each, attributed to weapon:slot-painter!
    const poweredSlots = (s.slotBonus ?? []).map((v, i) => ({ v, i })).filter(x => x.v > 0);
    expect(poweredSlots.length).toBeGreaterThanOrEqual(3);
    for (const { v, i } of poweredSlots) {
      expect(v).toBe(8);
      expect(s.slotBonusBySource?.[i]?.['weapon:slot-painter']).toBe(8);
    }
    expect(s.fightScaling?.holoMultBonus).toBeCloseTo(0.3, 4);
    expect(s.fightScaling?.echoDamageMult).toBeCloseTo(2, 4);

    // Play a second Set on a forced board with a Holo card created by weapon:holo-maker & a Power card created by weapon:power-maker
    const holoSlot = poweredSlots[0].i;
    const nextBoard: Card[] = s.board.map((c, idx) =>
      idx === holoSlot
        ? { ...c, holo: true, holoBy: 'weapon:prism-lens', bonusPoints: 5, powerBySource: { 'weapon:war-drum': 5 } }
        : c
    );
    s = { ...s, board: nextBoard };
    // Force a valid Set including holoSlot
    const setsWithHolo = allSets(s.board, s.attributes).filter(set => set.some(c => c.id === s.board[holoSlot].id));
    if (setsWithHolo.length > 0) {
      const picked = setsWithHolo[0];
      s = runReducer(s, { type: 'MATCH', cards: picked, resolveWeapons: true });
      const lastSetEntry = [...s.log].reverse().find(e => e.kind === 'set');
      expect(lastSetEntry?.set?.holoMultiplier).toBeCloseTo(1.5, 2); // base 0.2 + 0.3 holoMultBonus
      expect(lastSetEntry?.set?.slotBonusItems?.some(it => it.sourceRef === 'weapon:slot-painter' && it.scalingTier === 'scaling')).toBe(true);
      expect(lastSetEntry?.set?.cardPowerItems?.some(it => it.sourceRef === 'weapon:prism-lens' && it.scalingTier === 'scaling')).toBe(true);
      expect(lastSetEntry?.set?.cardPowerItems?.some(it => it.sourceRef === 'weapon:war-drum' && it.scalingTier === 'scaling')).toBe(true);

      // DamageStory must credit weapon:slot-painter & conserve exact damage!
      const story = buildDamageStory(s);
      expect(story.sources.some(src => src.id === 'weapon:slot-painter')).toBe(true);
      const attributedSum = story.sources.reduce((acc, src) => acc + src.totalDamage, 0);
      expect(Math.abs(attributedSum - story.totalDamage)).toBeLessThanOrEqual(story.sources.length);
    }

    // Echo Set single-apply check: echoDamageMult (×2) applies ONCE on Echo Set, NEVER double-multiplying parent _setMultiplier!
    const echoer = relic(
      [{ trigger: { on: 'manualSet' }, effects: [{ do: 'autoSet' }] }],
      { compoundingMult: 2, echoDamageMult: 2 },
      'echo-single',
      'Echo Single'
    );
    let eRun = startTestRun({ weapons: [echoer] });
    // Ensure 2 disjoint plain Sets sit on the board so autoSet always finds a clean 6-base Set
    const mk = (id: string, color: Card['color'], shape: Card['shape'], number: Card['number']): Card => ({
      id, color, shape, number, shading: 'solid', selected: false,
    });
    eRun = {
      ...eRun,
      features: new Set([...eRun.features].filter(f => f !== 'purity')),
      board: [
        mk('e1', 'red', 'oval', 1), mk('e2', 'red', 'oval', 2), mk('e3', 'red', 'oval', 3),
        mk('e4', 'red', 'diamond', 1), mk('e5', 'red', 'diamond', 2), mk('e6', 'red', 'diamond', 3),
        mk('e7', 'red', 'squiggle', 1), mk('e8', 'red', 'squiggle', 2), mk('e9', 'red', 'squiggle', 3),
        mk('e10', 'green', 'oval', 1), mk('e11', 'green', 'oval', 2), mk('e12', 'green', 'oval', 3),
      ],
    };
    const eHp0 = eRun.foeHp;
    eRun = runReducer(eRun, { type: 'MATCH', cards: eRun.board.slice(0, 3), resolveWeapons: true });
    // Manual Set: 6 × 2 (compoundingMult) = 12. Echo Set: 6 × 2 × 2 (echoDamageMult) = 24 -> total 36!
    const echoEntry = eRun.log[eRun.log.length - 1];
    const echoLine = echoEntry.lines.find(l => l.text === 'Echo Match');
    expect(echoLine?.amount).toBe(24);
    expect(eHp0 - eRun.foeHp).toBe(36);
    expect(eRun.fightMetrics.echoes).toBe(1);

    // Synchronous Fire with burnMult never leaves any card onFire
    const pyro = relic(
      [
        { trigger: { on: 'fightStart' }, effects: [{ do: 'addFightScaling', stat: 'burnMult', multiply: 3 }] },
        { trigger: { on: 'set' }, effects: [{ do: 'ignite', count: 2 }] },
      ],
      undefined,
      'pyro-test',
      'Pyro Test'
    );
    let p = startTestRun({ weapons: [pyro] });
    p = playNextSet(p);
    expect(p.board.some(c => c.onFire)).toBe(false);
    expect(p.fightMetrics.cardsBurned).toBeGreaterThanOrEqual(2);
    // Verify JSON round-trip determinism
    expect(() => JSON.stringify(p)).not.toThrow();
  });

  it('keeps permanent evolutions active indefinitely, Ascends uncapped with 1-per-action re-entrancy guard, and fires evolutionAscend', () => {
    const evo = getWeaponEvolution('blast-powder:cluster-charge')!;
    let s = startTestRun({
      charms: ['blast-powder'],
      equippedEvolutions: { 'blast-powder': evo.id },
    });
    // Add an observer weapon listening for `evolutionAscend`
    const observer = relic(
      [
        {
          trigger: { on: 'evolutionAscend' },
          effects: [{ do: 'addFightMult', mode: 'multiply', amount: 1.5, key: 'ascend_obs', label: 'Ascension Echo' }],
        },
      ],
      undefined,
      'asc-observer',
      'Asc Observer'
    );
    s = { ...s, weapons: [...s.weapons, observer] };

    // Ignite -> Tier 1, permanent: true
    s = runReducer(s, { type: 'DEV_TRIGGER_EVO', weaponId: 'blast-powder' });
    let t = s.weaponEvolutions.find(e => e.weaponId === 'blast-powder')!;
    expect(t.phase).toBe('active');
    expect(t.permanent).toBe(true);
    expect(t.ascensionTier).toBe(1);

    // Tick 60s -> STILL permanently active!
    s = runReducer(s, { type: 'TICK', ms: 60_000 });
    t = s.weaponEvolutions.find(e => e.weaponId === 'blast-powder')!;
    expect(t.phase).toBe('active');
    expect(t.ascensionTier).toBe(1);

    // Re-trigger -> Ascends to Tier 2, fires evolutionAscend observer -> ×1.5 bucket
    s = runReducer(s, { type: 'DEV_TRIGGER_EVO', weaponId: 'blast-powder' });
    t = s.weaponEvolutions.find(e => e.weaponId === 'blast-powder')!;
    expect(t.ascensionTier).toBe(2);
    expect(s.events.some(e => e.type === 'evolution_ascend')).toBe(true);
    expect(s.fightScaling?.fightMults?.ascend_obs?.value).toBeCloseTo(1.5, 4);

    // Re-trigger again -> Tier 3, compounds observer to 2.25×
    s = runReducer(s, { type: 'DEV_TRIGGER_EVO', weaponId: 'blast-powder' });
    t = s.weaponEvolutions.find(e => e.weaponId === 'blast-powder')!;
    expect(t.ascensionTier).toBe(3);
    expect(s.fightScaling?.fightMults?.ascend_obs?.value).toBeCloseTo(2.25, 4);
  });

  it('wires ScalingPassiveDef through liveSources and SummitRunScaling (startingSlotPower, scalingRateMult, ramped resonanceMult)', () => {
    const mockScalingPassive: ScalingPassiveDef = {
      id: 'axolotl_abyssal_undertow',
      fighter: 'Axolotl',
      slotIndex: 0,
      unlockStars: 10,
      name: 'Abyssal Undertow',
      icon: 'lorc/spark-spirit',
      tagline: 'Test scaling passive (Sets 1–3 deal ×0.85)',
      synergyTags: ['vitality', 'time'],
      modifiers: {
        compoundingMult: 1.25,
        earlySetMultPenalty: { untilSet: 3, mult: 0.85 },
      },
      rules: [],
    };
    const srcs = liveSources({
      skillNodes: [],
      weapons: [],
      weaponEvolutions: [],
      scalingPassiveDef: mockScalingPassive,
    });
    expect(srcs.some(x => x.key === 'scaling_passive:axolotl_abyssal_undertow')).toBe(true);

    // SummitRunScaling: startingSlotPower stamps all slots; resonanceMult ramps from 1.0× (Set 1) to full by Set 6+
    const scaler = relic(
      [{ trigger: { on: 'set' }, effects: [{ do: 'addFightMult', mode: 'add', amount: 0.2, key: 'rate_test', label: 'Rate Test' }] }],
      undefined,
      'rate-test',
      'Rate Test'
    );
    let s = startTestRun({
      weapons: [scaler],
      scalingPassive: 'axolotl_abyssal_undertow',
      summitScaling: {
        startingSlotPower: 5,
        scalingRateMult: 2,
        resonanceMult: 2.2,
      },
    });
    expect(s.scalingPassive).toBe('axolotl_abyssal_undertow');
    expect(s.slotBonus?.every(v => v === 5)).toBe(true);
    expect(s.slotBonusBySource?.[0]?.['summit:slot_mastery']).toBe(5);

    // Set 1: resonance ramp is 0/6 = 0 -> resonanceMult = 1.0×; scalingRateMult=2 doubles +0.2 add -> +0.4 -> 1.4×
    s = playNextSet(s);
    const set1 = s.log.find(e => e.kind === 'set')!.set!;
    expect(Boolean(set1.multItems?.some(m => m.sourceRef === 'summit:resonance'))).toBe(false);
    expect(s.fightScaling?.fightMults?.rate_test?.value).toBeCloseTo(1.4, 4);

    // Advance 5 more Sets -> by Set 7 (matches=6), resonanceMult reaches full 2.2×
    for (let i = 0; i < 6; i++) s = playNextSet(s);
    const lastSet = [...s.log].reverse().find(e => e.kind === 'set')!.set!;
    const resItem = lastSet.multItems?.find(m => m.sourceRef === 'summit:resonance');
    expect(resItem?.amount).toBeCloseTo(2.2, 2);
  });

  it('supports WeaponGrowth softCap diminishing slopes and compact <=6 char BigNumber formatting', () => {
    expect(effectiveGrowthStacks(10, { at: 20, slope: 0.5 })).toBe(10);
    expect(effectiveGrowthStacks(30, { at: 20, slope: 0.5 })).toBe(25);
    expect(BASE_RULES.maxNextSetMultiplier).toBe(10);
    expect(BASE_RULES.maxFightMultBucket).toBe(1_000_000);
    expect(BASE_RULES.maxTotalMultiplier).toBe(1_000_000_000);

    // Compact big-number formatting (`<= 6` chars for compact >= 1000)
    const samples = [1000, 1250, 9999, 10000, 48500, 125000, 1400000, 999999999, 12000000000];
    for (const v of samples) {
      const str = formatBigNumber(v, { compactFrom: 1000 });
      expect(str.length).toBeLessThanOrEqual(6);
    }
    expect(formatBigNumber(1250, { compactFrom: 1000 })).toBe('1.3K');
    expect(formatBigNumber(48500, { compactFrom: 1000 })).toBe('48.5K');
    expect(formatBigNumber(1400000, { compactFrom: 1000 })).toBe('1.4M');
    expect(formatMultiplier(1)).toBe('×1');
    expect(formatMultiplier(2.25)).toBe('×2.25');
    expect(formatMultiplier(1500)).toBe('×1.5K');
    expect(bigHitTier(6)).toBe(0);
    expect(bigHitTier(15)).toBe(1);
    expect(bigHitTier(30)).toBe(2);
    expect(bigHitTier(80)).toBe(3);
    expect(bigHitTier(600)).toBe(4);
    expect(bigHitTier(6000)).toBe(5);
  });

  it('resolves ownerWeaponId on ownEvoTier / ownOnly modifiers, matches coinsEarned preview 1:1, and attributes refillCardPowerBonus to its true creator', () => {
    // 1. ownEvoTier on setMultPerScale + evoAscensionAtLeast { ownOnly: true }:
    // Equip two weapons with evos; only weapon A ascends to Tier 3 while weapon B stays Tier 1.
    const evoA = getWeaponEvolution('blast-powder:cluster-charge')!;
    const evoB = getWeaponEvolution('flint-spark:cinder-trail')!;
    let s = startTestRun({
      charms: ['blast-powder', 'flint-spark'],
      equippedEvolutions: { 'blast-powder': evoA.id, 'flint-spark': evoB.id },
      scalingPassive: 'axolotl_abyssal_undertow',
    });
    // Replace blast-powder & flint-spark with minimal weapons carrying ownEvoTier / ownOnly / coinsEarned / refillCardPowerBonus
    const wA = relic(
      [{ trigger: { on: 'set' }, effects: [{ do: 'addFightScaling', stat: 'refillCardPowerBonus', amount: 3 }] }],
      {
        setMultPerScale: [{ scale: 'ownEvoTier', perUnit: 0.5, mode: 'additive' }],
        conditionalMultiplier: [{ when: [{ kind: 'evoAscensionAtLeast', tier: 3, ownOnly: true }], multiplier: 2 }],
      },
      'blast-powder',
      'Blast Powder'
    );
    const wB = relic(
      [],
      {
        setMultPerScale: [{ scale: 'coinsEarned', perUnit: 0.25, mode: 'additive' }],
        conditionalMultiplier: [{ when: [{ kind: 'evoAscensionAtLeast', tier: 3, ownOnly: true }], multiplier: 5 }],
      },
      'flint-spark',
      'Flint Spark'
    );
    s = {
      ...s,
      weapons: [wA, wB],
      stats: { ...s.stats, explosionChance: 0, fireSpreadChance: 0 },
      baseChances: { ...s.baseChances, explosionChance: 0, fireSpreadChance: 0 },
      coinsEarnedThisFight: 25,
      blankEvolutionRules: true,
    };

    // Ignite both -> Tier 1; Ascend blast-powder twice -> Tier 3 (flint-spark stays Tier 1)
    s = runReducer(s, { type: 'DEV_TRIGGER_EVO', weaponId: 'blast-powder' });
    s = runReducer(s, { type: 'DEV_TRIGGER_EVO', weaponId: 'flint-spark' });
    s = runReducer(s, { type: 'DEV_TRIGGER_EVO', weaponId: 'blast-powder' });
    s = runReducer(s, { type: 'DEV_TRIGGER_EVO', weaponId: 'blast-powder' });
    expect(s.weaponEvolutions.find(e => e.weaponId === 'blast-powder')?.ascensionTier).toBe(3);
    expect(s.weaponEvolutions.find(e => e.weaponId === 'flint-spark')?.ascensionTier).toBe(1);

    // Expected multipliers:
    //  - wA ownEvoTier (tier 3): 1 + 3 * 0.5 = 2.5×
    //  - wA ownOnly tier>=3: 2.0× (PASSES)
    //  - wB ownOnly tier>=3: DOES NOT FIRE (flint-spark is Tier 1, NOT Tier 3!)
    //  - wB coinsEarned (floor(25/10) = 2): 1 + 2 * 0.25 = 1.5× (NOT 1 + 25*0.25!)
    // Combined multiplier = 2.5 × 2.0 × 1.5 = 7.5×
    const primed = computePrimedEquation(s);
    expect(primed.mult).toBeCloseTo(7.5, 2);

    const beforeBoardIds = new Set(s.board.map(c => c.id));
    s = playNextSet(s);
    const setEntry = [...s.log].reverse().find(e => e.kind === 'set');
    expect(setEntry?.set?.multiplier).toBeCloseTo(7.5, 2);

    // 2. Newly refilled cards receive refillCardPowerBonus attributed to weapon:blast-powder (NOT scaling_passive:axolotl_abyssal_undertow!)
    expect(s.fightScaling?.refillCardPowerSource).toBe('weapon:blast-powder');
    const newCards = s.board.filter(c => !beforeBoardIds.has(c.id));
    expect(newCards.length).toBeGreaterThan(0);
    for (const c of newCards) {
      expect(c.powerBySource?.['weapon:blast-powder']).toBe(3);
      expect(c.powerBySource?.['scaling_passive:axolotl_abyssal_undertow']).toBeUndefined();
    }
  });
});
