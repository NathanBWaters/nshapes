/** Seeded counterfactual balance lab for Armory weapons, evolutions, pairs, and 3-minute endgame scaling. */
import type { AdventureSave, EvolutionCondition, LevelDef } from '../types';
import type { Rule } from '../rules/types';
import { BOTS, simulateRun } from '../engine/bot';
import { fixUnderstudyOrder } from '../engine/botBuilds';
import { createRng } from '../engine/rng';
import type { RunOverrides } from '../engine/run';
import { defaultEvolutionForWeapon, WEAPON_EVOLUTIONS } from '../data/evolutions';
import { MAX_WEAPON_LEVEL } from '../data/weaponStats';
import { weaponLevelsInWorld } from '../weaponLevels';
import { makeDummyLevel, makeGearFields, makePureBenchSave, scanSetDamage, windowDpm } from './simUtils';
import { addCounts, mean, median, seedOf, stdDev, sumVals } from './stats';
import { isPartnerWeapon, PARTNER_WEAPONS, type Tier } from './targets';

export { makeGearFields as gearAt, mean, median };

export type BenchId = 'early' | 'mid' | 'late' | 'campaign';
export interface Bench { id: BenchId; label: string; level: LevelDef; save: AdventureSave }
export interface Sample {
  damage: number[]; events: number[]; evolutions: number[]; weaponEvolutions: Record<string, number>[];
  baseDamageShare: number; synergyDamage: number; synergyScore: number; survival: number;
  ruleFirings: Record<string, number>; ruleZeroOps: Record<string, number>;
}
export interface Lift { ratio: number; dead: number; swing: number; events: number; survival: number }
export interface EvolutionLift extends Lift {
  id: string; weaponId: string; variantIndex: 0 | 1 | 2; conditionType: EvolutionCondition['kind'];
  triggersPerFight: number; ruleLift: number; ruleFirings: number; deadRules: string[]; baseDamageShare: number;
}
export interface EndgamePace {
  total: number; end: number; start: number; synergyScore: number; baseDamageShare: number; evosTriggered: number; survival: number;
}

const PARTNER_ANCHOR_WEAPON = 'blast-powder';
const PARTNER_ANCHOR_EVO = 'blast-powder:cluster-charge';
let cached: Record<BenchId, Bench> | null = null;

/** Four stages: early (3T Lv1), mid (4T Lv3), late (5T Lv5 tuned), and campaign (3T Shading Surge, Lv1–2). */
export const benches = (): Record<BenchId, Bench> => (cached ??= {
  early: { id: 'early', label: '3 traits, level-1 gear (pre-evolution World 1)', level: makeDummyLevel('2-6', { timer: 120, hearts: 3, traits: 3 }), save: makePureBenchSave(1, false, 3) },
  mid: { id: 'mid', label: '4 traits, level-3 gear (4–5 slots)', level: makeDummyLevel('3-5', { timer: 150, hearts: 4, traits: 4 }), save: makePureBenchSave(3, false, 5) },
  late: { id: 'late', label: '5 traits, level-5 tuned gear (5–6 slots)', level: makeDummyLevel('4-4', { timer: 180, hearts: 5, traits: 5 }), save: makePureBenchSave(MAX_WEAPON_LEVEL, true, 6) },
  campaign: {
    id: 'campaign', label: '3 traits + Shading Surge (15 cards), realistic Lv 1–2 gear',
    level: makeDummyLevel('4-4', { timer: 150, hearts: 5, traits: 3, shadingSurge: true, boardSize: 15 }),
    save: makePureBenchSave(id => Math.min(2, weaponLevelsInWorld(id)), false, 5),
  },
});

