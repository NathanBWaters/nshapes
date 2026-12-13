#!/usr/bin/env npx tsx
/**
 * 30-Node Synergy Graph & Evolution Craft Guardrail (`npm run validate:synergies`).
 * Enforces structural, Solo/Co-Op parity, icon, copy, 5% interval & mechanical-honesty invariants.
 */
import * as fs from 'fs';
import * as path from 'path';
import { SYNERGY_ATTR_IDS, SYNERGY_ATTR_META, SYNERGY_FILTER_GROUPS, WEAPON_SYNERGY_PROFILES } from '../src/adventure/data/synergy';
import { auditSynergyGraph, SYNERGY_LINT_LIMITS } from '../src/adventure/data/synergyAudit';
import { COOP_SYNERGY_ATTR_IDS } from '../src/coop/protocol';
import { WEAPON_EVOLUTIONS } from '../src/adventure/data/weaponEvolutions';
import { ALL_ARMORY_WEAPON_IDS, armoryBaseWeapon } from '../src/adventure/data/armory';
import { BASE_BUILD, buildWeapon, weaponStatDefs } from '../src/adventure/data/weaponStats';
import type { EvolutionCondition } from '../src/adventure/types';
import type { Modifiers, Rule } from '../src/adventure/rules/types';

export { SYNERGY_LINT_LIMITS };

const VALID_NODES = new Set<string>(SYNERGY_ATTR_IDS);
const ARMORY_IDS = new Set<string>(ALL_ARMORY_WEAPON_IDS);
const ICON_FILE = path.resolve(__dirname, '../src/components/Icon.tsx');
const PCT_MODIFIER_KEYS: readonly (keyof Modifiers)[] = [
  'holoChance', 'clockSlowPct', 'doubleClarityChance', 'wildChance', 'twinChance',
  'fogChance', 'curseChance', 'thornChance', 'decoyChance', 'fuseChance', 'coinPercent',
];

const isMultipleOf5 = (n: number): boolean => {
  if (!Number.isFinite(n)) return false;
  const rem = Math.abs(n % 5);
  return rem < 1e-6 || Math.abs(rem - 5) < 1e-6;
};

const extractNon5Percentages = (text: string): string[] =>
  Array.from(text.matchAll(/(\d+(?:\.\d+)?)%/g), m => m[0]).filter(tok => !isMultipleOf5(Number(tok.slice(0, -1))));

const isMultiSentence = (text: string): boolean =>
  /[.!?]\s+\S/.test(text.trim().replace(/\d+\.\d+/g, '0').replace(/[.!?]+$/, ''));

const conditionTargetOf = (cond: EvolutionCondition): number | null => {
  if (cond.kind === 'trait_cycle') return 3;
  if (cond.kind === 'combo_reach' || cond.kind === 'board_state') return cond.setsRequired ?? 3;
  if (cond.kind === 'understudy_mirror') return cond.mode === 'left_weapon_proc' ? (cond.target ?? 3) : null;
  return cond.target;
};

