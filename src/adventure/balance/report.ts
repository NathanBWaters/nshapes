/** Armory & per-weapon evolution balance report, target verdicts, snapshot diffs, and markdown renderer. */
import { ALL_ARMORY_WEAPON_IDS, getArmoryWeapon, weaponRuleSource } from '../data/armory';
import { weaponRole, type WeaponRole } from '../data/weaponRoles';
import { benches, effectiveRuleFirings, evolutionLifts, inBuild, isDummyUnreachableRule, mean, median, play, soloSample, type BenchId, type EvolutionLift, type Lift, type Sample } from './lab';
import { mdTable, pct, preX } from './md';
import { addCounts } from './stats';
import { BALANCE_TARGETS as T, PARTNER_WEAPONS, TIERS, type Tier } from './targets';

export type VerdictKind =
  | 'overpowered' | 'underpowered' | 'passenger' | 'no-slot-value'
  | 'weak-evolution' | 'empty-evolution' | 'runaway-evolution' | 'rare-evolution' | 'dead-rule';
export interface Verdict { kind: VerdictKind; id: string; detail: string }
export interface WeaponReport {
  id: string; name: string; role: WeaponRole; stage: Record<BenchId, Lift>; tier: Record<Tier, number>;
  inBuild: Lift; baseDamageShare: number; synergyDamage: number; deadRules: string[];
}
export interface BalanceReport {
  runs: number; weapons: WeaponReport[]; evolutions: EvolutionLift[]; verdicts: Verdict[];
  summary: { viablePool: number; topPicks: string[]; soloEarlyMean: number; evoLiftMedian: number; evoRuleLiftMedian: number; meanBaseDamageShare: number };
}
export interface ReportOptions { runs: number; builds: number; buildSize: number; evolutions?: boolean; recipes?: boolean; only?: readonly string[] }
export type Snapshot = Record<string, number>;

const SLOT_LABELS = ['A', 'B', 'C'] as const;
const skewOf = (w: WeaponReport) => (w.tier.expert - 1) / Math.max(0.05, w.tier.novice - 1);
const audience = (w: WeaponReport) =>
  w.tier.average <= 1.1 ? '' : skewOf(w) < T.audienceEven[0] ? 'novice' : skewOf(w) > T.audienceEven[1] ? 'expert' : 'everyone';

export const measure = (opts: ReportOptions): Pick<BalanceReport, 'runs' | 'weapons' | 'evolutions'> => {
  const b = benches();
  const armory = [...ALL_ARMORY_WEAPON_IDS];
  const nonPartner = armory.filter(id => !PARTNER_WEAPONS.includes(id));
  const none = {
    early: play(b.early, [], 'average', opts.runs), mid: play(b.mid, [], 'average', opts.runs),
    campaign: play(b.campaign, [], 'average', opts.runs),
    late: Object.fromEntries(TIERS.map(t => [t, play(b.late, [], t, opts.runs)])) as Record<Tier, Sample>,
  };

  const weapons = (opts.only ?? armory).map((id): WeaponReport => {
    const early = soloSample(b.early, id, 'average', opts.runs, none.early);
    const mid = soloSample(b.mid, id, 'average', opts.runs, none.mid);
    const campaign = soloSample(b.campaign, id, 'average', opts.runs, none.campaign);
    const late = Object.fromEntries(TIERS.map(t => [t, soloSample(b.late, id, t, opts.runs, none.late[t])])) as Record<Tier, { lift: Lift; sample: Sample }>;

    const firings: Record<string, number> = {}, zeroOps: Record<string, number> = {};
    for (const s of [early.sample, mid.sample, campaign.sample, late.novice.sample, late.average.sample, late.expert.sample]) {
      addCounts(firings, s.ruleFirings); addCounts(zeroOps, s.ruleZeroOps);
    }
    const deadRules: string[] = [];
    if (!PARTNER_WEAPONS.includes(id)) {
      (weaponRuleSource(getArmoryWeapon(id)!).rules ?? []).forEach((rule, idx) => {
        const key = `w0:${id}#${idx}`;
        if (effectiveRuleFirings(firings, zeroOps, key) <= 0 && !isDummyUnreachableRule(rule)) deadRules.push(key);
      });
    }
    return {
      id, name: getArmoryWeapon(id)?.name ?? id, role: weaponRole(id),
      stage: { early: early.lift, mid: mid.lift, late: late.average.lift, campaign: campaign.lift },
      tier: { novice: late.novice.lift.ratio, average: late.average.lift.ratio, expert: late.expert.lift.ratio },
      inBuild: inBuild(b.late, id, 'average', opts.runs, nonPartner, opts.buildSize, opts.builds),
      baseDamageShare: late.average.sample.baseDamageShare, synergyDamage: late.average.sample.synergyDamage, deadRules,
    };
  });
  return { runs: opts.runs, weapons, evolutions: (opts.evolutions ?? opts.recipes ?? false) ? evolutionLifts(b.late, 'average', opts.runs) : [] };
};

