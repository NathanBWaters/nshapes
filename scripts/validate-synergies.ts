#!/usr/bin/env npx tsx
/**
 * 28-Node Synergy Graph & Evolution Craft Guardrail (`npm run validate:synergies`).
 *
 * Enforces every structural & copy invariant locked in `docs/build-and-evolution-philosophy.md`:
 *   1. All 28 granular Synergy Graph nodes (`SYNERGY_ATTR_IDS`):
 *      - >= 8 distinct bridging weapons/evolutions (touching this node + >= 1 other node)
 *      - >= 6 distinct base weapons represented across those bridges
 *      - >= 4 enablers (`enables`)
 *      - >= 4 payoffs (`payoffs`)
 *      - >= 2 Brotato anti / tradeoff edges (`anti`)
 *   2. Weapon & Evolution completeness:
 *      - All 64 Armory weapons present in `WEAPON_SYNERGY_PROFILES`
 *      - 192 evolutions (3 per weapon), 0 duplicate evolution IDs, valid parent weapon IDs
 *      - All `enables`, `payoffs`, `anti`, and `synergyTags` belong to `SYNERGY_ATTR_IDS`
 *      - Every icon in `SYNERGY_ATTR_META` and `SYNERGY_FILTER_GROUPS` exists in `ICON_REGISTRY`
 *   3. Evolution craft & readability:
 *      - <= 10 straightforward workhorse evolutions (`isWorkhorse: true`)
 *      - 0 evolution taglines > 155 characters
 *      - 0 multi-sentence evolution taglines
 *      - All evolution condition targets >= 3 (`MIN_EVOLUTION_TARGET`)
 *   4. Clean 5% intervals across ALL evolutions and ALL base Armory weapons (stats + copy).
 *
 * Usage:
 *   npm run validate:synergies
 *   npx tsx scripts/validate-synergies.ts
 */
import * as fs from 'fs';
import * as path from 'path';
import {
  SYNERGY_ATTR_IDS,
  SYNERGY_ATTR_META,
  SYNERGY_FILTER_GROUPS,
  WEAPON_SYNERGY_PROFILES,
} from '../src/adventure/data/synergy';
import { WEAPON_EVOLUTIONS } from '../src/adventure/data/weaponEvolutions';
import { ALL_ARMORY_WEAPON_IDS, armoryBaseWeapon } from '../src/adventure/data/armory';
import { BASE_BUILD, buildWeapon, weaponStatDefs } from '../src/adventure/data/weaponStats';
import type { EvolutionCondition, SynergyAttrId } from '../src/adventure/types';
import type { Condition, Modifiers, Rule } from '../src/adventure/rules/types';

export const SYNERGY_LINT_LIMITS = {
  expectedNodes: 28,
  minBridges: 8,
  minDistinctWeapons: 6,
  minEnablers: 4,
  minPayoffs: 4,
  minAnti: 2,
  maxWorkhorses: 10,
  maxTaglineChars: 155,
  minConditionTarget: 3,
} as const;

const VALID_NODE_SET = new Set<string>(SYNERGY_ATTR_IDS);
const ARMORY_ID_SET = new Set<string>(ALL_ARMORY_WEAPON_IDS);
const ICON_FILE = path.resolve(__dirname, '../src/components/Icon.tsx');

const isMultipleOf5 = (n: number): boolean => {
  if (!Number.isFinite(n)) return false;
  const rem = Math.abs(n % 5);
  return rem < 1e-6 || Math.abs(rem - 5) < 1e-6;
};

const extractNon5Percentages = (text: string): string[] => {
  const bad: string[] = [];
  const regex = /(\d+(?:\.\d+)?)%/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    const val = Number(match[1]);
    if (!isMultipleOf5(val)) bad.push(match[0]);
  }
  return bad;
};

const isMultiSentence = (text: string): boolean => {
  const trimmed = text.trim();
  // Mask decimal numbers (e.g. "2.5×", "1.5×") so decimal points are never mistaken for sentence breaks
  const masked = trimmed.replace(/\d+\.\d+/g, '0');
  const withoutTerminal = masked.replace(/[.!?]+$/, '');
  return /[.!?]\s+\S/.test(withoutTerminal);
};

const conditionTargetOf = (cond: EvolutionCondition): number | null => {
  switch (cond.kind) {
    case 'trait_cycle':
      return 3;
    case 'base_damage_hit':
    case 'total_damage_hit':
    case 'multiplied_hit':
    case 'cards_destroyed_single_set':
      return cond.target ?? 3;
    case 'combo_reach':
    case 'board_state':
      return cond.setsRequired ?? 3;
    case 'understudy_mirror':
      return cond.mode === 'left_weapon_proc' ? (cond.target ?? 3) : null;
    default:
      return cond.target;
  }
};