export const play = (
  bench: Bench, charms: readonly string[], tier: Tier, runs: number, over: Partial<AdventureSave> = {}, overrides?: RunOverrides
): Sample => {
  const save: AdventureSave = { ...bench.save, ...over, charms: [...charms] };
  const out: Sample = {
    damage: [], events: [], evolutions: [], weaponEvolutions: [],
    baseDamageShare: 1, synergyDamage: 0, synergyScore: 0, survival: 1, ruleFirings: {}, ruleZeroOps: {},
  };
  let survived = 0, baseDmg = 0, setDmg = 0, synDmg = 0, synScore = 0;

  for (let i = 0; i < runs; i++) {
    const { state } = simulateRun(bench.level, save, BOTS[tier], seedOf(i), undefined, {
      skipPicks: true, trackRuleFirings: true, ...(overrides ? { overrides } : {}),
    });
    out.damage.push(state.totalDamage);
    out.events.push(state.log.reduce((n, e) => n + e.lines.length, 0));
    out.evolutions.push(state.evolutionsTriggered);
    out.weaponEvolutions.push({ ...(state.fightMetrics?.weaponEvos ?? {}) });
    if (state.endReason !== 'hearts') survived += 1;
    addCounts(out.ruleFirings, state.ruleFirings);
    addCounts(out.ruleZeroOps, state.ruleZeroOps);
    const d = scanSetDamage(state.log);
    baseDmg += d.baseDmg; setDmg += d.setDmg; synDmg += d.synergyDmg;
    synScore += sumVals(state.synergy);
  }
  out.survival = runs > 0 ? survived / runs : 1;
  out.baseDamageShare = setDmg > 0 ? baseDmg / setDmg : 1;
  out.synergyDamage = runs > 0 ? synDmg / runs : 0;
  out.synergyScore = runs > 0 ? synScore / runs : 0;
  return out;
};

export const isDummyUnreachableRule = (rule: Rule): boolean =>
  rule.trigger.on === 'hurt' || rule.trigger.on === 'trapDefused' || rule.trigger.on === 'parry' || !!rule.when?.some(c => c.kind === 'heartsAtMost');

export const effectiveRuleFirings = (firings: Readonly<Record<string, number>>, zeroOps: Readonly<Record<string, number>>, key: string): number =>
  Math.max(0, (firings[key] ?? 0) - (zeroOps[key] ?? 0));

export const lift = (withIt: Sample, without: Sample): Lift => ({
  ratio: mean(withIt.damage) / Math.max(1, mean(without.damage)),
  dead: mean(withIt.damage.map((d, i) => (d === without.damage[i] && withIt.events[i] === without.events[i] ? 1 : 0))),
  swing: stdDev(withIt.damage.map((d, i) => d / Math.max(1, without.damage[i]))),
  events: mean(withIt.events) - mean(without.events),
  survival: withIt.survival,
});

export const soloSample = (bench: Bench, id: string, tier: Tier, runs: number, none: Sample = play(bench, [], tier, runs)) => {
  const sample = play(bench, [id], tier, runs);
  return { lift: lift(sample, none), sample };
};

export const solo = (bench: Bench, id: string, tier: Tier, runs: number, none: Sample = play(bench, [], tier, runs)): Lift =>
  soloSample(bench, id, tier, runs, none).lift;

export const randomBuilds = (armory: readonly string[], size: number, count: number, seed = 99): string[][] => {
  const rng = createRng(seed);
  return Array.from({ length: count }, () => fixUnderstudyOrder(rng.shuffle([...armory]).slice(0, size)));
};

export const inBuild = (bench: Bench, id: string, tier: Tier, runs: number, others: readonly string[], size: number, count: number): Lift => {
  const rng = createRng(id.length * 131 + id.charCodeAt(0));
  const lifts = Array.from({ length: count }, () => {
    const rest = fixUnderstudyOrder(rng.shuffle(others.filter(o => o !== id)).slice(0, size - 1));
    const build = [...rest.slice(0, 1), id, ...rest.slice(1)];
    const over: Partial<AdventureSave> = id === 'encore-mask'
      ? (() => {
          const defs = rest.map(w => [w, defaultEvolutionForWeapon(w)?.id] as const).filter((p): p is [string, string] => !!p[1]);
          return { unlockedWeaponEvolutions: defs.map(([, e]) => e), equippedEvolutions: Object.fromEntries(defs) };
        })()
      : {};
    return lift(play(bench, build, tier, runs, over), play(bench, rest, tier, runs, over));
  });
  return {
    ratio: mean(lifts.map(l => l.ratio)), dead: mean(lifts.map(l => l.dead)), swing: mean(lifts.map(l => l.swing)),
    events: mean(lifts.map(l => l.events)), survival: mean(lifts.map(l => l.survival)),
  };
};

export const normalizeWeaponPair = (a: string, b: string): [string, string] => (isPartnerWeapon(a) ? [b, a] : [a, b]);