export const judge = (m: Pick<BalanceReport, 'runs' | 'weapons' | 'evolutions'>): BalanceReport => {
  const verdicts: Verdict[] = [];
  const push = (kind: VerdictKind, id: string, detail: string) => verdicts.push({ kind, id, detail });

  for (const w of m.weapons) {
    const partner = PARTNER_WEAPONS.includes(w.id), band = T.soloLate[w.role];
    const over = TIERS.filter(t => w.tier[t] > band[1]);
    if (over.length) push('overpowered', w.id, `alone, late game: ${over.map(t => `${t} ${preX(w.tier[t])}`).join(', ')} (ceiling ${preX(band[1])})`);
    if (w.stage.early.ratio > T.soloEarly[1]) push('overpowered', w.id, `alone at level 1: ${preX(w.stage.early.ratio)} (ceiling ${preX(T.soloEarly[1])})`);
    if (w.inBuild.ratio > T.inBuild[1]) push('overpowered', w.id, `in a real build: ${preX(w.inBuild.ratio)} (ceiling ${preX(T.inBuild[1])})`);
    if (!partner && TIERS.every(t => w.tier[t] < band[0])) push('underpowered', w.id, `alone, late game: ${TIERS.map(t => `${t} ${preX(w.tier[t])}`).join(', ')} (floor ${preX(band[0])})`);
    if (!partner && w.inBuild.ratio < T.inBuild[0]) push('no-slot-value', w.id, `in a real build: ${preX(w.inBuild.ratio)} (floor ${preX(T.inBuild[0])})`);
    if (!partner && [w.stage.early, w.stage.mid, w.stage.late].every(s => s.dead > T.deadFightShare)) {
      push('passenger', w.id, `changes nothing in ${pct(w.stage.early.dead)} / ${pct(w.stage.mid.dead)} / ${pct(w.stage.late.dead)} of fights (early / mid / late)`);
    }
    if (w.deadRules.length) push('dead-rule', w.id, `0 effective firings on ${w.deadRules.join(', ')}`);
  }

  for (const e of m.evolutions) {
    const slot = SLOT_LABELS[e.variantIndex];
    if (e.ratio < T.evoLift[0]) push('weak-evolution', e.id, `${preX(e.ratio)} on ${e.weaponId} Slot ${slot} (floor ${preX(T.evoLift[0])})`);
    if (e.ruleLift < T.evoRuleLift[0]) push('empty-evolution', e.id, `rule lift ${preX(e.ruleLift)} over blank chassis (floor ${preX(T.evoRuleLift[0])})`);
    if (e.ratio > T.evoLift[1]) push('runaway-evolution', e.id, `${preX(e.ratio)} on ${e.weaponId} Slot ${slot} (ceiling ${preX(T.evoLift[1])})`);
    else if (e.ruleLift > T.evoRuleLift[1]) push('runaway-evolution', e.id, `rule lift ${preX(e.ruleLift)} over blank chassis (ceiling ${preX(T.evoRuleLift[1])})`);
    if (e.triggersPerFight < T.evoTriggersPerFight) push('rare-evolution', e.id, `triggers ${e.triggersPerFight.toFixed(2)} times a fight (${e.conditionType})`);
    if (e.deadRules.length) push('dead-rule', e.id, `0 effective firings on ${e.deadRules.join(', ')}`);
  }

  const best = Math.max(...m.weapons.map(w => w.tier.average), 1);
  const nonPartners = m.weapons.filter(w => !PARTNER_WEAPONS.includes(w.id));
  return {
    ...m, verdicts,
    summary: {
      viablePool: m.weapons.filter(w => PARTNER_WEAPONS.includes(w.id) || w.inBuild.ratio >= T.inBuild[0]).length / Math.max(1, m.weapons.length),
      topPicks: m.weapons.filter(w => w.tier.average - 1 >= (best - 1) * (1 - T.topPickWithin)).map(w => w.id),
      soloEarlyMean: nonPartners.reduce((a, w) => a + w.stage.early.ratio, 0) / Math.max(1, nonPartners.length),
      evoLiftMedian: median(m.evolutions.map(e => e.ratio)),
      evoRuleLiftMedian: median(m.evolutions.map(e => e.ruleLift)),
      meanBaseDamageShare: mean(nonPartners.map(w => w.baseDamageShare)),
    },
  };
};

export const snapshotOf = (r: BalanceReport): Snapshot => {
  const s: Snapshot = {};
  for (const w of r.weapons) {
    s[`weapon:${w.id}:early`] = +w.stage.early.ratio.toFixed(3);
    s[`weapon:${w.id}:campaign`] = +w.stage.campaign.ratio.toFixed(3);
    s[`weapon:${w.id}:late`] = +w.tier.average.toFixed(3);
    s[`weapon:${w.id}:inBuild`] = +w.inBuild.ratio.toFixed(3);
  }
  for (const e of r.evolutions) { s[`evo:${e.id}`] = +e.ratio.toFixed(3); s[`evo:${e.id}:ruleLift`] = +e.ruleLift.toFixed(3); }
  return s;
};