const readRegisteredIconKeys = (): Set<string> => {
  const src = fs.readFileSync(ICON_FILE, 'utf8');
  const m = src.match(/const ICON_REGISTRY\s*=\s*\{([\s\S]*?)\}\s*as\s*const/);
  if (!m) return new Set();
  const keys = new Set<string>();
  const re = /'([^']+)':/g;
  let hit: RegExpExecArray | null;
  while ((hit = re.exec(m[1])) !== null) keys.add(hit[1]);
  return keys;
};

const PCT_MODIFIER_KEYS: readonly (keyof Modifiers)[] = [
  'holoChance',
  'clockSlowPct',
  'luckPct',
  'doubleClarityChance',
  'laserSetChance',
  'ricochetHealChance',
  'wildChance',
  'twinChance',
  'fogChance',
  'curseChance',
  'thornChance',
  'decoyChance',
  'fuseChance',
  'parryWindowBonusPct',
  'coinPercent',
];

const checkRulePercentages = (evoId: string, rules: readonly Rule[] | undefined, errors: string[]) => {
  if (!rules) return;
  const checkConds = (conds: readonly Condition[] | undefined) => {
    for (const c of conds ?? []) {
      if (c.kind === 'chance') {
        if (!isMultipleOf5(c.pct)) {
          errors.push(`[5% rule] ${evoId}: rule chance pct=${c.pct}% is not a multiple of 5%`);
        }
        if (c.bonusPerStack && !isMultipleOf5(c.bonusPerStack.pctPerStack)) {
          errors.push(`[5% rule] ${evoId}: chance bonusPerStack=${c.bonusPerStack.pctPerStack}% is not a multiple of 5%`);
        }
      }
    }
  };
  for (const r of rules) checkConds(r.when);
};

interface NodeScore {
  bridges: number;
  weapons: Set<string>;
  enablers: number;
  payoffs: number;
  anti: number;
  connected: Set<SynergyAttrId>;
}

