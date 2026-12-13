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
import type { AdventureWeapon, FeatureFlag, LevelDef, RunState } from '@/adventure/types';
import type { Modifiers, Rule } from '@/adventure/rules/types';
import { liveSources } from '@/adventure/engine/sources';
import { bigHitTier, formatBigNumber, formatMultiplier } from '@/utils/bigNumber';

const ALL_FEATURES = new Set<FeatureFlag>(['hearts', 'gear', 'hints', 'coins', 'rainbow', 'purity', 'evolutions']);

const dummyLevel = (foeHp = 5000, foeEnemy?: string): LevelDef => {
  const base = getLevel('2-1');
  return {
    ...base, id: 'test-exp',
    foes: [{ enemy: foeEnemy ?? 'Training Dummy', name: foeEnemy ?? 'Training Dummy', hp: foeHp }],
    rules: { ...base.rules, attributes: ['color', 'shape', 'number'], boardSize: 12, timer: undefined, moves: undefined, startingHints: 3, sandbox: false },
  };
};

const relic = (rules: Rule[], modifiers?: Modifiers, id = 'test-relic', name = 'Test Relic'): AdventureWeapon =>
  ({ id, name, icon: 'lorc/crossed-swords', description: 'Test weapon', shortDescription: 'Test weapon', level: 1, rarity: 'common', price: 10, effects: {}, rules, modifiers });

const startTestRun = (opts?: { weapons?: AdventureWeapon[]; foeId?: string; foeHp?: number; seed?: number; summitScaling?: RunState['summitScaling']; charms?: string[]; equippedEvolutions?: Record<string, string> }): RunState => {
  const save = { ...createNewSave(), selectedFighter: 'Axolotl' as const, armory: opts?.charms ?? [], charms: opts?.charms ?? [], unlockedWeaponEvolutions: Object.values(opts?.equippedEvolutions ?? {}), equippedEvolutions: opts?.equippedEvolutions ?? {} };
  let run = createRun(dummyLevel(opts?.foeHp ?? 5000, opts?.foeId), save, { seed: opts?.seed ?? 17, features: ALL_FEATURES, overrides: { disablePassives: true, ...(opts?.summitScaling ? { summitScaling: opts.summitScaling } : {}) } });
  return opts?.weapons ? { ...run, weapons: opts.weapons } : run;
};

const playNextSet = (s: RunState): RunState => {
  const sets = allSets(s.board, s.attributes);
  if (sets.length === 0) throw new Error('No valid Set on board');
  const picked = sets[0];
  return runReducer(runReducer(s, { type: 'MATCH', cards: picked, resolveWeapons: true }), { type: 'REPLACE', ids: picked.map(c => c.id) });
};