export const movers = (now: Snapshot, before: Snapshot): { key: string; before: number; now: number }[] =>
  Object.keys(now)
    .filter(k => before[k] !== undefined && Math.abs(now[k] - before[k]) / Math.max(0.01, before[k]) > T.moverShare)
    .map(k => ({ key: k, before: before[k], now: now[k] }))
    .sort(
      (a, b) =>
        Math.abs(b.now / Math.max(0.01, b.before) - 1) - Math.abs(a.now / Math.max(0.01, a.before) - 1)
    );

const VERDICT_TEXT: Record<VerdictKind, string> = {
  overpowered: 'Overpowered', underpowered: 'Underpowered', passenger: 'Passenger (rarely does anything)',
  'no-slot-value': 'Not worth a slot in a real build', 'weak-evolution': 'Weak evolution',
  'empty-evolution': 'Empty evolution (barely beats blank chassis)', 'runaway-evolution': 'Runaway evolution',
  'rare-evolution': 'Evolution rarely triggers', 'dead-rule': 'Dead rule (0 effective firings)',
};

export const renderMarkdown = (r: BalanceReport, moved: ReturnType<typeof movers> = []): string => {
  const out: string[] = [
    '# Balance report', '',
    'Generated by `npm run balance:report` (see [balance-system.md](./balance-system.md) for how to read it). Every number is damage with the thing ÷ damage without it, on the same seeded fights.', '',
    '## Summary', '',
    ...mdTable(['Measure', 'Now', 'Target'], [
      ['Weapons that earn their slot in a real build (viable pool)', pct(r.summary.viablePool), `≥ ${pct(T.viablePool)}`],
      [`Top picks (add at least ${Math.round((1 - T.topPickWithin) * 100)}% of what the strongest weapon adds)`, `${r.summary.topPicks.length}: ${r.summary.topPicks.join(', ')}`, `≥ ${T.topPicksAtLeast}`],
      ['Mean level-1 weapon, early game', preX(r.summary.soloEarlyMean), `≥ ${preX(T.soloEarlyMean)}`],
      ['Mean Set pre-multiplier base damage share', pct(r.summary.meanBaseDamageShare), `≥ ${pct(T.baseDamageShare[0])}`],
      ...(r.evolutions.length ? [
        ['Median evolution total lift (on ÷ off)', preX(r.summary.evoLiftMedian), `≥ ${preX(T.evoLiftMedian)}`],
        ['Median evolution bespoke rule lift (on ÷ blank chassis)', preX(r.summary.evoRuleLiftMedian), `≥ ${preX(T.evoRuleLift[0])}`],
      ] : []),
      ['Flags', r.verdicts.length, '0'],
    ]),
    '', '## Flags', '',
    ...(r.verdicts.length ? mdTable(['Verdict', 'What', 'Why'], r.verdicts.map(v => [VERDICT_TEXT[v.kind], `\`${v.id}\``, v.detail])) : ['None.']),
    ...(moved.length ? ['', '## Movers since the last snapshot', '', ...mdTable(['What', 'Before', 'Now'], moved.slice(0, 40).map(m => [`\`${m.key}\``, preX(m.before), preX(m.now)]))] : []),
    '', '## Weapons', '',
    'Alone = the weapon as the only charm. Campaign = 3 traits + Shading Surge (15 cards, realistic Lv 1–2 gear). In a build = five random non-partner charms with it vs the same four without it. Base% = share of Set damage from pre-multiplier base. Leans = who it adds more for.', '',
    ...mdTable(
      ['Weapon', 'Shelf', 'Early Lv1 (3t)', 'Campaign Lv1–2 (Surge)', 'Mid Lv3 (4t)', 'Late Lv5 (5t): nov / avg / exp', 'Leans', 'In a build', 'Base%', 'Passenger', 'Swing'],
      [...r.weapons].sort((a, b) => a.role.localeCompare(b.role) || b.tier.average - a.tier.average).map(w => [
        w.name, w.role, preX(w.stage.early.ratio), preX(w.stage.campaign.ratio), preX(w.stage.mid.ratio),
        TIERS.map(t => preX(w.tier[t])).join(' / '), audience(w), preX(w.inBuild.ratio), pct(w.baseDamageShare), pct(w.stage.late.dead), w.stage.late.swing.toFixed(2),
      ])
    ),
    ...(r.evolutions.length ? [
      '', `## Per-Weapon Evolutions (${r.evolutions.length})`, '',
      'Total Lift = weapon with evolution on ÷ evolutions off. Rule Lift = real evolution rules ÷ blank evolution chassis. Triggers = mean ignitions per fight.', '',
      ...mdTable(
        ['Evolution', 'Weapon (Slot)', 'Condition', 'Total Lift', 'Rule Lift', 'Triggers/fight', 'Firings/fight'],
        [...r.evolutions].sort((a, b) => b.ruleLift - a.ruleLift).map(e => [
          `\`${e.id}\``, `\`${e.weaponId}\` (${SLOT_LABELS[e.variantIndex]})`, e.conditionType, preX(e.ratio), preX(e.ruleLift), e.triggersPerFight.toFixed(1), e.ruleFirings.toFixed(1),
        ])
      ),
    ] : []),
  ];
  return out.join('\n') + '\n';
};