export const evolutionLifts = (bench: Bench, tier: Tier, runs: number, only?: readonly string[]): EvolutionLift[] => {
  const targets = only ? WEAPON_EVOLUTIONS.filter(e => only.includes(e.id)) : WEAPON_EVOLUTIONS;
  const offCache = new Map<string, Sample>();

  return targets.map(evo => {
    const needsAllyEvo = PARTNER_WEAPONS.includes(evo.weaponId) || (evo.condition.kind === 'resource_action' && evo.condition.action === 'any_evolution_started');
    const needsAllyWep = needsAllyEvo || (evo.condition.kind === 'resource_action' && evo.condition.action === 'double_triggered');
    const useAnchor = needsAllyWep && evo.weaponId !== PARTNER_ANCHOR_WEAPON;
    const withAnchorEvo = needsAllyEvo && useAnchor;
    const charms = useAnchor ? [PARTNER_ANCHOR_WEAPON, evo.weaponId] : [evo.weaponId];
    const onSave: Partial<AdventureSave> = {
      unlockedWeaponEvolutions: withAnchorEvo ? [PARTNER_ANCHOR_EVO, evo.id] : [evo.id],
      equippedEvolutions: withAnchorEvo ? { [PARTNER_ANCHOR_WEAPON]: PARTNER_ANCHOR_EVO, [evo.weaponId]: evo.id } : { [evo.weaponId]: evo.id },
    };
    const offSave: Partial<AdventureSave> = withAnchorEvo
      ? { unlockedWeaponEvolutions: [PARTNER_ANCHOR_EVO], equippedEvolutions: { [PARTNER_ANCHOR_WEAPON]: PARTNER_ANCHOR_EVO } }
      : { unlockedWeaponEvolutions: [], equippedEvolutions: {} };

    const offKey = `${charms.join('|')}:${withAnchorEvo ? '1' : '0'}`;
    let off = offCache.get(offKey);
    if (!off) { off = play(bench, charms, tier, runs, offSave); offCache.set(offKey, off); }
    const on = play(bench, charms, tier, runs, onSave);
    const shell = play(bench, charms, tier, runs, onSave, { blankEvolutionRules: true });

    let totalEffective = 0;
    const deadRules: string[] = [];
    (evo.source.rules ?? []).forEach((rule, idx) => {
      const key = `evo:${evo.id}#${idx}`;
      const eff = effectiveRuleFirings(on.ruleFirings, on.ruleZeroOps, key);
      totalEffective += eff;
      if (eff <= 0 && !isDummyUnreachableRule(rule)) deadRules.push(key);
    });

    return {
      id: evo.id, weaponId: evo.weaponId, variantIndex: evo.slotIndex, conditionType: evo.condition.kind,
      triggersPerFight: mean(on.weaponEvolutions.map(m => m[evo.weaponId] ?? 0)),
      ...lift(on, off),
      ruleLift: mean(on.damage) / Math.max(1, mean(shell.damage)),
      ruleFirings: runs > 0 ? totalEffective / runs : 0,
      deadRules, baseDamageShare: on.baseDamageShare,
    };
  });
};

export const synergy = (bench: Bench, a: string, b: string, tier: Tier, runs: number, none: Sample = play(bench, [], tier, runs)): number => {
  const base = mean(none.damage);
  const gainA = mean(play(bench, [a], tier, runs).damage) - base;
  const gainB = mean(play(bench, [b], tier, runs).damage) - base;
  return (mean(play(bench, normalizeWeaponPair(a, b), tier, runs).damage) - base) / Math.max(1, gainA + gainB);
};

export const SCALE_FIGHT_MS = 180000;
export const SCALE_WINDOW_MS = 30000;
export const scaleBench = (): { level: LevelDef; save: AdventureSave } => { const { level, save } = benches().late; return { level, save }; };

export const endgamePace = (save: AdventureSave, runs: number, tier: Tier = 'average', level: LevelDef = scaleBench().level): EndgamePace => {
  let total = 0, end = 0, start = 0, synergyScore = 0, evos = 0, survived = 0, baseDmg = 0, setDmg = 0;
  for (let i = 0; i < runs; i++) {
    const { state } = simulateRun(level, save, BOTS[tier], seedOf(i), undefined, { skipPicks: true });
    const w = windowDpm(state.log, state.elapsedMs, SCALE_WINDOW_MS);
    total += state.totalDamage; start += w.start; end += w.end;
    synergyScore += sumVals(state.synergy);
    evos += state.evolutionsTriggered;
    if (state.endReason !== 'hearts') survived += 1;
    const d = scanSetDamage(state.log);
    baseDmg += d.baseDmg; setDmg += d.setDmg;
  }
  const d = Math.max(1, runs);
  return { total: total / d, end: end / d, start: start / d, synergyScore: synergyScore / d, baseDamageShare: setDmg > 0 ? baseDmg / setDmg : 1, evosTriggered: evos / d, survival: survived / d };
};