describe('Exponential Scaling & Big Number Engine Foundation', () => {
  it('compounds distinct fightMult buckets multiplicatively (∏), respects scalingGainMult excess-only rule, and syncs MultiplierIgnition', () => {
    const wA = relic([{ trigger: { on: 'set' }, effects: [{ do: 'addFightMult', mode: 'multiply', amount: 1.5, key: 'bucket_a', label: 'Engine A' }] }], undefined, 'engine-a', 'Engine A');
    const wB = relic([{ trigger: { on: 'set' }, effects: [{ do: 'addFightMult', mode: 'add', amount: 0.5, key: 'bucket_b', label: 'Engine B' }] }], undefined, 'engine-b', 'Engine B');
    let s = playNextSet(startTestRun({ weapons: [wA, wB] }));
    expect(s.fightScaling?.fightMults?.bucket_a?.value).toBeCloseTo(1.5, 4);
    expect(s.fightScaling?.fightMults?.bucket_b?.value).toBeCloseTo(1.5, 4);
    expect(totalCompoundingFightMult(s)).toBeCloseTo(2.25, 4);
    expect(computePrimedEquation(s).mult).toBeCloseTo(2.25, 2);

    const hpBefore2 = s.foeHp;
    s = playNextSet(s);
    expect(hpBefore2 - s.foeHp).toBe(14);
    expect(s.lastSetIgnition).toBeTruthy();
    const bd2 = buildBalatroBreakdown(s.lastSetIgnition!);
    expect(bd2.finalMult).toBeCloseTo(2.25, 2);
    expect(bd2.finalTotal).toBe(14);
    expect(s.fightScaling?.fightMults?.bucket_a?.value).toBeCloseTo(2.25, 4);
    expect(s.fightScaling?.fightMults?.bucket_b?.value).toBeCloseTo(2.0, 4);

    const d = begin(s, { autoSet: () => false, burnPending: () => 0 });
    d.fightScaling = { ...(d.fightScaling ?? {}), scalingGainMult: 2 };
    expect(applyFightMult(d, { key: 'rate_buff', label: 'Rate Buff', mode: 'multiply', amount: 1.25 })).toBeCloseTo(1.5, 4);
    expect(applyFightMult(d, { key: 'rate_debuff', label: 'Debuff', mode: 'multiply', amount: 0.8 })).toBeCloseTo(0.8, 4);
    expect(applyFightMult(d, { key: 'rate_set', label: 'Exact', mode: 'set', amount: 3.25 })).toBeCloseTo(3.25, 4);
    expect(finish(d, s).fightScaling?.fightMults?.rate_buff?.value).toBeCloseTo(1.5, 4);
  });

  it('fixes the 4× Foe Weakness squaring bug so Polar Guardian (2.0×) takes exact 2.0× on Set 1 instead of 4.0×', () => {
    const s = startTestRun({ foeId: 'Polar Guardian', foeHp: 500 });
    expect(s.foe.getStatModifiers().pointsMultiplier).toBe(2);
    const after = playNextSet(s);
    expect(after.log.find(e => e.kind === 'set')?.set?.multiplier).toBeCloseTo(2.0, 4);
    expect(s.foeHp - after.foeHp).toBe(12);
  });

  it('supports second-order scaling (scaleSlotPower, multiplyCardPower, holoMultBonus, burnMult, echoDamageMult single-apply) with provenance & DamageStory', () => {
    const painter = relic([{
      trigger: { on: 'set' },
      effects: [
        { do: 'empowerSlots', amount: 4, target: 'matched' },
        { do: 'scaleSlotPower', factor: 2, target: 'matched' },
        { do: 'addFightScaling', stat: 'holoMultBonus', amount: 0.3 },
        { do: 'addFightScaling', stat: 'echoDamageMult', multiply: 2 },
      ],
    }], undefined, 'slot-painter', 'Slot Painter');
    let s = playNextSet(startTestRun({ weapons: [painter] }));

    const poweredSlots = (s.slotBonus ?? []).map((v, i) => ({ v, i })).filter(x => x.v > 0);
    expect(poweredSlots.length).toBeGreaterThanOrEqual(3);
    for (const { v, i } of poweredSlots) expect([v, s.slotBonusBySource?.[i]?.['weapon:slot-painter']]).toEqual([8, 8]);
    expect(s.fightScaling?.holoMultBonus).toBeCloseTo(0.3, 4);
    expect(s.fightScaling?.echoDamageMult).toBeCloseTo(2, 4);

    const holoSlot = poweredSlots[0].i;
    s = { ...s, board: s.board.map((c, idx) => (idx === holoSlot ? { ...c, holo: true, holoBy: 'weapon:prism-lens', bonusPoints: 5, powerBySource: { 'weapon:war-drum': 5 } } : c)) };
    const setsWithHolo = allSets(s.board, s.attributes).filter(set => set.some(c => c.id === s.board[holoSlot].id));
    if (setsWithHolo.length > 0) {
      s = runReducer(s, { type: 'MATCH', cards: setsWithHolo[0], resolveWeapons: true });
      const lastSet = [...s.log].reverse().find(e => e.kind === 'set')?.set;
      expect(lastSet?.holoMultiplier).toBeCloseTo(1.5, 2);
      expect(lastSet?.slotBonusItems?.some(it => it.sourceRef === 'weapon:slot-painter' && it.scalingTier === 'scaling')).toBe(true);
      expect(lastSet?.cardPowerItems?.some(it => it.sourceRef === 'weapon:prism-lens' && it.scalingTier === 'scaling')).toBe(true);
      expect(lastSet?.cardPowerItems?.some(it => it.sourceRef === 'weapon:war-drum' && it.scalingTier === 'scaling')).toBe(true);
      const story = buildDamageStory(s);
      expect(story.sources.some(src => src.id === 'weapon:slot-painter')).toBe(true);
      expect(Math.abs(story.sources.reduce((a, src) => a + src.totalDamage, 0) - story.totalDamage)).toBeLessThanOrEqual(story.sources.length);
    }

    const mk = (id: string, color: Card['color'], shape: Card['shape'], number: Card['number']): Card => ({ id, color, shape, number, shading: 'solid', selected: false });
    let eRun = startTestRun({ weapons: [relic([{ trigger: { on: 'manualSet' }, effects: [{ do: 'autoSet' }] }], { compoundingMult: 2, echoDamageMult: 2 }, 'echo-single', 'Echo Single')] });
    eRun = {
      ...eRun, features: new Set([...eRun.features].filter(f => f !== 'purity')),
      board: [
        mk('e1', 'red', 'oval', 1), mk('e2', 'red', 'oval', 2), mk('e3', 'red', 'oval', 3),
        mk('e4', 'red', 'diamond', 1), mk('e5', 'red', 'diamond', 2), mk('e6', 'red', 'diamond', 3),
        mk('e7', 'red', 'squiggle', 1), mk('e8', 'red', 'squiggle', 2), mk('e9', 'red', 'squiggle', 3),
        mk('e10', 'green', 'oval', 1), mk('e11', 'green', 'oval', 2), mk('e12', 'green', 'oval', 3),
      ],
    };
    const eHp0 = eRun.foeHp;
    eRun = runReducer(eRun, { type: 'MATCH', cards: eRun.board.slice(0, 3), resolveWeapons: true });
    expect([eRun.log[eRun.log.length - 1].lines.find(l => l.text === 'Echo Match')?.amount, eHp0 - eRun.foeHp, eRun.fightMetrics.echoes]).toEqual([24, 36, 1]);

    const pyro = relic([{ trigger: { on: 'fightStart' }, effects: [{ do: 'addFightScaling', stat: 'burnMult', multiply: 3 }] }, { trigger: { on: 'set' }, effects: [{ do: 'ignite', count: 2 }] }], undefined, 'pyro-test', 'Pyro Test');
    const p = playNextSet(startTestRun({ weapons: [pyro] }));
    expect(p.board.some(c => c.onFire)).toBe(false);
    expect(p.fightMetrics.cardsBurned).toBeGreaterThanOrEqual(2);
    expect(() => JSON.stringify(p)).not.toThrow();
  });

  it('keeps permanent evolutions active indefinitely, Ascends uncapped with 1-per-action re-entrancy guard, and fires evolutionAscend', () => {
    const evo = getWeaponEvolution('blast-powder:cluster-charge')!;
    let s = startTestRun({ charms: ['blast-powder'], equippedEvolutions: { 'blast-powder': evo.id } });
    s = { ...s, weapons: [...s.weapons, relic([{ trigger: { on: 'evolutionAscend' }, effects: [{ do: 'addFightMult', mode: 'multiply', amount: 1.5, key: 'ascend_obs', label: 'Ascension Echo' }] }], undefined, 'asc-observer', 'Asc Observer')] };
    const track = (r: RunState) => r.weaponEvolutions.find(e => e.weaponId === 'blast-powder')!;

    s = runReducer(s, { type: 'DEV_TRIGGER_EVO', weaponId: 'blast-powder' });
    expect([track(s).phase, track(s).permanent, track(s).ascensionTier]).toEqual(['active', true, 1]);
    s = runReducer(s, { type: 'TICK', ms: 60_000 });
    expect([track(s).phase, track(s).ascensionTier]).toEqual(['active', 1]);
    s = runReducer(s, { type: 'DEV_TRIGGER_EVO', weaponId: 'blast-powder' });
    expect(track(s).ascensionTier).toBe(2);
    expect(s.events.some(e => e.type === 'evolution_ascend')).toBe(true);
    expect(s.fightScaling?.fightMults?.ascend_obs?.value).toBeCloseTo(1.5, 4);
    s = runReducer(s, { type: 'DEV_TRIGGER_EVO', weaponId: 'blast-powder' });
    expect(track(s).ascensionTier).toBe(3);
    expect(s.fightScaling?.fightMults?.ascend_obs?.value).toBeCloseTo(2.25, 4);
  });

  it('wires weapon liveSources and SummitRunScaling (startingSlotPower, scalingRateMult, ramped resonanceMult)', () => {
    const scaler = relic([{ trigger: { on: 'set' }, effects: [{ do: 'addFightMult', mode: 'add', amount: 0.2, key: 'rate_test', label: 'Rate Test' }] }], undefined, 'rate-test', 'Rate Test');
    expect(liveSources({ weapons: [scaler], weaponEvolutions: [] }).some(x => x.key === 'w0:rate-test')).toBe(true);

    let s = startTestRun({ weapons: [scaler], summitScaling: { startingSlotPower: 5, scalingRateMult: 2, resonanceMult: 2.2 } });
    expect(s.slotBonus?.every(v => v === 5)).toBe(true);
    expect(s.slotBonusBySource?.[0]?.['summit:slot_mastery']).toBe(5);
    s = playNextSet(s);
    expect(Boolean(s.log.find(e => e.kind === 'set')!.set!.multItems?.some(m => m.sourceRef === 'summit:resonance'))).toBe(false);
    expect(s.fightScaling?.fightMults?.rate_test?.value).toBeCloseTo(1.4, 4);
    for (let i = 0; i < 6; i++) s = playNextSet(s);
    expect([...s.log].reverse().find(e => e.kind === 'set')!.set!.multItems?.find(m => m.sourceRef === 'summit:resonance')?.amount).toBeCloseTo(2.2, 2);
  });

  it('supports WeaponGrowth softCap diminishing slopes and compact <=6 char BigNumber formatting', () => {
    expect([effectiveGrowthStacks(10, { at: 20, slope: 0.5 }), effectiveGrowthStacks(30, { at: 20, slope: 0.5 })]).toEqual([10, 25]);
    expect([BASE_RULES.maxNextSetMultiplier, BASE_RULES.maxFightMultBucket, BASE_RULES.maxTotalMultiplier]).toEqual([10, 1_000_000, 1_000_000_000]);
    for (const v of [1000, 1250, 9999, 10000, 48500, 125000, 1400000, 999999999, 12000000000]) {
      expect(formatBigNumber(v, { compactFrom: 1000 }).length).toBeLessThanOrEqual(6);
    }
    expect([formatBigNumber(1250, { compactFrom: 1000 }), formatBigNumber(48500, { compactFrom: 1000 }), formatBigNumber(1400000, { compactFrom: 1000 })]).toEqual(['1.3K', '48.5K', '1.4M']);
    expect([formatMultiplier(1), formatMultiplier(2.25), formatMultiplier(1500)]).toEqual(['×1', '×2.25', '×1.5K']);
    expect([6, 15, 30, 80, 600, 6000].map(bigHitTier)).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it('resolves ownerWeaponId on ownEvoTier / ownOnly modifiers, matches coinsEarned preview 1:1, and attributes refillCardPowerBonus to its true creator', () => {
    const evoA = getWeaponEvolution('blast-powder:cluster-charge')!, evoB = getWeaponEvolution('flint-spark:cinder-trail')!;
    let s = startTestRun({ charms: ['blast-powder', 'flint-spark'], equippedEvolutions: { 'blast-powder': evoA.id, 'flint-spark': evoB.id } });
    const wA = relic([{ trigger: { on: 'set' }, effects: [{ do: 'addFightScaling', stat: 'refillCardPowerBonus', amount: 3 }] }], { setMultPerScale: [{ scale: 'ownEvoTier', perUnit: 0.5, mode: 'additive' }], conditionalMultiplier: [{ when: [{ kind: 'evoAscensionAtLeast', tier: 3, ownOnly: true }], multiplier: 2 }] }, 'blast-powder', 'Blast Powder');
    const wB = relic([], { setMultPerScale: [{ scale: 'coinsEarned', perUnit: 0.25, mode: 'additive' }], conditionalMultiplier: [{ when: [{ kind: 'evoAscensionAtLeast', tier: 3, ownOnly: true }], multiplier: 5 }] }, 'flint-spark', 'Flint Spark');
    s = { ...s, weapons: [wA, wB], stats: { ...s.stats, explosionChance: 0, fireSpreadChance: 0 }, baseChances: { ...s.baseChances, explosionChance: 0, fireSpreadChance: 0 }, coinsEarnedThisFight: 25, blankEvolutionRules: true };
    for (const weaponId of ['blast-powder', 'flint-spark', 'blast-powder', 'blast-powder']) s = runReducer(s, { type: 'DEV_TRIGGER_EVO', weaponId });
    expect([s.weaponEvolutions.find(e => e.weaponId === 'blast-powder')?.ascensionTier, s.weaponEvolutions.find(e => e.weaponId === 'flint-spark')?.ascensionTier]).toEqual([3, 1]);
    expect(computePrimedEquation(s).mult).toBeCloseTo(7.5, 2);

    const beforeBoardIds = new Set(s.board.map(c => c.id));
    s = playNextSet(s);
    expect([...s.log].reverse().find(e => e.kind === 'set')?.set?.multiplier).toBeCloseTo(7.5, 2);
    expect(s.fightScaling?.refillCardPowerSource).toBe('weapon:blast-powder');
    const newCards = s.board.filter(c => !beforeBoardIds.has(c.id));
    expect(newCards.length).toBeGreaterThan(0);
    for (const c of newCards) expect(c.powerBySource?.['weapon:blast-powder']).toBe(3);
  });
});