const readRegisteredIconKeys = (): Set<string> => {
  const m = fs.readFileSync(ICON_FILE, 'utf8').match(/const ICON_REGISTRY\s*=\s*\{([\s\S]*?)\}\s*as\s*const/);
  return new Set(m ? Array.from(m[1].matchAll(/'([^']+)':/g), h => h[1]) : []);
};

const checkRulePercentages = (evoId: string, rules: readonly Rule[] | undefined, errors: string[]) => {
  for (const r of rules ?? []) {
    for (const c of r.when ?? []) {
      if (c.kind !== 'chance') continue;
      if (!isMultipleOf5(c.pct)) errors.push(`[5% rule] ${evoId}: rule chance pct=${c.pct}% is not a multiple of 5%`);
      if (c.bonusPerStack && !isMultipleOf5(c.bonusPerStack.pctPerStack)) {
        errors.push(`[5% rule] ${evoId}: chance bonusPerStack=${c.bonusPerStack.pctPerStack}% is not a multiple of 5%`);
      }
    }
  }
};

function main() {
  const errors: string[] = [];

  // 1. 30-node registry, Solo/Co-Op parity & ICON_REGISTRY alignment
  if (SYNERGY_ATTR_IDS.length !== SYNERGY_LINT_LIMITS.expectedNodes) {
    errors.push(`[registry] Expected ${SYNERGY_LINT_LIMITS.expectedNodes} granular Synergy nodes, found ${SYNERGY_ATTR_IDS.length}`);
  }
  if (COOP_SYNERGY_ATTR_IDS.length !== SYNERGY_ATTR_IDS.length || COOP_SYNERGY_ATTR_IDS.some((id, i) => id !== SYNERGY_ATTR_IDS[i])) {
    errors.push(`[coop-parity] COOP_SYNERGY_ATTR_IDS (${COOP_SYNERGY_ATTR_IDS.length}) drifted from SYNERGY_ATTR_IDS (${SYNERGY_ATTR_IDS.length})`);
  }
  const iconKeys = readRegisteredIconKeys();
  for (const id of SYNERGY_ATTR_IDS) {
    const meta = SYNERGY_ATTR_META[id];
    if (!meta) errors.push(`[registry] Missing SYNERGY_ATTR_META entry for '${id}'`);
    else if (!iconKeys.has(meta.icon)) errors.push(`[icon] SYNERGY_ATTR_META['${id}'].icon '${meta.icon}' is NOT in ICON_REGISTRY`);
  }
  for (const group of SYNERGY_FILTER_GROUPS) {
    if (!iconKeys.has(group.icon)) errors.push(`[icon] SYNERGY_FILTER_GROUPS['${group.id}'].icon '${group.icon}' is NOT in ICON_REGISTRY`);
  }

  // 2. 60 base weapons in WEAPON_SYNERGY_PROFILES + 5% interval compliance
  for (const weaponId of ALL_ARMORY_WEAPON_IDS) {
    const profile = WEAPON_SYNERGY_PROFILES[weaponId];
    if (!profile) errors.push(`[weapon] Missing WEAPON_SYNERGY_PROFILES entry for '${weaponId}'`);
    else {
      for (const attr of [...profile.enables, ...profile.payoffs, ...profile.anti]) {
        if (!VALID_NODES.has(attr)) errors.push(`[weapon] '${weaponId}' references unknown SynergyAttrId '${attr}'`);
      }
    }
    const baseWeapon = armoryBaseWeapon(weaponId);
    if (!baseWeapon) continue;
    for (const [statKey, def] of Object.entries(weaponStatDefs(baseWeapon))) {
      if (def.unit !== '%') continue;
      if (def.byLevel) {
        def.byLevel.forEach((v, lv) => { if (!isMultipleOf5(v)) errors.push(`[5% base] ${weaponId}.${statKey} Lv${lv + 1}=${v}% is not a multiple of 5%`); });
      } else {
        if (!isMultipleOf5(def.base)) errors.push(`[5% base] ${weaponId}.${statKey}.base=${def.base}% is not a multiple of 5%`);
        if (!isMultipleOf5(def.perLevel)) errors.push(`[5% base] ${weaponId}.${statKey}.perLevel=${def.perLevel}% is not a multiple of 5%`);
      }
    }
    for (const bad of extractNon5Percentages(buildWeapon(baseWeapon, BASE_BUILD).description)) {
      errors.push(`[5% base-copy] ${weaponId} Lv1 description contains non-5% value '${bad}'`);
    }
  }

  // 3. All 180 evolutions (uniqueness, copy clarity, 5% intervals, workhorse cap, targets)
  const seenEvoIds = new Set<string>();
  const evosPerWeapon = new Map<string, number>();
  let workhorseCount = 0;

  for (const evo of WEAPON_EVOLUTIONS) {
    if (seenEvoIds.has(evo.id)) errors.push(`[evo] Duplicate evolution ID '${evo.id}'`);
    seenEvoIds.add(evo.id);
    if (!ARMORY_IDS.has(evo.weaponId)) errors.push(`[evo] '${evo.id}' references unknown parent weaponId '${evo.weaponId}'`);
    evosPerWeapon.set(evo.weaponId, (evosPerWeapon.get(evo.weaponId) ?? 0) + 1);
    if (evo.isWorkhorse) workhorseCount += 1;

    const tagline = evo.tagline.trim();
    if (tagline.length > SYNERGY_LINT_LIMITS.maxTaglineChars) {
      errors.push(`[copy] ${evo.id}: tagline length ${tagline.length} > ${SYNERGY_LINT_LIMITS.maxTaglineChars} chars`);
    }
    if (isMultiSentence(tagline)) errors.push(`[copy] ${evo.id}: multi-sentence tagline not allowed ("${tagline}")`);
    for (const bad of extractNon5Percentages(tagline)) errors.push(`[5% evo-copy] ${evo.id}: tagline contains non-5% value '${bad}'`);

    const target = conditionTargetOf(evo.condition);
    if (target !== null && target < SYNERGY_LINT_LIMITS.minConditionTarget) {
      errors.push(`[target] ${evo.id}: condition target ${target} < MIN_EVOLUTION_TARGET (${SYNERGY_LINT_LIMITS.minConditionTarget})`);
    }

    checkRulePercentages(evo.id, evo.source.rules, errors);
    const mods = evo.source.modifiers;
    if (mods) {
      for (const k of PCT_MODIFIER_KEYS) {
        const val = mods[k];
        if (typeof val === 'number' && !isMultipleOf5(val)) errors.push(`[5% evo-mod] ${evo.id}: modifier.${String(k)}=${val}% is not a multiple of 5%`);
      }
      for (const cd of mods.conditionalDamage ?? []) {
        for (const c of cd.when) {
          if (c.kind === 'chance' && !isMultipleOf5(c.pct)) errors.push(`[5% evo-mod] ${evo.id}: conditionalDamage chance=${c.pct}% is not a multiple of 5%`);
        }
      }
    }
    for (const attr of [...(evo.enables ?? []), ...(evo.payoffs ?? []), ...(evo.anti ?? []), ...evo.synergyTags]) {
      if (!VALID_NODES.has(attr)) errors.push(`[evo] '${evo.id}' references unknown SynergyAttrId '${attr}'`);
    }
  }
  for (const weaponId of ALL_ARMORY_WEAPON_IDS) {
    const count = evosPerWeapon.get(weaponId) ?? 0;
    if (count !== 3) errors.push(`[evo] Weapon '${weaponId}' has ${count} evolutions (expected exactly 3)`);
  }
  if (workhorseCount > SYNERGY_LINT_LIMITS.maxWorkhorses) {
    errors.push(`[workhorse] Found ${workhorseCount} workhorse evolutions (limit <= ${SYNERGY_LINT_LIMITS.maxWorkhorses})`);
  }

  // 4. Score all 30 granular nodes + mechanical honesty via `auditSynergyGraph()`
  const audit = auditSynergyGraph();
  for (const issue of audit.honestyIssues) errors.push(`[honesty] ${issue.kind}:${issue.id} -> '${issue.tag}': ${issue.reason}`);

  console.log(`\n${SYNERGY_ATTR_IDS.length}-Node Synergy Graph Scorecard:`);
  console.log(`${'Node'.padEnd(18)} ${'Bridges(>=8)'.padStart(12)} ${'Weapons(>=6)'.padStart(12)} ${'Enab(>=4)'.padStart(10)} ${'Pay(>=4)'.padStart(9)} ${'Anti(>=2)'.padStart(10)} ${'Conn'.padStart(5)}  Status`);
  console.log('-'.repeat(86));
  for (const id of SYNERGY_ATTR_IDS) {
    const s = audit.scorecards[id];
    if (!s.pass) errors.push(`[node:${id}] Failed invariants: ${s.failReasons.join(', ')}`);
    console.log(`${id.padEnd(18)} ${String(s.bridges).padStart(12)} ${String(s.distinctWeapons).padStart(12)} ${String(s.enablers).padStart(10)} ${String(s.payoffs).padStart(9)} ${String(s.anti).padStart(10)} ${String(s.connectedNodes.length).padStart(5)}  ${s.pass ? 'PASS' : `FAIL (${s.failReasons.join('; ')})`}`);
  }
  console.log('-'.repeat(86));
  console.log(`Summary: ${audit.passingNodes}/${audit.totalNodes} nodes PASS | ${audit.totalWeapons} weapons | ${audit.totalEvolutions} evolutions | ${audit.edges.length} edges | ${audit.honestyIssues.length} honesty issue(s) | ${workhorseCount}/${SYNERGY_LINT_LIMITS.maxWorkhorses} workhorses | ${errors.length} violation(s)\n`);

  if (errors.length) {
    console.error(`✗ Synergy Graph Lint FAILED with ${errors.length} violation(s):`);
    errors.slice(0, 60).forEach(err => console.error(`  - ${err}`));
    if (errors.length > 60) console.error(`  ... and ${errors.length - 60} more violation(s).`);
    process.exit(1);
  }
  console.log(`✓ All ${SYNERGY_ATTR_IDS.length} granular Synergy Graph nodes, Solo/Co-Op parity & mechanical-honesty guardrails passed!`);
}

main();