function main() {
  const errors: string[] = [];

  // 1. Validate 28-node registry & ICON_REGISTRY alignment
  if (SYNERGY_ATTR_IDS.length !== SYNERGY_LINT_LIMITS.expectedNodes) {
    errors.push(
      `[registry] Expected ${SYNERGY_LINT_LIMITS.expectedNodes} granular Synergy nodes, found ${SYNERGY_ATTR_IDS.length}`
    );
  }
  const iconKeys = readRegisteredIconKeys();
  for (const id of SYNERGY_ATTR_IDS) {
    const meta = SYNERGY_ATTR_META[id];
    if (!meta) {
      errors.push(`[registry] Missing SYNERGY_ATTR_META entry for '${id}'`);
      continue;
    }
    if (!iconKeys.has(meta.icon)) {
      errors.push(`[icon] SYNERGY_ATTR_META['${id}'].icon '${meta.icon}' is NOT in ICON_REGISTRY`);
    }
  }
  for (const group of SYNERGY_FILTER_GROUPS) {
    if (!iconKeys.has(group.icon)) {
      errors.push(`[icon] SYNERGY_FILTER_GROUPS['${group.id}'].icon '${group.icon}' is NOT in ICON_REGISTRY`);
    }
  }

  // 2. Validate 64 base weapons in WEAPON_SYNERGY_PROFILES + base 5% interval compliance
  for (const weaponId of ALL_ARMORY_WEAPON_IDS) {
    const profile = WEAPON_SYNERGY_PROFILES[weaponId];
    if (!profile) {
      errors.push(`[weapon] Missing WEAPON_SYNERGY_PROFILES entry for '${weaponId}'`);
    } else {
      for (const attr of [...profile.enables, ...profile.payoffs, ...profile.anti]) {
        if (!VALID_NODE_SET.has(attr)) {
          errors.push(`[weapon] '${weaponId}' references unknown SynergyAttrId '${attr}'`);
        }
      }
    }

    const baseWeapon = armoryBaseWeapon(weaponId);
    if (baseWeapon) {
      const statDefs = weaponStatDefs(baseWeapon);
      for (const [statKey, def] of Object.entries(statDefs)) {
        if (def.unit !== '%') continue;
        if (def.byLevel) {
          for (let lv = 0; lv < def.byLevel.length; lv++) {
            const v = def.byLevel[lv];
            if (!isMultipleOf5(v)) {
              errors.push(`[5% base] ${weaponId}.${statKey} Lv${lv + 1}=${v}% is not a multiple of 5%`);
            }
          }
        } else {
          if (!isMultipleOf5(def.base)) {
            errors.push(`[5% base] ${weaponId}.${statKey}.base=${def.base}% is not a multiple of 5%`);
          }
          if (!isMultipleOf5(def.perLevel)) {
            errors.push(`[5% base] ${weaponId}.${statKey}.perLevel=${def.perLevel}% is not a multiple of 5%`);
          }
        }
      }
      const built = buildWeapon(baseWeapon, BASE_BUILD);
      for (const bad of extractNon5Percentages(built.description)) {
        errors.push(`[5% base-copy] ${weaponId} Lv1 description contains non-5% value '${bad}'`);
      }
    }
  }

  // 3. Validate all 192 evolutions (uniqueness, copy clarity, 5% intervals, workhorse cap, targets)
  const seenEvoIds = new Set<string>();
  const evosPerWeapon = new Map<string, number>();
  let workhorseCount = 0;

  for (const evo of WEAPON_EVOLUTIONS) {
    if (seenEvoIds.has(evo.id)) {
      errors.push(`[evo] Duplicate evolution ID '${evo.id}'`);
    }
    seenEvoIds.add(evo.id);

    if (!ARMORY_ID_SET.has(evo.weaponId)) {
      errors.push(`[evo] '${evo.id}' references unknown parent weaponId '${evo.weaponId}'`);
    }
    evosPerWeapon.set(evo.weaponId, (evosPerWeapon.get(evo.weaponId) ?? 0) + 1);

    if (evo.isWorkhorse) workhorseCount += 1;

    const tagline = evo.tagline.trim();
    if (tagline.length > SYNERGY_LINT_LIMITS.maxTaglineChars) {
      errors.push(
        `[copy] ${evo.id}: tagline length ${tagline.length} > ${SYNERGY_LINT_LIMITS.maxTaglineChars} chars`
      );
    }
    if (isMultiSentence(tagline)) {
      errors.push(`[copy] ${evo.id}: multi-sentence tagline not allowed ("${tagline}")`);
    }
    for (const bad of extractNon5Percentages(tagline)) {
      errors.push(`[5% evo-copy] ${evo.id}: tagline contains non-5% value '${bad}'`);
    }

    const target = conditionTargetOf(evo.condition);
    if (target !== null && target < SYNERGY_LINT_LIMITS.minConditionTarget) {
      errors.push(
        `[target] ${evo.id}: condition target ${target} < MIN_EVOLUTION_TARGET (${SYNERGY_LINT_LIMITS.minConditionTarget})`
      );
    }

    checkRulePercentages(evo.id, evo.source.rules, errors);
    const mods = evo.source.modifiers;
    if (mods) {
      for (const k of PCT_MODIFIER_KEYS) {
        const val = mods[k];
        if (typeof val === 'number' && !isMultipleOf5(val)) {
          errors.push(`[5% evo-mod] ${evo.id}: modifier.${String(k)}=${val}% is not a multiple of 5%`);
        }
      }
      for (const cd of mods.conditionalDamage ?? []) {
        for (const c of cd.when) {
          if (c.kind === 'chance' && !isMultipleOf5(c.pct)) {
            errors.push(`[5% evo-mod] ${evo.id}: conditionalDamage chance=${c.pct}% is not a multiple of 5%`);
          }
        }
      }
    }

    for (const attr of [...(evo.enables ?? []), ...(evo.payoffs ?? []), ...(evo.anti ?? []), ...evo.synergyTags]) {
      if (!VALID_NODE_SET.has(attr)) {
        errors.push(`[evo] '${evo.id}' references unknown SynergyAttrId '${attr}'`);
      }
    }
  }

  for (const weaponId of ALL_ARMORY_WEAPON_IDS) {
    const count = evosPerWeapon.get(weaponId) ?? 0;
    if (count !== 3) {
      errors.push(`[evo] Weapon '${weaponId}' has ${count} evolutions (expected exactly 3)`);
    }
  }

  if (workhorseCount > SYNERGY_LINT_LIMITS.maxWorkhorses) {
    errors.push(
      `[workhorse] Found ${workhorseCount} workhorse evolutions (limit <= ${SYNERGY_LINT_LIMITS.maxWorkhorses})`
    );
  }

  // 4. Score all 28 granular nodes across WEAPON_SYNERGY_PROFILES + WEAPON_EVOLUTIONS
  const scores = new Map<SynergyAttrId, NodeScore>();
  for (const id of SYNERGY_ATTR_IDS) {
    scores.set(id, {
      bridges: 0,
      weapons: new Set<string>(),
      enablers: 0,
      payoffs: 0,
      anti: 0,
      connected: new Set<SynergyAttrId>(),
    });
  }

  const recordItem = (
    weaponId: string,
    enables: readonly SynergyAttrId[],
    payoffs: readonly SynergyAttrId[],
    anti: readonly SynergyAttrId[]
  ) => {
    const enSet = new Set(enables);
    const paSet = new Set(payoffs);
    const anSet = new Set(anti);
    const touched = new Set<SynergyAttrId>([...enSet, ...paSet, ...anSet]);

    for (const nid of touched) {
      const s = scores.get(nid);
      if (!s) continue;
      if (touched.size >= 2) {
        s.bridges += 1;
        s.weapons.add(weaponId);
        for (const other of touched) {
          if (other !== nid) s.connected.add(other);
        }
      }
      if (enSet.has(nid)) s.enablers += 1;
      if (paSet.has(nid)) s.payoffs += 1;
      if (anSet.has(nid)) s.anti += 1;
    }
  };

  for (const p of Object.values(WEAPON_SYNERGY_PROFILES)) {
    recordItem(p.weaponId, p.enables, p.payoffs, p.anti);
  }
  for (const evo of WEAPON_EVOLUTIONS) {
    recordItem(evo.weaponId, evo.enables ?? [], evo.payoffs ?? [], evo.anti ?? []);
  }

  // Print clean per-node scorecard table
  console.log('\n28-Node Synergy Graph Scorecard:');
  console.log(
    `${'Node'.padEnd(18)} ${'Bridges(>=8)'.padStart(12)} ${'Weapons(>=6)'.padStart(12)} ${'Enab(>=4)'.padStart(10)} ${'Pay(>=4)'.padStart(9)} ${'Anti(>=2)'.padStart(10)} ${'Conn'.padStart(5)}  Status`
  );
  console.log('-'.repeat(86));

  let passingNodes = 0;
  for (const id of SYNERGY_ATTR_IDS) {
    const s = scores.get(id)!;
    const reasons: string[] = [];
    if (s.bridges < SYNERGY_LINT_LIMITS.minBridges) reasons.push(`bridges ${s.bridges}<${SYNERGY_LINT_LIMITS.minBridges}`);
    if (s.weapons.size < SYNERGY_LINT_LIMITS.minDistinctWeapons) {
      reasons.push(`weapons ${s.weapons.size}<${SYNERGY_LINT_LIMITS.minDistinctWeapons}`);
    }
    if (s.enablers < SYNERGY_LINT_LIMITS.minEnablers) reasons.push(`enablers ${s.enablers}<${SYNERGY_LINT_LIMITS.minEnablers}`);
    if (s.payoffs < SYNERGY_LINT_LIMITS.minPayoffs) reasons.push(`payoffs ${s.payoffs}<${SYNERGY_LINT_LIMITS.minPayoffs}`);
    if (s.anti < SYNERGY_LINT_LIMITS.minAnti) reasons.push(`anti ${s.anti}<${SYNERGY_LINT_LIMITS.minAnti}`);

    const ok = reasons.length === 0;
    if (ok) {
      passingNodes += 1;
    } else {
      errors.push(`[node:${id}] Failed invariants: ${reasons.join(', ')}`);
    }

    console.log(
      `${id.padEnd(18)} ${String(s.bridges).padStart(12)} ${String(s.weapons.size).padStart(12)} ${String(s.enablers).padStart(10)} ${String(s.payoffs).padStart(9)} ${String(s.anti).padStart(10)} ${String(s.connected.size).padStart(5)}  ${ok ? 'PASS' : `FAIL (${reasons.join('; ')})`}`
    );
  }

  console.log('-'.repeat(86));
  console.log(
    `Summary: ${passingNodes}/${SYNERGY_ATTR_IDS.length} nodes PASS | ${WEAPON_EVOLUTIONS.length} evolutions | ${workhorseCount}/${SYNERGY_LINT_LIMITS.maxWorkhorses} workhorses | ${errors.length} violation(s)\n`
  );

  if (errors.length > 0) {
    const limit = 60;
    console.error(`✗ Synergy Graph Lint FAILED with ${errors.length} violation(s):`);
    for (const err of errors.slice(0, limit)) {
      console.error(`  - ${err}`);
    }
    if (errors.length > limit) {
      console.error(`  ... and ${errors.length - limit} more violation(s).`);
    }
    process.exit(1);
  }

  console.log('✓ All 28 granular Synergy Graph nodes & craft guardrails passed!');
}

main();
