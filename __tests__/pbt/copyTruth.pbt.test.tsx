/**
 * Property-Based Testing (PBT) Suite 2.0 — Code-vs-Copy Honesty & Rendered UI Truth
 *
 * Ruthlessly audits that every player-facing string and rendered UI number in NShapes
 * tells the exact truth about actual runtime engine mechanics and math:
 *
 *  1. All 60 Armory Weapons — Description / Stat-Line / Guide / Growth / Runtime Truth
 *     - Exhaustive 60 weapons × Lv 1..5 × tuning tiers 0..4 (`buildWeapon` & `weaponStatLines`)
 *     - `<WeaponExplainer>` rendered stat-tile & description DOM truth
 *     - `weaponGuide.ts`, `weaponRoles.ts`, and `WEAPON_GROWTH` vs `NO_GROWTH` honesty
 *  2. All 180 Evolutions — Condition / Lifecycle / Multiplier & % / Clarity / ViewModel Truth
 *     - Condition target/threshold/window/consecutive/exclude parity vs `conditionText` & `conditionShort`
 *     - Lifecycle honesty (`one_shot` vs `permanent`, zero stale countdowns, `onAscend` coverage)
 *     - Bidirectional multiplier/percentage/duration/cadence/flat-value truth (`tagline` & `shortVerb` ↔ rules/mods/opening/onAscend)
 *     - Clean 5% interval, 1-sentence `<= 155` char, `<= 58` char `shortVerb`, and `evolutionViewModel` fidelity
 *  3. All 14 Fighters × 20 Core Passives × 42 Scaling Passives × All Skill Tree Nodes
 *     - Bidirectional runtime ↔ copy audit across all skill nodes (effects, conditions, caps, cadences,
 *       `passiveTuning`, `extendEvolutions` permanent-tick liveness, and Glass Cannon keystones)
 *     - Core passives & fighter blurbs vs `PASSIVE_TUNING`
 *     - All 42 Scaling Passives vs tuning (`step`, `cap`, `taxMult`, secondary steps, `modifiers.passiveTuning`)
 *       and `DamageSourceExplainer` copy honesty (including Synchronous Fire Law on `fx:burn`)
 *  4. Rendered Component DOM-to-Engine Numeric Truth (Randomized Live Fights via `fast-check`)
 *     - `<MatchBreakdownReceipt>` equation bar, itemized steps & matched card damage vs `buildBalatroBreakdown`
 *     - `<BattleDamageStory>` summary total, chart total, leaderboard damage/shares/hits vs `buildDamageStory`
 *     - `<WeaponExplainer>` & `<DamageSourceExplainer>` on live fight sources
 *     - `<PassiveChips>` (`PassiveChip`, `HareBeatChip`, `ScalingPassiveChip`) vs live engine passive state
 */
import React from 'react';
import * as fc from 'fast-check';
import { fireEvent, render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import type {
  AdventureWeapon,
  EvolutionCondition,
  RunState,
  WeaponEvolutionDef,
  WeaponEvolutionRuntime,
} from '@/adventure/types';
import type { Effect, Modifiers, Rule } from '@/adventure/rules/types';
import {
  ALL_ARMORY_WEAPONS,
  ALL_ARMORY_WEAPON_IDS,
  ALL_FIGHTER_NAMES,
  ALL_PASSIVE_IDS,
  ALL_SCALING_PASSIVES,
  FIGHTERS,
  PASSIVES,
  SANDBOX_LEVEL_ID,
  SKILL_NODES,
  SKILL_TREES,
  SYNERGY_ATTR_IDS,
  WEAPON_EVOLUTIONS,
  WEAPON_GROWTH,
  arbEvoMapForWeapons,
  arbFighterName,
  arbLabTier,
  arbLevelId,
  arbPbtStepSequence,
  arbScalingPassiveForFighter,
  arbSeed,
  arbSkillNodesForFighter,
  arbWeaponId,
  arbWeaponLevel,
  arbWeaponLoadout,
  armoryBaseWeapon,
  getArmoryWeapon,
  pbtParams,
  playFightSequence,
  playValidMatch,
  runReducer,
  scalingPassivesForFighter,
  startPbtFight,
} from './harness';
import {
  buildWeapon,
  formatStat,
  weaponStatDefs,
  weaponStatLines,
  type WeaponBuild,
} from '@/adventure/data/weaponStats';
import { WEAPON_GUIDE, hasWeaponGuide, weaponGuide } from '@/adventure/data/weaponGuide';
import { hasWeaponRole, weaponRole } from '@/adventure/data/weaponRoles';
import { NO_GROWTH, growthKey } from '@/adventure/data/weaponGrowth';
import { WEAPON_SYNERGY_PROFILES } from '@/adventure/data/synergy';
import {
  evolutionConditionShort,
  evolutionConditionText,
} from '@/adventure/data/weaponEvolutions';
import { PASSIVE_TUNING, describePassive } from '@/adventure/data/passives';
import { TRICK_RULES } from '@/adventure/data/rules';
import { buildDamageStory } from '@/adventure/engine/damageStory';
import {
  endEvolution,
  extendEvolutions,
  isPermanentEvolution,
} from '@/adventure/engine/evolutions';
import { begin, finish, passiveTuningOf, type FightHooks } from '@/adventure/engine/fight';
import { applyEffect } from '@/adventure/rules/engine';
import { buildBalatroBreakdown, ignitionFromLogEntry } from '@/adventure/fx/MultiplierIgnition';
import {
  buildAllLiveEvolutions,
  buildEvolutionLiveState,
  buildWeaponEvolutionVM,
  resolveEvolutionLifecycle,
} from '@/adventure/ui/evolutionViewModel';
import { formatMultiplier } from '@/utils/bigNumber';
import WeaponExplainer from '@/adventure/components/WeaponExplainer';
import DamageSourceExplainer, {
  resolveDamageSourceCopy,
} from '@/adventure/components/DamageSourceExplainer';
import MatchBreakdownReceipt, {
  type MatchBreakdownContext,
} from '@/adventure/components/MatchBreakdownReceipt';
import BattleDamageStory from '@/adventure/components/BattleDamageStory';
import {
  HareBeatChip,
  PassiveChip,
  ScalingPassiveChip,
} from '@/adventure/components/PassiveChips';
import { loggedCardPoints } from '@/adventure/components/fightReplayText';

// ─── RN / Jest Mocks (aligned with uiExplanations.pbt.test.tsx) ─────────────

jest.mock('react-native-svg', () => ({
  __esModule: true,
  default: 'Svg',
  Svg: 'Svg',
  Circle: 'Circle',
  Ellipse: 'Ellipse',
  G: 'G',
  Text: 'Text',
  TSpan: 'TSpan',
  TextPath: 'TextPath',
  Path: 'Path',
  Polygon: 'Polygon',
  Polyline: 'Polyline',
  Line: 'Line',
  Rect: 'Rect',
  Use: 'Use',
  Image: 'Image',
  Symbol: 'Symbol',
  Defs: 'Defs',
  Pattern: 'Pattern',
  LinearGradient: 'LinearGradient',
  RadialGradient: 'RadialGradient',
  Stop: 'Stop',
  ClipPath: 'ClipPath',
  Mask: 'Mask',
}));

jest.mock('@/utils/storage', () => ({
  storage: { getString: jest.fn(() => undefined), set: jest.fn() },
}));

jest.mock('@/audio', () => {
  const band = new Proxy(
    {},
    {
      get: (_t, key) => (key === 'inFight' ? false : key === 'gridMs' ? 62.5 : jest.fn()),
    }
  );
  return {
    sfx: jest.fn(),
    band,
    music: { play: jest.fn(), stop: jest.fn() },
    setMusicEnabled: jest.fn(),
    setSfxOverride: jest.fn(),
  };
});

jest.mock('@/hooks/useReducedMotion', () => ({
  useReducedMotion: () => true,
}));

jest.mock('@/components/Icon', () => {
  const ReactActual = require('react');
  const { View: RNView } = require('react-native');
  return {
    __esModule: true,
    default: ({ name }: { name: string }) =>
      ReactActual.createElement(RNView, {
        testID: `icon-${name}`,
        accessibilityLabel: `icon-${name}`,
      }),
  };
});

jest.mock('@/components/weapons', () => {
  const ReactActual = require('react');
  const { View: RNView } = require('react-native');
  return {
    WeaponAvatar: ({ weapon }: { weapon: { id: string; name: string } }) =>
      ReactActual.createElement(RNView, {
        testID: `weapon-avatar-${weapon.id}`,
        accessibilityLabel: weapon.name,
      }),
  };
});

jest.mock('@/components/fighters', () => {
  const ReactActual = require('react');
  const { View: RNView } = require('react-native');
  return {
    FighterAvatar: ({ testID, character }: { testID?: string; character: string }) =>
      ReactActual.createElement(RNView, {
        testID: testID ?? `fighter-avatar-${character}`,
        accessibilityLabel: `fighter-avatar-${character}`,
      }),
  };
});

jest.mock('@/components/enemies', () => {
  const ReactActual = require('react');
  const { View: RNView } = require('react-native');
  return {
    EnemyAvatar: ({ testID, enemy }: { testID?: string; enemy: { name: string } }) =>
      ReactActual.createElement(RNView, {
        testID: testID ?? `enemy-avatar-${enemy.name}`,
        accessibilityLabel: `enemy-avatar-${enemy.name}`,
      }),
  };
});

jest.mock('@/adventure/components/WeaponDemoClip', () => {
  const ReactActual = require('react');
  const { View: RNView } = require('react-native');
  return function MockWeaponDemoClip({ weaponId }: { weaponId: string }) {
    return ReactActual.createElement(RNView, { testID: `mock-demo-${weaponId}` });
  };
});

// ─── Shared Helpers ─────────────────────────────────────────────────────────

const SAFE_AREA_METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

const wrap = (ui: React.ReactElement): React.ReactElement => (
  <SafeAreaProvider initialMetrics={SAFE_AREA_METRICS}>{ui}</SafeAreaProvider>
);

const collectRawText = (node: unknown): string => {
  if (node == null) return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(collectRawText).join('');
  if (typeof node === 'object') {
    const obj = node as { children?: unknown[] };
    if (obj.children) return obj.children.map(collectRawText).join('');
  }
  return '';
};

const collectAllText = (node: unknown, out: string[] = []): string[] => {
  if (node == null) return out;
  if (typeof node === 'string' || typeof node === 'number') {
    const s = String(node).trim();
    if (s) out.push(s);
    return out;
  }
  if (Array.isArray(node)) {
    for (const c of node) collectAllText(c, out);
    return out;
  }
  if (typeof node === 'object') {
    const obj = node as { type?: unknown; children?: unknown[] };
    if (obj.type === 'Text' && Array.isArray(obj.children)) {
      const joined = obj.children.map(collectRawText).join('').trim();
      if (joined) out.push(joined);
      return out;
    }
    if (obj.children) collectAllText(obj.children, out);
  }
  return out;
};

const PLACEHOLDER_RE = /\bNaN\b|\bInfinity\b|\bundefined\b|\[object\s|\{\{|%%/i;
const RAW_SOURCE_ID_RE =
  /\b(?:weapon|evo|node|passive|scaling_passive|upgrade|summit|bonus|synergy|fx):[a-z0-9_:-]+/;
const BANNED_JARGON_RE = /\bScaling Stance\b|\bWeapon Power\b|\bPower scaling\b/i;

const checkCleanText = (text: string, context: string, violations: string[]): void => {
  if (!text || text.trim().length === 0) {
    violations.push(`[${context}] empty text`);
    return;
  }
  if (PLACEHOLDER_RE.test(text)) {
    violations.push(`[${context}] stale/corrupt placeholder in "${text}"`);
  }
  if (RAW_SOURCE_ID_RE.test(text)) {
    violations.push(`[${context}] raw internal source ID leaked in "${text}"`);
  }
  if (BANNED_JARGON_RE.test(text)) {
    violations.push(`[${context}] banned legacy jargon in "${text}"`);
  }
  const withoutCatalystPrism = text.replace(/Catalyst Prism/gi, '');
  if (/\bCatalyst\b/i.test(withoutCatalystPrism)) {
    violations.push(`[${context}] legacy "Catalyst" jargon in "${text}"`);
  }
};

const extractNumbers = (text: string): number[] =>
  [...text.matchAll(/\d+(?:\.\d+)?/g)].map(m => Number(m[0]));

const isMultipleOf5 = (n: number): boolean => {
  if (!Number.isFinite(n)) return false;
  const rem = Math.abs(n % 5);
  return rem < 1e-6 || Math.abs(rem - 5) < 1e-6;
};

const isMultiSentence = (text: string): boolean => {
  const trimmed = text.trim();
  const masked = trimmed.replace(/\d+\.\d+/g, '0');
  const withoutTerminal = masked.replace(/[.!?]+$/, '');
  return /[.!?]\s+\S/.test(withoutTerminal);
};

const approxIn = (set: Iterable<number>, target: number, tol = 0.01): boolean => {
  for (const x of set) {
    if (Math.abs(x - target) <= tol) return true;
  }
  return false;
};

/** Extract multiplier tokens (`×1.25`, `1.25×`, `2×`) while excluding grid dimensions (`2×2`, `3×3`) and `{evo}` linear terms (`+4×{evo}`). */
const extractMultipliers = (text: string): { raw: string; val: number; index: number }[] => {
  const out: { raw: string; val: number; index: number }[] = [];
  const re = /(?:×(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)×(?!\d))/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const idx = m.index;
    // Skip second half of `2×2` / `3×3` board grid sizes
    if (idx > 0 && /\d/.test(text[idx - 1]) && m[1]) continue;
    // Skip `N×{evo}` / `N × {evo}` linear EVO scaling notation
    if (m[2] && /^\s*\{evo\}/.test(text.slice(idx + m[0].length))) continue;
    out.push({ raw: m[0], val: Number(m[1] ?? m[2]), index: idx });
  }
  return out;
};

const extractPercentages = (text: string): { raw: string; val: number }[] =>
  [...text.matchAll(/(\d+(?:\.\d+)?)%/g)].map(m => ({ raw: m[0], val: Number(m[1]) }));

const fmtEqNum = (n: number): string => {
  const r = Math.round(n * 10) / 10;
  return Number.isInteger(r) ? r.toLocaleString() : r.toFixed(1);
};

const buildBreakdownContext = (run: RunState, mode: 'live' | 'preview'): MatchBreakdownContext => {
  const liveEvolutionsByWeapon = new Map(
    buildAllLiveEvolutions(run.weaponEvolutions ?? []).map(vm => [vm.weaponId, vm])
  );
  return {
    heldWeapons: run.weapons,
    weaponBuilds: run.weaponBuilds,
    growth: run.growth,
    liveEvolutionsByWeapon,
    equippedEvolutions: run.equippedEvolutions,
    unlockedEvolutionIds: run.unlockedWeaponEvolutions,
    allEvolutionsUnlocked: true,
    evolutionUnlockContext: 'adventure',
    mode,
    scopeKey: run.lastSetIgnition?.id ?? run.matches,
  };
};

// Recursively gather numeric values (plus ms->s and mult<->pct equivalents) from runtime data structures
const collectRuntimeNumbers = (obj: unknown, out = new Set<number>()): Set<number> => {
  if (typeof obj === 'number' && Number.isFinite(obj)) {
    out.add(obj);
    out.add(Math.abs(obj));
    if (Math.abs(obj) >= 500 && obj % 100 === 0) out.add(Math.abs(obj) / 1000);
    if (Math.abs(obj) > 0 && Math.abs(obj) < 1) {
      out.add(Math.round(Math.abs(obj) * 100));
      out.add(Math.round((1 - Math.abs(obj)) * 100));
      out.add(Math.round((1 + Math.abs(obj)) * 100) / 100);
    }
    if (obj > 1 && obj < 10) {
      out.add(Math.round((obj - 1) * 100));
    }
  } else if (Array.isArray(obj)) {
    for (const x of obj) collectRuntimeNumbers(x, out);
  } else if (obj && typeof obj === 'object') {
    for (const v of Object.values(obj)) collectRuntimeNumbers(v, out);
  }
  return out;
};

const arbWeaponWithBuild = arbWeaponId.chain(weaponId => {
  const base = armoryBaseWeapon(weaponId)!;
  const statKeys = Object.keys(weaponStatDefs(base));
  const tuningArb =
    statKeys.length === 0
      ? fc.constant<Record<string, number>>({})
      : fc
          .tuple(...statKeys.map(k => fc.integer({ min: 0, max: 4 }).map(t => [k, t] as const)))
          .map(entries => {
            const out: Record<string, number> = {};
            for (const [k, tier] of entries) {
              if (tier > 0) out[k] = tier;
            }
            return out;
          });
  return fc.record({
    weaponId: fc.constant(weaponId),
    level: arbWeaponLevel,
    tuning: tuningArb,
  });
});

// ─── 1. ALL 60 WEAPONS — DESCRIPTION / STAT-LINE / RUNTIME / GUIDE TRUTH ───

describe('PBT 2.0 Copy Truth — 1. All 60 Armory Weapons', () => {
  it('all 60 weapons × Lv 1–5 × tuning tiers 0–4: clean copy and exact stat-line, description, and runtime parity', () => {
    expect(ALL_ARMORY_WEAPONS).toHaveLength(60);
    const violations: string[] = [];

    for (const weaponId of ALL_ARMORY_WEAPON_IDS) {
      const base = armoryBaseWeapon(weaponId)!;
      const statDefs = weaponStatDefs(base);
      const statKeys = Object.keys(statDefs);

      for (let lv = 1; lv <= 5; lv++) {
        for (let tier = 0; tier <= 4; tier++) {
          const tuning: Record<string, number> = {};
          for (const k of statKeys) tuning[k] = tier;
          const build: WeaponBuild = { level: lv, tuning };
          const built = buildWeapon(base, build) as AdventureWeapon;
          const lines = weaponStatLines(base, build);

          checkCleanText(built.description, `weapon:${weaponId}:lv${lv}:T${tier}:desc`, violations);
          checkCleanText(
            built.shortDescription,
            `weapon:${weaponId}:lv${lv}:T${tier}:shortDesc`,
            violations
          );

          // Zero negative or contradictory 0% percentages in player-facing descriptions
          for (const [fieldName, text] of [
            ['description', built.description],
            ['shortDescription', built.shortDescription],
          ] as const) {
            if (/-\d+(?:\.\d+)?%|\b0%/.test(text)) {
              violations.push(
                `[${weaponId} Lv${lv} T${tier}] contradictory percentage in ${fieldName}: "${text}"`
              );
            }
          }

          // Every displayed stat tile in `weaponStatLines` must match `built.description` AND actual runtime effects/rules/modifiers
          const descNums = extractNumbers(built.description);
          for (const line of lines) {
            // Flag-style Lv 3+ boolean breakpoints (persist / holoFlip) and Lv 1-2 doubleClarity=0 are conditionally omitted
            if (line.key === 'persist' || line.key === 'holoFlip') continue;
            if (line.key === 'doubleClarity' && line.value === 0) continue;

            const displayed = formatStat(line.unit, line.value);
            const displayedNum = Number(displayed.replace(/[^0-9.]/g, ''));

            // Collateral damage stats display extra bonus above base (+2 blast/burn/ricochet, +4 laser) while description shows total
            const acceptedInDesc = [displayedNum];
            if (
              line.key === 'explosionDamage' ||
              line.key === 'burnDamage' ||
              line.key === 'ricochetDamage'
            ) {
              acceptedInDesc.push(Math.round((2 + line.value) * 10) / 10);
            } else if (line.key === 'laserDamage') {
              acceptedInDesc.push(Math.round((4 + line.value) * 10) / 10);
            }

            if (!acceptedInDesc.some(n => approxIn(descNums, n, 0.05))) {
              violations.push(
                `[${weaponId} Lv${lv} T${tier}] stat-tile vs description mismatch on "${line.key}": ` +
                  `WeaponExplainer stat tile shows "${displayed}" (value=${line.value}) but description is "${built.description}"`
              );
            }

            // Special check: if weapon emits `extendEvolutions`, description step count must match engine `Math.floor(ms / 3000)`!
            if (weaponId === 'catalyst-prism' && line.key === 'extend') {
              const extRule = (built.rules ?? [])
                .flatMap(r => r.effects)
                .find((e): e is Extract<Effect, { do: 'extendEvolutions' }> => e.do === 'extendEvolutions');
              if (extRule) {
                const enginePermSteps = Math.floor(extRule.ms / 3000);
                const stepMatch = built.description.match(/\+(\d+)\s+steps?/i);
                const claimedSteps = stepMatch ? Number(stepMatch[1]) : null;
                if (claimedSteps !== enginePermSteps) {
                  violations.push(
                    `[catalyst-prism Lv${lv} T${tier}] description claims "+${claimedSteps} step(s)" while ` +
                      `extendEvolutions(ms=${extRule.ms}) executes Math.floor(${extRule.ms}/3000) = +${enginePermSteps} step(s) on permanent evolutions`
                  );
                }
              }
            }
          }
        }
      }
    }

    expect(violations).toEqual([]);
  });

  it('audits weaponGuide.ts, weaponRoles.ts, and WEAPON_GROWTH vs NO_GROWTH honesty across all 60 weapons', () => {
    const validSynergySet = new Set<string>(SYNERGY_ATTR_IDS);
    const violations: string[] = [];

    for (const id of ALL_ARMORY_WEAPON_IDS) {
      const base = armoryBaseWeapon(id)!;
      const statDefs = weaponStatDefs(base);

      if (!hasWeaponGuide(id)) violations.push(`[${id}] missing WEAPON_GUIDE entry`);
      if (!hasWeaponRole(id)) violations.push(`[${id}] missing weaponRoles entry`);
      if (!weaponRole(id)) violations.push(`[${id}] empty weaponRole`);

      const guide = weaponGuide(id);
      checkCleanText(guide.tip, `weaponGuide:${id}:tip`, violations);
      if (guide.look) {
        checkCleanText(guide.look.text, `weaponGuide:${id}:look`, violations);
      }

      // Synergy profile references only valid 30-node IDs
      const profile = WEAPON_SYNERGY_PROFILES[id];
      if (!profile) {
        violations.push(`[${id}] missing WEAPON_SYNERGY_PROFILES entry`);
      } else {
        for (const attr of [...profile.enables, ...profile.payoffs, ...profile.anti]) {
          if (!validSynergySet.has(attr)) {
            violations.push(`[${id}] invalid synergy attr "${attr}" in WEAPON_SYNERGY_PROFILES`);
          }
        }
      }

      // Exact WEAPON_GROWTH XOR NO_GROWTH partition
      const growthList = WEAPON_GROWTH[id] ?? [];
      const hasGrowth = growthList.length > 0;
      const inNoGrowth = Object.prototype.hasOwnProperty.call(NO_GROWTH, id);
      if (hasGrowth && inNoGrowth) {
        violations.push(`[${id}] listed in BOTH WEAPON_GROWTH and NO_GROWTH`);
      }
      if (!hasGrowth && !inNoGrowth) {
        violations.push(`[${id}] listed in NEITHER WEAPON_GROWTH nor NO_GROWTH`);
      }

      // Every WEAPON_GROWTH track's stat keys and percentages must honestly match weaponStatDefs & `gives`
      for (let gi = 0; gi < growthList.length; gi++) {
        const g = growthList[gi];
        checkCleanText(`${g.look} ${g.gives}`, `weaponGrowth:${id}#${gi}`, violations);
        for (const [statKey, delta] of Object.entries(g.stat ?? {})) {
          if (!(statKey in statDefs)) {
            violations.push(
              `[weaponGrowth:${id}#${gi}] targets non-existent stat "${statKey}" (valid: [${Object.keys(statDefs).join(', ')}])`
            );
          }
          if (!approxIn(extractNumbers(g.gives), delta, 0.01)) {
            violations.push(
              `[weaponGrowth:${id}#${gi}] stat.${statKey}=+${delta} not reflected in gives="${g.gives}"`
            );
          }
        }
        if (g.compoundingMult !== undefined && g.compoundingMult > 1) {
          const pct = Math.round((g.compoundingMult - 1) * 100);
          const nums = extractNumbers(g.gives);
          if (!approxIn(nums, pct, 0.5) && !approxIn(nums, g.compoundingMult, 0.005)) {
            violations.push(
              `[weaponGrowth:${id}#${gi}] compoundingMult=${g.compoundingMult} (+${pct}%) missing from gives="${g.gives}"`
            );
          }
        }
      }

      // NO_GROWTH weapons must never make fake growth-track claims in weaponGuide.tip
      if (
        inNoGrowth &&
        /boost its .* chance by \+\d+%|up to \+\d+%.*chance|grow.*every \d+ .* in a row/i.test(guide.tip)
      ) {
        violations.push(`[weaponGuide:${id}] NO_GROWTH weapon claims a growth track in tip: "${guide.tip}"`);
      }
    }

    // Spot-check trick guide fixed constants match canonical TRICK_RULES
    expect(WEAPON_GUIDE['cursed-idol'].tip).toContain(`${TRICK_RULES.curseMs / 1000}`);
    expect(WEAPON_GUIDE['cursed-idol'].look?.text).toContain(`×${TRICK_RULES.curseMultiplier}`);
    expect(WEAPON_GUIDE['fog-lantern'].tip).toContain(`${TRICK_RULES.fogMs / 1000}`);
    expect(WEAPON_GUIDE['long-fuse'].tip).toContain(`${TRICK_RULES.fuseHotMs / 1000}`);
    expect(WEAPON_GUIDE['ice-block'].tip).toContain(`${TRICK_RULES.iceSets}`);
    expect(WEAPON_GUIDE['hot-potato'].look?.text).toContain(`${TRICK_RULES.potatoMs / 1000}`);
    expect(WEAPON_GUIDE.tightrope.tip).toContain(`${Math.round((1 - TRICK_RULES.offRopeMultiplier) * 100)}%`);

    expect(violations).toEqual([]);
  });

  it('PBT: mounted <WeaponExplainer defaultOpen> renders exact buildWeapon description, weaponStatLines tiles, and honest growth visibility', () => {
    fc.assert(
      fc.property(arbWeaponWithBuild, fc.integer({ min: 0, max: 3 }), (wb, growthStacks) => {
        const base = armoryBaseWeapon(wb.weaponId)!;
        const build: WeaponBuild = { level: wb.level, tuning: wb.tuning };
        const built = buildWeapon(base, build);
        const lines = weaponStatLines(base, build);
        const hasGrowth = (WEAPON_GROWTH[wb.weaponId]?.length ?? 0) > 0;
        const growth =
          hasGrowth && growthStacks > 0
            ? { [growthKey(wb.weaponId, 0)]: { stacks: growthStacks, progress: 0 } }
            : undefined;

        const view = render(
          wrap(
            <WeaponExplainer
              weapon={built}
              build={build}
              growth={growth}
              defaultOpen
              evolutionMode="preview"
              allEvolutionsUnlocked
            />
          )
        );

        const whatNode = view.getByTestId(`weapon-explainer-what-${wb.weaponId}`);
        expect(collectRawText(whatNode.props.children)).toBe(built.description);

        const allText = collectAllText(view.toJSON());
        const joined = allText.join(' ');
        const violations: string[] = [];
        checkCleanText(joined, `WeaponExplainer:${wb.weaponId}:lv${wb.level}`, violations);
        expect(violations).toEqual([]);

        // Every formatted stat value from `weaponStatLines` must appear on screen
        for (const line of lines) {
          const formatted = formatStat(line.unit, line.value);
          expect(allText.some(t => t.includes(formatted))).toBe(true);
        }

        // Growth section appears if and only if WEAPON_GROWTH[id] exists (zero fake growth for NO_GROWTH!)
        const growthBox = view.queryByTestId(`weapon-explainer-scaling-${wb.weaponId}`);
        expect(Boolean(growthBox)).toBe(hasGrowth);

        view.unmount();
      }),
      pbtParams({ numRuns: 24 })
    );
  });
});

// ─── 2. ALL 180 EVOLUTIONS — CONDITION / LIFECYCLE / MULT & % / CLARITY ────

const collectEvolutionRuntimeProfile = (evo: WeaponEvolutionDef) => {
  const mults = new Set<number>();
  const pcts = new Set<number>();
  const flats = new Set<number>();
  let hasDoubleTrigger = false;
  let hasEndEvolution = false;

  const addMult = (m: number) => {
    const r = Math.round(m * 1000) / 1000;
    mults.add(r);
    if (r > 1) pcts.add(Math.round((r - 1) * 100));
    if (r > 0 && r < 1) pcts.add(Math.round((1 - r) * 100));
  };
  const addPct = (p: number) => {
    pcts.add(Math.round(p * 100) / 100);
  };

  const scanEffect = (e: Effect) => {
    switch (e.do) {
      case 'damage':
        flats.add(e.amount);
        if (e.cap !== undefined) flats.add(e.cap);
        break;
      case 'coins':
        flats.add(e.amount);
        break;
      case 'time':
        flats.add(e.seconds);
        break;
      case 'spendTime':
        flats.add(e.seconds);
        (e.thenEffects ?? []).forEach(scanEffect);
        break;
      case 'freeze':
      case 'triggerShading':
      case 'extendEvolutions':
      case 'extendStagger':
      case 'advanceTricks':
      case 'simplify':
        flats.add(e.ms / 1000);
        break;
      case 'nextSetMultiplier':
        addMult(e.times);
        break;
      case 'doubleNext':
        hasDoubleTrigger = true;
        break;
      case 'endEvolution':
        hasEndEvolution = true;
        break;
      case 'addFightMult':
        if (e.mode === 'add') {
          addPct(e.amount * 100);
          addMult(1 + e.amount);
        } else {
          addMult(e.amount);
        }
        if (e.cap !== undefined) addMult(e.cap);
        break;
      case 'addFightScaling':
        if (e.multiply !== undefined) addMult(e.multiply);
        if (e.amount !== undefined) {
          flats.add(e.amount);
          if (e.amount < 1) {
            addPct(e.amount * 100);
            addMult(1 + e.amount);
          }
          if (e.stat === 'echoChance' || e.stat === 'wildChance' || e.stat === 'hintBridgeChance') {
            addPct(e.amount);
          }
        }
        if (e.cap !== undefined) {
          flats.add(e.cap);
          if (e.stat === 'echoChance' || e.stat === 'wildChance' || e.stat === 'hintBridgeChance') {
            addPct(e.cap);
          } else if (e.cap > 1) {
            addMult(e.cap);
          } else if (e.cap > 0 && e.cap < 1) {
            addPct(e.cap * 100);
          }
        }
        break;
      case 'scaleSlotPower':
      case 'multiplyCardPower':
        addMult(e.factor);
        if (e.minAdd !== undefined) flats.add(e.minAdd);
        break;
      case 'widenParryWindow':
        addPct(e.pct);
        break;
      case 'drainSlotPower':
        if (e.damageMult !== undefined) addMult(e.damageMult);
        if (e.coinMult !== undefined) addMult(e.coinMult);
        if (e.fightMultPerTen !== undefined) {
          addPct(e.fightMultPerTen * 100);
          addMult(1 + e.fightMultPerTen);
        }
        break;
      case 'drainHolo':
        if (e.damageEach !== undefined) flats.add(e.damageEach);
        if (e.slotBonusEach !== undefined) flats.add(e.slotBonusEach);
        if (e.fightMultEach !== undefined) {
          addPct(e.fightMultEach * 100);
          addMult(1 + e.fightMultEach);
        }
        (e.thenEffects ?? []).forEach(scanEffect);
        break;
      case 'snapAllLinks':
        flats.add(e.damagePerLink);
        if (e.fightMultPerLink !== undefined) {
          addPct(e.fightMultPerLink * 100);
          addMult(1 + e.fightMultPerLink);
        }
        break;
      case 'resetCombo':
        if (e.damagePerStep !== undefined) flats.add(e.damagePerStep);
        if (e.fightMultPerStep !== undefined) {
          addPct(e.fightMultPerStep * 100);
          addMult(1 + e.fightMultPerStep);
        }
        (e.thenEffects ?? []).forEach(scanEffect);
        break;
      case 'resetSnowball':
        flats.add(e.damagePerStack);
        if (e.fightMultPerStack !== undefined) {
          addPct(e.fightMultPerStack * 100);
          addMult(1 + e.fightMultPerStack);
        }
        break;
      case 'shatterGlass':
        if (e.nextSetMult !== undefined) addMult(e.nextSetMult);
        break;
      case 'forfeitShield':
      case 'quenchFires':
      case 'spendCoins':
      case 'forfeitGrace':
      case 'forfeitHints':
      case 'cutMaxHearts':
      case 'sacrificeHeart':
      case 'quenchShading':
      case 'sacrificeDecoy':
        if ('thenEffects' in e && e.thenEffects) e.thenEffects.forEach(scanEffect);
        break;
    }
  };

  const scanRule = (r: Rule) => {
    for (const c of r.when ?? []) {
      if (c.kind === 'chance') {
        addPct(c.pct);
        if (c.bonusPerStack) {
          addPct(c.bonusPerStack.pctPerStack);
          if (c.bonusPerStack.maxPct !== undefined) addPct(c.bonusPerStack.maxPct);
        }
      }
      if (c.kind === 'fightMultAtLeast') addMult(c.mult);
    }
    r.effects.forEach(scanEffect);
  };

  (evo.openingEffects ?? []).forEach(scanEffect);
  (evo.onAscend ?? []).forEach(scanEffect);
  (evo.source.rules ?? []).forEach(scanRule);

  const m: Modifiers | undefined = evo.source.modifiers;
  if (m) {
    for (const cm of m.conditionalMultiplier ?? []) {
      addMult(cm.multiplier);
      for (const c of cm.when) if (c.kind === 'chance') addPct(c.pct);
    }
    for (const sm of m.setMultPerScale ?? []) {
      if (sm.mode === 'compounding') addMult(sm.perUnit);
      else {
        addPct(sm.perUnit * 100);
        addMult(1 + sm.perUnit);
      }
      if (sm.cap !== undefined) addMult(sm.cap);
    }
    if (m.compoundingMult !== undefined) addMult(m.compoundingMult);
    if (m.holoMultBonus !== undefined) {
      addPct(m.holoMultBonus * 100);
      addMult(1 + m.holoMultBonus);
      addMult(1.2 + m.holoMultBonus);
    }
    if (m.blastMult !== undefined) addMult(m.blastMult);
    if (m.burnMult !== undefined) addMult(m.burnMult);
    if (m.echoDamageMult !== undefined) addMult(m.echoDamageMult);
    if (m.rainbowMultiplierBonus !== undefined) {
      addPct(m.rainbowMultiplierBonus * 100);
      addMult(1 + m.rainbowMultiplierBonus);
    }
    if (m.earlySetMultPenalty) addMult(m.earlySetMultPenalty.mult);
    if (m.otherEvoDurationScale !== undefined) {
      addMult(m.otherEvoDurationScale);
      addPct(m.otherEvoDurationScale * 100);
    }
    for (const k of [
      'holoChance',
      'clockSlowPct',
      'coinPercent',
      'doubleClarityChance',
      'wildChance',
      'twinChance',
      'fogChance',
      'curseChance',
      'thornChance',
      'decoyChance',
      'fuseChance',
    ] as const) {
      const val = m[k];
      if (typeof val === 'number') addPct(val);
    }
    if (m.ricochetCircleBonus) {
      addPct(m.ricochetCircleBonus.pct);
      addPct(m.ricochetCircleBonus.maxPct);
    }
    if (m.ricochetCompactRebounce) {
      addPct(m.ricochetCompactRebounce.pctPerMissingSlot);
      addPct(m.ricochetCompactRebounce.maxPct);
    }
    if (m.mirrorSymmetricAxis) addPct(m.mirrorSymmetricAxis.holoChancePct);
    if (m.matchLockedCursesWithHeart) addMult(m.matchLockedCursesWithHeart.damageMult);
    if (m.clarityLockSameNumber) addMult(m.clarityLockSameNumber.sameNumberMult);
    if (m.evoLocalEchoChancePerStack) {
      addPct(m.evoLocalEchoChancePerStack.pctPerEcho);
      addPct(m.evoLocalEchoChancePerStack.maxPct);
    }
    if (m.offRopeBonus !== undefined) {
      addPct(m.offRopeBonus * 100);
      addMult(0.7 + m.offRopeBonus);
    }
    if (m.curseMultiplierBonus !== undefined) {
      addPct(m.curseMultiplierBonus * 100);
      addMult(1.35 + m.curseMultiplierBonus);
    }
    if (m.chestWipeDoubleAndRespawn) addMult(2);
    if (m.understudyDoubleLeftInShading) addMult(2);
    for (const em of m.evoMultiplier ?? []) {
      if (em.formula.kind === 'exp') addMult(em.formula.base);
      if (em.formula.kind === 'mul') addMult(em.formula.coeff);
      if ('coeff' in em.formula && em.formula.coeff !== undefined) flats.add(em.formula.coeff);
      for (const c of em.when ?? []) {
        if (c.kind === 'chance') addPct(c.pct);
      }
    }
    for (const ed of m.evoDamage ?? []) {
      if (ed.formula.kind === 'add') {
        flats.add(ed.formula.base);
        if (ed.formula.step !== undefined) flats.add(ed.formula.step);
      } else if ('coeff' in ed.formula && ed.formula.coeff !== undefined) {
        flats.add(ed.formula.coeff);
      }
    }
    // `cancelEchoIgnitions` calls `endEvolution(d, 'cascade-core')` in `src/adventure/engine/run.ts`
    if (m.cancelEchoIgnitions) hasEndEvolution = true;
  }

  return { mults, pcts, flats, hasDoubleTrigger, hasEndEvolution };
};

describe('PBT 2.0 Copy Truth — 2. All 180 Weapon Evolutions', () => {
  it('condition number, consecutive, and exclude truth across all 180 evolutions (default & colorblind)', () => {
    expect(WEAPON_EVOLUTIONS).toHaveLength(180);
    const violations: string[] = [];

    for (const evo of WEAPON_EVOLUTIONS) {
      const c: EvolutionCondition = evo.condition;
      const ct = evo.conditionText;
      const cs = evo.conditionShort ?? '';

      checkCleanText(ct, `evo:${evo.id}:conditionText`, violations);
      if (cs) checkCleanText(cs, `evo:${evo.id}:conditionShort`, violations);

      const numsT = extractNumbers(ct);
      const numsS = extractNumbers(cs);
      const allowedNums = new Set<number>();

      // Forward check: every numeric requirement in `condition` must appear in `conditionText` & `conditionShort`
      if ('target' in c && c.target !== undefined) {
        allowedNums.add(c.target);
        if (!approxIn(numsT, c.target)) {
          violations.push(`[${evo.id}] conditionText "${ct}" missing condition.target=${c.target}`);
        }
        if (cs && !approxIn(numsS, c.target)) {
          violations.push(`[${evo.id}] conditionShort "${cs}" missing condition.target=${c.target}`);
        }
      }
      if ('setsRequired' in c && c.setsRequired !== undefined) {
        allowedNums.add(c.setsRequired);
        if (!approxIn(numsT, c.setsRequired)) {
          violations.push(
            `[${evo.id}] conditionText "${ct}" missing condition.setsRequired=${c.setsRequired}`
          );
        }
        if (cs && !approxIn(numsS, c.setsRequired)) {
          violations.push(
            `[${evo.id}] conditionShort "${cs}" missing condition.setsRequired=${c.setsRequired}`
          );
        }
      }
      if ('minCombo' in c) {
        allowedNums.add(c.minCombo);
        if (!approxIn(numsT, c.minCombo)) {
          violations.push(`[${evo.id}] conditionText "${ct}" missing minCombo=${c.minCombo}`);
        }
        if (cs && !approxIn(numsS, c.minCombo)) {
          violations.push(`[${evo.id}] conditionShort "${cs}" missing minCombo=${c.minCombo}`);
        }
      }
      if ('withinMs' in c) {
        const sec = c.withinMs / 1000;
        allowedNums.add(sec);
        if (!approxIn(numsT, sec)) {
          violations.push(`[${evo.id}] conditionText "${ct}" missing withinMs=${sec}s`);
        }
      }
      if ('minGapMs' in c) {
        const sec = c.minGapMs / 1000;
        allowedNums.add(sec);
        if (!approxIn(numsT, sec)) {
          violations.push(`[${evo.id}] conditionText "${ct}" missing minGapMs=${sec}s`);
        }
      }
      if ('threshold' in c) {
        allowedNums.add(c.threshold);
        if (
          (c.check === 'board_at_least' ||
            c.check === 'board_at_most' ||
            c.check === 'graces_held_at_least') &&
          !approxIn(numsT, c.threshold)
        ) {
          violations.push(`[${evo.id}] conditionText "${ct}" missing threshold=${c.threshold}`);
        }
      }
      if ('altSetsTarget' in c) {
        allowedNums.add(c.altSetsTarget);
        if (!approxIn(numsT, c.altSetsTarget)) {
          violations.push(`[${evo.id}] conditionText "${ct}" missing altSetsTarget=${c.altSetsTarget}`);
        }
        if (cs && !approxIn(numsS, c.altSetsTarget)) {
          violations.push(`[${evo.id}] conditionShort "${cs}" missing altSetsTarget=${c.altSetsTarget}`);
        }
      }
      if ('diffCount' in c) {
        allowedNums.add(c.diffCount);
        if (!c.onlyDiffAttr && !approxIn(numsT, c.diffCount)) {
          violations.push(`[${evo.id}] conditionText "${ct}" missing diffCount=${c.diffCount}`);
        }
      }
      if ('value' in c && c.value !== undefined) allowedNums.add(c.value);

      // Implicit valid literals for specific condition shapes
      if (c.kind === 'trait_cycle' || (c.kind === 'number_set' && c.mode === 'diff')) {
        allowedNums.add(1);
        allowedNums.add(2);
        allowedNums.add(3);
      }
      if (
        (c.kind === 'shape_set' && c.shape === 'all_diff') ||
        c.kind === 'rainbow_set' ||
        (c.kind === 'board_state' && c.setsRequired === undefined) ||
        (c.kind === 'combo_reach' && c.setsRequired === undefined) ||
        (c.kind === 'understudy_mirror' && c.target === undefined)
      ) {
        allowedNums.add(3);
      }

      // Reverse check: no stray/contradictory numbers in conditionText or conditionShort
      for (const n of numsT) {
        if (!approxIn(allowedNums, n)) {
          violations.push(`[${evo.id}] conditionText "${ct}" has unbacked number ${n}`);
        }
      }
      for (const n of numsS) {
        if (!approxIn(allowedNums, n)) {
          violations.push(`[${evo.id}] conditionShort "${cs}" has unbacked number ${n}`);
        }
      }

      // Consecutive & Exclude parity
      if ('consecutive' in c && c.consecutive && !/in a row|streak|consecutive/i.test(ct)) {
        violations.push(`[${evo.id}] consecutive=true missing from conditionText "${ct}"`);
      }
      if (
        c.kind !== 'clean_streak' &&
        c.kind !== 'trait_cycle' &&
        /in a row|consecutive/i.test(ct) &&
        !('consecutive' in c && c.consecutive)
      ) {
        violations.push(`[${evo.id}] conditionText "${ct}" claims consecutive but condition.consecutive is falsy`);
      }
      if ('exclude' in c && c.exclude && !/without|no |non-/i.test(ct)) {
        violations.push(`[${evo.id}] exclude=true missing from conditionText "${ct}"`);
      }

      // Dynamic CVD-safe formatter parity (both normal and colorblind)
      for (const cb of [false, true]) {
        checkCleanText(evolutionConditionText(evo, cb), `evo:${evo.id}:fmtText:cb=${cb}`, violations);
        checkCleanText(evolutionConditionShort(evo, cb), `evo:${evo.id}:fmtShort:cb=${cb}`, violations);
      }
    }

    expect(violations).toEqual([]);
  });

  it('lifecycle copy, runtime termination, and onAscend truth across all 180 evolutions', () => {
    const violations: string[] = [];

    for (const evo of WEAPON_EVOLUTIONS) {
      const lc = resolveEvolutionLifecycle(evo);
      const vm = buildWeaponEvolutionVM(evo, { labTier: 2 });
      const profile = collectEvolutionRuntimeProfile(evo);
      const dseCopy = resolveDamageSourceCopy({ sourceId: `evo:${evo.id}` });
      const combined = `${evo.tagline} ${evo.shortVerb ?? ''}`;

      if (lc === 'one_shot') {
        if (!vm.oneShot || vm.permanent || vm.durationSec !== null) {
          violations.push(`[${evo.id}] one_shot VM flags broken: ${JSON.stringify({ oneShot: vm.oneShot, permanent: vm.permanent, durationSec: vm.durationSec })}`);
        }
        if (!/\b(end|ends|once|one-shot|1-shot|single|next match|then ends|immediately|instant|finisher)\b/i.test(combined)) {
          violations.push(`[${evo.id}] one_shot evolution does not indicate 1-shot/ends in copy: "${combined}"`);
        }
        if (!profile.hasEndEvolution) {
          violations.push(`[${evo.id}] one_shot evolution has NO runtime endEvolution termination hook`);
        }
        if (evo.onAscend && evo.onAscend.length > 0) {
          violations.push(`[${evo.id}] one_shot evolution has dead onAscend effects`);
        }
      } else if (lc === 'permanent') {
        if (!vm.permanent || vm.oneShot || vm.durationSec !== null) {
          violations.push(`[${evo.id}] permanent VM flags broken: ${JSON.stringify({ oneShot: vm.oneShot, permanent: vm.permanent, durationSec: vm.durationSec })}`);
        }
        if (/\bthen ends?\b|\bonce and ends?\b|1-shot|one-shot|\blasts \d+s\b/i.test(combined)) {
          violations.push(`[${evo.id}] permanent evolution claims 1-shot/timed expiry: "${combined}"`);
        }
        // Check any "for Ns" phrase on a permanent evolution is backed by a timed board effect (shading/freeze/simplify), NEVER an evolution timer!
        const forSecMatches = [...combined.matchAll(/\bfor\s+(\d+(?:\.\d+)?)s\b/gi)];
        const hasTimedBoardEffect = [
          ...(evo.openingEffects ?? []),
          ...(evo.onAscend ?? []),
          ...(evo.source.rules ?? []).flatMap(r => r.effects),
        ].some(
          e => e.do === 'triggerShading' || e.do === 'freeze' || e.do === 'simplify'
        );
        for (const fm of forSecMatches) {
          const sec = Number(fm[1]);
          if (!hasTimedBoardEffect || !approxIn(profile.flats, sec, 0.01)) {
            violations.push(
              `[${evo.id}] permanent evolution claims "${fm[0]}" without matching timed board effect (tagline="${evo.tagline}")`
            );
          }
        }
        if ((!evo.onAscend || evo.onAscend.length === 0) && !evo.evoScaling) {
          violations.push(`[${evo.id}] permanent evolution missing onAscend effects or evoScaling`);
        }
        if (!/permanent/i.test(dseCopy.what) || /\blasts \d+s\b/i.test(dseCopy.what)) {
          violations.push(`[${evo.id}] DamageSourceExplainer copy misrepresents permanent lifecycle: "${dseCopy.what}"`);
        }
      } else {
        violations.push(`[${evo.id}] unexpected legacy 'timed' lifecycle found`);
      }
    }

    expect(violations).toEqual([]);
  });

  it('bidirectionally verifies multipliers, percentages, durations, cadences, and flat values across all 180 evolutions', () => {
    const violations: string[] = [];

    for (const evo of WEAPON_EVOLUTIONS) {
      const profile = collectEvolutionRuntimeProfile(evo);
      const allRuntimeNums = collectRuntimeNumbers({
        rules: evo.source.rules,
        modifiers: evo.source.modifiers,
        openingEffects: evo.openingEffects,
        onAscend: evo.onAscend,
        condition: evo.condition,
      });

      // 1. Forward: every ×N and N% in tagline & shortVerb must exist in runtime profile
      for (const [field, text] of [
        ['tagline', evo.tagline],
        ...(evo.shortVerb ? ([['shortVerb', evo.shortVerb]] as const) : []),
      ] as const) {
        for (const mm of extractMultipliers(text)) {
          // `2× trigger` is shorthand for `doubleNext`
          if (mm.val === 2 && profile.hasDoubleTrigger && /2×\s*trigger|trigger.*2×/i.test(text)) {
            continue;
          }
          if (!approxIn(profile.mults, mm.val, 0.005)) {
            violations.push(
              `[${evo.id}] ${field} claims "${mm.raw}" but runtime mults=[${[...profile.mults].join(', ')}] ("${text}")`
            );
          }
        }
        for (const pm of extractPercentages(text)) {
          if (!approxIn(profile.pcts, pm.val, 0.5)) {
            violations.push(
              `[${evo.id}] ${field} claims "${pm.raw}" but runtime pcts=[${[...profile.pcts].join(', ')}] ("${text}")`
            );
          }
        }
      }

      // 2. Cross-check shortVerb multipliers & percentages agree with tagline
      if (evo.shortVerb) {
        const tlNums = extractNumbers(evo.tagline);
        for (const mm of extractMultipliers(evo.shortVerb)) {
          const ok =
            approxIn(tlNums, mm.val, 0.01) ||
            approxIn(tlNums, Math.round((mm.val - 1) * 100), 0.5) ||
            (mm.val === 2 && /double|twice/i.test(evo.tagline)) ||
            (mm.val === 3 && /triple/i.test(evo.tagline));
          if (!ok) {
            violations.push(
              `[${evo.id}] shortVerb "${evo.shortVerb}" multiplier ${mm.raw} disagrees with tagline "${evo.tagline}"`
            );
          }
        }
        for (const pm of extractPercentages(evo.shortVerb)) {
          const ok =
            approxIn(tlNums, pm.val, 0.5) ||
            approxIn(tlNums, 1 + pm.val / 100, 0.01) ||
            approxIn(tlNums, 1 - pm.val / 100, 0.01);
          if (!ok) {
            violations.push(
              `[${evo.id}] shortVerb "${evo.shortVerb}" percentage ${pm.raw} disagrees with tagline "${evo.tagline}"`
            );
          }
        }
      }

      // 3. Reverse: every primary numeric value in openingEffects / rules / modifiers must be honestly reflected in tagline
      const tlNums = extractNumbers(evo.tagline);
      const checkTaglineHas = (val: number, desc: string, alts: number[] = []) => {
        if ([val, ...alts].some(c => approxIn(tlNums, c, 0.01))) return;
        if (val === 2 && /double|twice/i.test(evo.tagline)) return;
        violations.push(`[${evo.id}] runtime ${desc} not reflected in tagline "${evo.tagline}"`);
      };

      const auditEffect = (e: Effect, where: string) => {
        switch (e.do) {
          case 'damage':
            if (e.amount > 0) checkTaglineHas(e.amount, `${where}:damage(${e.amount})`);
            break;
          case 'coins':
            if (e.amount > 0) checkTaglineHas(e.amount, `${where}:coins(${e.amount})`);
            break;
          case 'time':
            checkTaglineHas(e.seconds, `${where}:time(${e.seconds}s)`);
            break;
          case 'spendTime':
            checkTaglineHas(e.seconds, `${where}:spendTime(${e.seconds}s)`);
            (e.thenEffects ?? []).forEach(x => auditEffect(x, where));
            break;
          case 'freeze':
            checkTaglineHas(e.ms / 1000, `${where}:freeze(${e.ms / 1000}s)`);
            break;
          case 'triggerShading':
            checkTaglineHas(e.ms / 1000, `${where}:triggerShading(${e.ms / 1000}s)`);
            break;
          case 'nextSetMultiplier':
            checkTaglineHas(e.times, `${where}:nextSetMultiplier(×${e.times})`, [
              Math.round((e.times - 1) * 100),
            ]);
            break;
          case 'addFightMult':
            if (e.mode === 'add') {
              checkTaglineHas(Math.round(e.amount * 100), `${where}:multAdd(+${Math.round(e.amount * 100)}%)`, [
                Math.round((1 + e.amount) * 100) / 100,
              ]);
            } else {
              checkTaglineHas(e.amount, `${where}:multX(×${e.amount})`, [Math.round((e.amount - 1) * 100)]);
            }
            break;
          case 'addFightScaling':
            if (e.multiply !== undefined) {
              checkTaglineHas(e.multiply, `${where}:scale(${e.stat}×${e.multiply})`, [
                Math.round((e.multiply - 1) * 100),
              ]);
            }
            if (e.amount !== undefined && e.amount > 0) {
              const alts =
                e.amount < 1
                  ? [Math.round(e.amount * 100), Math.round((1 + e.amount) * 100) / 100]
                  : [];
              checkTaglineHas(e.amount, `${where}:scale(${e.stat}+${e.amount})`, alts);
            }
            break;
          case 'scaleSlotPower':
            checkTaglineHas(e.factor, `${where}:scaleSlotPower(×${e.factor})`, [
              Math.round((e.factor - 1) * 100),
            ]);
            break;
          case 'multiplyCardPower':
            checkTaglineHas(e.factor, `${where}:multiplyCardPower(×${e.factor})`, [
              Math.round((e.factor - 1) * 100),
            ]);
            break;
          case 'empowerSlots':
            checkTaglineHas(e.amount, `${where}:empowerSlots(+${e.amount})`);
            break;
          case 'empowerBoard':
            checkTaglineHas(e.amount, `${where}:empowerBoard(+${e.amount})`);
            break;
          case 'widenParryWindow':
            checkTaglineHas(e.pct, `${where}:widenParryWindow(+${e.pct}%)`);
            break;
          case 'spendCoins':
            checkTaglineHas(e.amount, `${where}:spendCoins(${e.amount})`);
            (e.thenEffects ?? []).forEach(x => auditEffect(x, where));
            break;
          case 'drainHolo':
            if (e.damageEach) checkTaglineHas(e.damageEach, `${where}:drainHolo.dmg(${e.damageEach})`);
            if (e.slotBonusEach) checkTaglineHas(e.slotBonusEach, `${where}:drainHolo.slot(${e.slotBonusEach})`);
            if (e.fightMultEach) {
              checkTaglineHas(Math.round(e.fightMultEach * 100), `${where}:drainHolo.mult`, [
                Math.round((1 + e.fightMultEach) * 100) / 100,
              ]);
            }
            (e.thenEffects ?? []).forEach(x => auditEffect(x, where));
            break;
          case 'snapAllLinks':
            if (e.damagePerLink > 0) checkTaglineHas(e.damagePerLink, `${where}:snapAllLinks(${e.damagePerLink})`);
            if (e.fightMultPerLink) {
              checkTaglineHas(Math.round(e.fightMultPerLink * 100), `${where}:snapAllLinks.mult`, [
                Math.round((1 + e.fightMultPerLink) * 100) / 100,
              ]);
            }
            break;
          case 'resetCombo':
            if (e.damagePerStep) checkTaglineHas(e.damagePerStep, `${where}:resetCombo.dmg(${e.damagePerStep})`);
            if (e.fightMultPerStep) {
              checkTaglineHas(Math.round(e.fightMultPerStep * 100), `${where}:resetCombo.mult`, [
                Math.round((1 + e.fightMultPerStep) * 100) / 100,
              ]);
            }
            (e.thenEffects ?? []).forEach(x => auditEffect(x, where));
            break;
          case 'resetSnowball':
            if (e.damagePerStack > 0) checkTaglineHas(e.damagePerStack, `${where}:resetSnowball.dmg(${e.damagePerStack})`);
            if (e.fightMultPerStack) {
              checkTaglineHas(Math.round(e.fightMultPerStack * 100), `${where}:resetSnowball.mult`, [
                Math.round((1 + e.fightMultPerStack) * 100) / 100,
              ]);
            }
            break;
          case 'forfeitShield':
          case 'quenchFires':
          case 'forfeitGrace':
          case 'forfeitHints':
          case 'cutMaxHearts':
          case 'sacrificeHeart':
          case 'quenchShading':
          case 'sacrificeDecoy':
            if ('thenEffects' in e && e.thenEffects) e.thenEffects.forEach(x => auditEffect(x, where));
            break;
        }
      };

      (evo.openingEffects ?? []).forEach(e => auditEffect(e, 'opening'));
      for (const r of evo.source.rules ?? []) {
        if (r.everyNth !== undefined) checkTaglineHas(r.everyNth, `rule.everyNth(${r.everyNth})`);
        for (const c of r.when ?? []) {
          if (c.kind === 'chance') checkTaglineHas(c.pct, `chance(${c.pct}%)`);
        }
        r.effects.forEach(e => auditEffect(e, 'rule'));
      }
      const m = evo.source.modifiers;
      if (m) {
        if (m.compoundingMult !== undefined) {
          checkTaglineHas(m.compoundingMult, `mod.compoundingMult(×${m.compoundingMult})`, [
            Math.round((m.compoundingMult - 1) * 100),
          ]);
        }
        if (m.holoMultBonus !== undefined) {
          checkTaglineHas(Math.round(m.holoMultBonus * 100), `mod.holoMultBonus`, [
            Math.round((1 + m.holoMultBonus) * 100) / 100,
            Math.round((1.2 + m.holoMultBonus) * 100) / 100,
          ]);
        }
        if (m.blastMult !== undefined) {
          checkTaglineHas(m.blastMult, `mod.blastMult(×${m.blastMult})`, [Math.round((m.blastMult - 1) * 100)]);
        }
        if (m.burnMult !== undefined) {
          checkTaglineHas(m.burnMult, `mod.burnMult(×${m.burnMult})`, [Math.round((m.burnMult - 1) * 100)]);
        }
        if (m.echoDamageMult !== undefined) {
          checkTaglineHas(m.echoDamageMult, `mod.echoDamageMult(×${m.echoDamageMult})`, [
            Math.round((m.echoDamageMult - 1) * 100),
          ]);
        }
        for (const cm of m.conditionalMultiplier ?? []) {
          checkTaglineHas(cm.multiplier, `mod.conditionalMultiplier(×${cm.multiplier})`, [
            Math.round((cm.multiplier - 1) * 100),
            Math.round((1 - cm.multiplier) * 100),
          ]);
        }
        for (const cd of m.conditionalDamage ?? []) {
          checkTaglineHas(cd.amount, `mod.conditionalDamage(+${cd.amount})`);
        }
        for (const sm of m.setMultPerScale ?? []) {
          if (sm.mode === 'compounding') {
            checkTaglineHas(sm.perUnit, `mod.setMultPerScale(×${sm.perUnit})`, [
              Math.round((sm.perUnit - 1) * 100),
            ]);
          } else {
            checkTaglineHas(Math.round(sm.perUnit * 100), `mod.setMultPerScale(+${Math.round(sm.perUnit * 100)}%)`, [
              Math.round((1 + sm.perUnit) * 100) / 100,
            ]);
          }
        }
      }

      // Check durations (`Ns`) in tagline exist in runtime
      for (const sm of evo.tagline.matchAll(/\b(\d+(?:\.\d+)?)s\b/g)) {
        const sec = Number(sm[1]);
        if (!approxIn(allRuntimeNums, sec, 0.01)) {
          violations.push(`[${evo.id}] tagline claims "${sm[0]}" not backed by runtime spec ("${evo.tagline}")`);
        }
      }
    }

    expect(violations).toEqual([]);
  });

  it('enforces clean 5% intervals, 1-sentence <=155 char clarity, <=58 char shortVerb, and evolutionViewModel fidelity across all 180 evolutions', () => {
    const violations: string[] = [];

    for (const evo of WEAPON_EVOLUTIONS) {
      const vm = buildWeaponEvolutionVM(evo, { labTier: 0 });
      const tagline = evo.tagline.trim();

      if (tagline.length > 155) {
        violations.push(`[${evo.id}] tagline length ${tagline.length} > 155`);
      }
      if (isMultiSentence(tagline)) {
        violations.push(`[${evo.id}] multi-sentence tagline: "${tagline}"`);
      }
      if (evo.shortVerb && evo.shortVerb.length > 58) {
        violations.push(`[${evo.id}] shortVerb length ${evo.shortVerb.length} > 58 ("${evo.shortVerb}")`);
      }
      if (vm.effectText !== evo.tagline) {
        violations.push(`[${evo.id}] evolutionViewModel.effectText drifted from tagline`);
      }

      for (const pm of extractPercentages(`${evo.tagline} ${evo.shortVerb ?? ''}`)) {
        if (!isMultipleOf5(pm.val)) {
          violations.push(`[${evo.id}] non-5% interval "${pm.raw}" in copy`);
        }
      }
      for (const r of evo.source.rules ?? []) {
        for (const c of r.when ?? []) {
          if (c.kind === 'chance' && !isMultipleOf5(c.pct)) {
            violations.push(`[${evo.id}] non-5% rule chance ${c.pct}%`);
          }
        }
      }
    }

    expect(violations).toEqual([]);
  });
});

// ─── 3. ALL 14 FIGHTERS × 20 PASSIVES × 42 SCALING PASSIVES × SKILL TREES ──

/** Verified engine constants for the 14 imperative Glass Cannon keystones (`src/adventure/engine/passives.ts:2415-2612`). */
const GLASS_KEYSTONE_ENGINE_NUMS: Readonly<Record<string, readonly number[]>> = {
  'tabby-glass-1': [1, 1.75, 12, 1.15],
  'fox-glass-1': [1, 2, 1.8, 2.4],
  'panda-glass-1': [1, 2, 45, 2],
  'penguin-glass-1': [1, 2, 2.5],
  'corgi-glass-1': [1, 1.5],
  'axolotl-glass-1': [1, 2, 2.5, 1.2],
  'turtle-glass-1': [1, 1.6, 2.5, 1.2],
  'drake-glass-1': [1, 1.75, 2.75, 2],
  'frog-glass-1': [1, 2, 1.6, 3, 2.4, 25],
  'raccoon-glass-1': [1, 2.25, 10, 10],
  'octopus-glass-1': [1, 60, 1.5],
  'jellyfish-glass-1': [1, 1.85, 2, 2.6, 30],
  'viper-glass-1': [1, 1.8, 2, 1.75, 3, 2.5],
  'hare-glass-1': [1, 35, 1.5],
  'monkey-glass-1': [1, 4.5, 1.5],
};

/** Verified imperative passiveTuning handler numbers in `src/adventure/engine/passives.ts`. */
const IMPERATIVE_NODE_ENGINE_NUMS: Readonly<Record<string, readonly number[]>> = {
  'turtle-b2-2': [4, 1.2], // Holo card definition: +4 & ×1.2 (`BASE_RULES.holoCardBonus/holoCardMult`)
  'frog-cap-1': [8, 1.25], // `passives.ts:1851-1852` Grand Symphony descending octave +8 & ×1.25
  'octopus-b1-1': [100], // Unconditional 2nd rule = 100% chance when tapped 3rd
  'octopus-cap-1': [2], // `passives.ts:1961-1962` doubleFirstAndThird applies baseFocalMult (×2)
  'jellyfish-b5-2': [28], // Two +14 rules stack at Tier 2 = +28
  'viper-b2-1': [2], // `passives.ts:2831` windupDoubleCoil = 2×
  'viper-b4-1': [3], // `PASSIVE_TUNING.coiled_ambush['viper.chainWindowMs'] = 3000` (3s)
  'hare-b1-2': [0.9, 1.3, 2], // `passives.ts:2329,2336` Half-Beat 900..1300ms adds +2 Harmony
  'hare-b5-1': [2], // Two +1 empowerBoard rules stack at Harmony 3+ = +2
};

describe('PBT 2.0 Copy Truth — 3. Fighters, Core Passives, Scaling Passives & Skill Trees', () => {
  it('bidirectionally audits every skill tree node across all 14 fighters: runtime numbers, caps, tuning, and permanent-evo extend liveness vs text', () => {
    expect(SKILL_NODES.length).toBeGreaterThan(200);
    const knownTuningKeys = new Set<string>();
    for (const m of Object.values(PASSIVE_TUNING)) {
      for (const k of Object.keys(m)) knownTuningKeys.add(k);
    }

    const violations: string[] = [];

    // Live permanent-evolution probe so `extendEvolutions` liveness tests real engine behavior
    // across separate reducer drafts (including fractional ms accumulation).
    const probeEvo = WEAPON_EVOLUTIONS.find(
      evo => isPermanentEvolution(evo) && evo.weaponId !== 'understudy'
    )!;
    const evoHooks: FightHooks = {
      autoSet: () => false,
      burnPending: () => 0,
      applyEffect: (d, eff, label, ownerWeaponId) => applyEffect(d, eff, label, ownerWeaponId),
      endEvolution: (d, weaponId) => endEvolution(d, weaponId),
      extendEvolutions: (d, ms, scope, ownerWeaponId) =>
        extendEvolutions(d, ms, scope, ownerWeaponId),
    };
    const baseEvoFight = runReducer(
      startPbtFight({
        seed: 42,
        weapons: [{ id: probeEvo.weaponId, level: 3 }],
        equippedEvolutions: { [probeEvo.weaponId]: probeEvo.id },
        levelId: SANDBOX_LEVEL_ID,
        timed: 'untimed',
        sandbox: true,
        foeHp: 100_000,
      }),
      { type: 'DEV_TRIGGER_EVO', weaponId: probeEvo.weaponId }
    );
    const baseEvoTracker = baseEvoFight.weaponEvolutions.find(e => e.evoId === probeEvo.id)!;

    for (const node of SKILL_NODES) {
      checkCleanText(node.text, `skillNode:${node.id}`, violations);
      if (node.scalingPassiveId) continue;

      const textNums = extractNumbers(node.text);
      const checkTextReflects = (val: number, desc: string, alts: number[] = []) => {
        if ([val, ...alts].some(c => approxIn(textNums, c, 0.01))) return;
        // Natural English synonyms for 1 ("a heart" / "it right back" / "Missing a heart")
        if (val === 1 && /\b(a|an|it|one|once|single|first)\b/i.test(node.text)) return;
        if (val === 2 && /\b(twice|double|both|two)\b/i.test(node.text)) return;
        violations.push(`[${node.id}] (${node.fighter} - ${node.name}) runtime ${desc} missing from text "${node.text}"`);
      };

      // 1. Validate all passiveTuning keys exist
      const pt = node.modifiers?.passiveTuning ?? {};
      for (const [k, delta] of Object.entries(pt)) {
        if (!knownTuningKeys.has(k) && !k.startsWith('glass.')) {
          violations.push(`[${node.id}] unknown passiveTuning key "${k}" (delta=${delta})`);
        }
      }

      // 2. Check claims of eliminating a passive penalty actually bring effective mult >= 1.00 in isolation!
      if (/calm penalty gone|no calm penalty/i.test(node.text)) {
        const baseCalm = PASSIVE_TUNING.voltaic_storm['storm.calmMult'];
        const delta = pt['storm.calmMult'] ?? 0;
        const effective = Math.round((baseCalm + delta) * 1000) / 1000;
        if (effective < 1.0) {
          violations.push(
            `[${node.id}] (${node.fighter} - ${node.name}) claims "${node.text}" but base storm.calmMult (${baseCalm}) + delta (${delta}) = ${effective} (< 1.00 — leaves ${Math.round((1 - effective) * 100)}% penalty!)`
          );
        }
      }

      // 3. Forward check: every runtime rule/effect/condition/cap/cadence must match `node.text`
      for (const r of node.rules ?? []) {
        // Stale timed-evolution callout check (all 158 non-oneShot evolutions are permanent!)
        if (r.callout && /\+\d+s\s*evo/i.test(r.callout)) {
          violations.push(
            `[${node.id}] (${node.fighter} - ${node.name}) emits stale timed-evolution callout "${r.callout}"`
          );
        }

        if (r.trigger.on === 'everyNthSet') checkTextReflects(r.trigger.n, `everyNthSet(${r.trigger.n})`);
        if (r.trigger.on === 'setsWithin') {
          checkTextReflects(r.trigger.count, `setsWithin.count(${r.trigger.count})`);
          checkTextReflects(r.trigger.withinMs / 1000, `setsWithin.sec(${r.trigger.withinMs / 1000}s)`);
        }
        if (r.trigger.on === 'idle') checkTextReflects(r.trigger.ms / 1000, `idle(${r.trigger.ms / 1000}s)`);
        if (r.everyNth !== undefined) checkTextReflects(r.everyNth, `everyNth(${r.everyNth})`);

        for (const c of r.when ?? []) {
          if (c.kind === 'chance') checkTextReflects(c.pct, `chance(${c.pct}%)`);
          if (c.kind === 'timeSinceLastSetAtMost') checkTextReflects(c.ms / 1000, `fastSet(${c.ms / 1000}s)`);
          if (c.kind === 'boardAtLeast') checkTextReflects(c.n, `boardAtLeast(${c.n})`);
          if (c.kind === 'comboAtLeast') checkTextReflects(c.n, `comboAtLeast(${c.n})`);
          if (c.kind === 'missingHeartsAtLeast') checkTextReflects(c.n, `missingHearts(${c.n})`);
          if (c.kind === 'heartsAtMost') checkTextReflects(c.n, `heartsAtMost(${c.n})`);
          if (c.kind === 'heartsAbove') checkTextReflects(c.n, `heartsAbove(${c.n})`, [c.n + 1]);
          if (c.kind === 'holdingAtLeast') checkTextReflects(c.n, `holdingAtLeast(${c.resource},${c.n})`);
        }

        for (const e of r.effects) {
          if (e.do === 'damage') checkTextReflects(e.amount, `E.damage(${e.amount})`);
          if (e.do === 'coins') checkTextReflects(e.amount, `E.coins(${e.amount})`);
          if (e.do === 'time') {
            checkTextReflects(
              e.seconds,
              `E.time(${e.seconds}s)`,
              r.maxPerFight ? [e.seconds * r.maxPerFight] : []
            );
            if (r.maxPerFight !== undefined) {
              checkTextReflects(
                e.seconds * r.maxPerFight,
                `maxPerFight(${r.maxPerFight}) * E.time(${e.seconds}s) = ${e.seconds * r.maxPerFight}s`,
                [r.maxPerFight]
              );
            }
          }
          if (e.do === 'freeze') checkTextReflects(e.ms / 1000, `E.freeze(${e.ms / 1000}s)`);
          if (e.do === 'heal' && typeof e.amount === 'number') checkTextReflects(e.amount, `E.heal(${e.amount})`);
          if (e.do === 'empowerBoard') checkTextReflects(e.amount, `E.empower(${e.amount})`);
          if (e.do === 'empowerSlots') checkTextReflects(e.amount, `E.empowerSlots(${e.amount})`);
          if (e.do === 'growBoard') checkTextReflects(e.count, `E.growBoard(${e.count})`);
          if (e.do === 'nextSetMultiplier') {
            checkTextReflects(e.times, `E.times(×${e.times})`, [Math.round((e.times - 1) * 100)]);
          }
          if (e.do === 'simplify') checkTextReflects(e.ms / 1000, `E.simplify(${e.ms / 1000}s)`);
          if (e.do === 'freezeEmbers') checkTextReflects(e.ms / 1000, `E.freezeEmbers(${e.ms / 1000}s)`);
          if (e.do === 'extendStorm') checkTextReflects(e.ms / 1000, `E.extendStorm(${e.ms / 1000}s)`);
          if (e.do === 'extendViperChain') checkTextReflects(e.ms / 1000, `E.extendViperChain(${e.ms / 1000}s)`);
          if (e.do === 'revealShells') checkTextReflects(e.ms / 1000, `E.revealShells(${e.ms / 1000}s)`);

          // CRITICAL: Every `E.extend(ms)` skill node must genuinely advance active permanent evolutions
          // at runtime (either immediately for ms >= 3000 or via cross-turn ms banking within <= 10 triggers).
          if (e.do === 'extendEvolutions') {
            const reps = e.ms > 0 ? Math.min(10, Math.max(1, Math.ceil(3000 / e.ms))) : 1;
            let state = baseEvoFight;
            for (let i = 0; i < reps; i++) {
              const d = begin(state, evoHooks);
              extendEvolutions(d, e.ms, 'all');
              state = finish(d, state);
            }
            const after = state.weaponEvolutions.find(t => t.evoId === probeEvo.id)!;
            const advanced =
              (after.overchargeProgress ?? 0) > (baseEvoTracker.overchargeProgress ?? 0) ||
              (after.ascensionTier ?? 0) > (baseEvoTracker.ascensionTier ?? 0);
            if (!advanced) {
              violations.push(
                `[${node.id}] (${node.fighter} - ${node.name}) promises to power up/boost evolutions ("${node.text}") ` +
                  `but repeating E.extend(${e.ms}) ${reps}× produces 0 Overcharge ticks on permanent evolutions!`
              );
            }
          }
        }
      }

      // Modifiers forward check
      const m = node.modifiers;
      if (m) {
        if (m.setDamage) checkTextReflects(m.setDamage, `mod.setDamage(${m.setDamage})`);
        for (const cd of m.conditionalDamage ?? []) {
          checkTextReflects(cd.amount, `mod.conditionalDamage(${cd.amount})`);
        }
        for (const cm of m.conditionalMultiplier ?? []) {
          checkTextReflects(cm.multiplier, `mod.conditionalMultiplier(×${cm.multiplier})`, [
            Math.round((cm.multiplier - 1) * 100),
            Math.round((1 - cm.multiplier) * 100),
          ]);
        }
        if (m.compoundingMult) {
          checkTextReflects(m.compoundingMult, `mod.compoundingMult(×${m.compoundingMult})`, [
            Math.round((m.compoundingMult - 1) * 100),
          ]);
        }
        if (m.holoChance) checkTextReflects(m.holoChance, `mod.holoChance(${m.holoChance}%)`);
        if (m.coinPercent) checkTextReflects(m.coinPercent, `mod.coinPercent(${m.coinPercent}%)`);
      }

      // 4. Reverse check: explicit signed numbers, multipliers, percentages, durations, cadences in text must exist in runtime
      const runtimeNums = collectRuntimeNumbers({ rules: node.rules, modifiers: node.modifiers });
      for (const r of node.rules ?? []) {
        if (r.maxPerFight) {
          for (const e of r.effects) {
            if (e.do === 'time') runtimeNums.add(e.seconds * r.maxPerFight);
            if (e.do === 'damage') runtimeNums.add(e.amount * r.maxPerFight);
            if (e.do === 'coins') runtimeNums.add(e.amount * r.maxPerFight);
          }
        }
      }
      for (const [k, delta] of Object.entries(pt)) {
        for (const baseMap of Object.values(PASSIVE_TUNING)) {
          if (k in baseMap) {
            const baseVal = (baseMap as Record<string, number>)[k];
            collectRuntimeNumbers(baseVal, runtimeNums);
            collectRuntimeNumbers(baseVal + delta, runtimeNums);
          }
        }
      }
      for (const n of GLASS_KEYSTONE_ENGINE_NUMS[node.id] ?? []) runtimeNums.add(n);
      for (const n of IMPERATIVE_NODE_ENGINE_NUMS[node.id] ?? []) runtimeNums.add(n);

      // Mask `1-2-3` number-spread hyphenation before matching signed `-N`
      const sanitized = node.text.replace(/\b1-2-3\b/g, 'ascending');
      const claimed = [
        ...[...sanitized.matchAll(/[+−-](\d+(?:\.\d+)?)(%?)/g)].map(match => ({
          raw: match[0],
          val: Number(match[1]),
        })),
        ...extractMultipliers(sanitized).map(x => ({ raw: x.raw, val: x.val })),
        ...extractPercentages(sanitized),
        ...[...sanitized.matchAll(/\b(\d+(?:\.\d+)?)s\b/g)].map(match => ({
          raw: match[0],
          val: Number(match[1]),
        })),
        ...[...sanitized.matchAll(/\bevery\s+(\d+)(?:st|nd|rd|th)\b/gi)].map(match => ({
          raw: match[0],
          val: Number(match[1]),
        })),
      ];
      for (const item of claimed) {
        if (!approxIn(runtimeNums, item.val, 0.01)) {
          violations.push(
            `[${node.id}] (${node.fighter} - ${node.name}) text claims "${item.raw}" not backed by runtime spec ("${node.text}")`
          );
        }
      }
    }

    expect(violations).toEqual([]);
  });

  it('verifies all 15 fighters, 21 core passives, 45 scaling passives, and DamageSourceExplainer copy honesty', () => {
    expect(FIGHTERS.length).toBeGreaterThanOrEqual(15);
    expect(ALL_PASSIVE_IDS.length).toBeGreaterThanOrEqual(21);
    expect(ALL_SCALING_PASSIVES).toHaveLength(FIGHTERS.length * 3);
    const violations: string[] = [];

    // 1. All 20 core passives match `describePassive(id, PASSIVE_TUNING[id])`
    for (const pid of ALL_PASSIVE_IDS) {
      const def = PASSIVES[pid];
      const expectedText = describePassive(pid, PASSIVE_TUNING[pid]);
      if (def.text !== expectedText) {
        violations.push(`[passive:${pid}] PASSIVES.text drifted from describePassive()`);
      }
      checkCleanText(`${def.name} ${def.text}`, `passive:${pid}`, violations);
      const dse = resolveDamageSourceCopy({ sourceId: `passive:${pid}` });
      if (dse.what !== def.text) {
        violations.push(`[passive:${pid}] DamageSourceExplainer.what drifted from PASSIVES.text`);
      }
    }

    // 2. All 14 fighter blurbs agree with their core passives & scaling passive ownership
    for (const f of FIGHTERS) {
      checkCleanText(`${f.name} ${f.blurb}`, `fighter:${f.name}`, violations);
      const ownedSp = scalingPassivesForFighter(f.name);
      expect(ownedSp).toHaveLength(3);
      expect(ownedSp.map(s => s.slotIndex)).toEqual([0, 1, 2]);
      expect(ownedSp.map(s => s.id)).toEqual(f.scalingPassives);

      // Verify every multiplier/percentage in fighter blurb matches PASSIVE_TUNING
      const fighterTuningNums = new Set<number>();
      for (const pid of f.passives) {
        collectRuntimeNumbers(PASSIVE_TUNING[pid], fighterTuningNums);
      }
      // Also add canonical card constants referenced in blurbs (Power card +5, Peak Harmony 4+)
      fighterTuningNums.add(5);
      fighterTuningNums.add(4);
      for (const mm of extractMultipliers(f.blurb)) {
        if (!approxIn(fighterTuningNums, mm.val, 0.01)) {
          violations.push(`[fighter:${f.name}] blurb claims ${mm.raw} not in PASSIVE_TUNING`);
        }
      }
      for (const pm of extractPercentages(f.blurb)) {
        if (!approxIn(fighterTuningNums, pm.val, 0.5)) {
          violations.push(`[fighter:${f.name}] blurb claims ${pm.raw} not in PASSIVE_TUNING`);
        }
      }
    }

    // 3. All 42 scaling passives: tuning, modifiers.passiveTuning, fighter ownership, and DamageSourceExplainer copy
    for (const sp of ALL_SCALING_PASSIVES) {
      checkCleanText(`${sp.name} ${sp.tagline} ${sp.shortHudLabel}`, `scaling_passive:${sp.id}`, violations);
      const owner = FIGHTERS.find(f => f.name === sp.fighter);
      if (!owner?.scalingPassives?.includes(sp.id)) {
        violations.push(`[scaling_passive:${sp.id}] fighter ownership mismatch (${sp.fighter})`);
      }

      const tagNums = extractNumbers(sp.tagline);
      const t = sp.tuning ?? {};
      if (t.step === undefined || t.step <= 1) {
        violations.push(`[scaling_passive:${sp.id}] missing/invalid step=${t.step}`);
      } else if (!approxIn(tagNums, t.step, 0.005) && !approxIn(tagNums, Math.round((t.step - 1) * 100), 0.5)) {
        violations.push(`[scaling_passive:${sp.id}] step=${t.step} missing from tagline "${sp.tagline}"`);
      }
      if (t.cap === undefined || t.cap < t.step!) {
        violations.push(`[scaling_passive:${sp.id}] invalid cap=${t.cap} vs step=${t.step}`);
      }

      // Secondary steps & tax multipliers
      for (const stepKey of ['fullStep', 'boostStep', 'tier2Step', 'rainbowStep'] as const) {
        const v = t[stepKey];
        if (v !== undefined && !approxIn(tagNums, v, 0.005)) {
          violations.push(`[scaling_passive:${sp.id}] ${stepKey}=${v} missing from tagline "${sp.tagline}"`);
        }
      }
      for (const taxKey of [
        'taxMult',
        'singleTaxMult',
        'sameNumTaxMult',
        'honestTaxMult',
        'calmNonBoltTax',
        'fang2TaxMult',
      ] as const) {
        const v = t[taxKey];
        if (v !== undefined) {
          const lessPct = Math.round((1 - v) * 100);
          if (!approxIn(tagNums, lessPct, 0.5) && !approxIn(tagNums, v, 0.005)) {
            violations.push(
              `[scaling_passive:${sp.id}] ${taxKey}=${v} (${lessPct}% less) missing from tagline "${sp.tagline}"`
            );
          }
        }
      }

      // Every other active (non-zero, non-internal-cap) tuning key must be reflected in tagline
      for (const [k, v] of Object.entries(t)) {
        if (
          v === 0 ||
          k === 'step' ||
          k === 'cap' ||
          k === 'fullStep' ||
          k === 'boostStep' ||
          k === 'tier2Step' ||
          k === 'rainbowStep' ||
          k.endsWith('Cap') ||
          k.endsWith('TaxMult') ||
          k === 'taxMult' ||
          k === 'calmNonBoltTax' ||
          k === 'maxExtraCairns' ||
          k === 'shadingMs' ||
          k === 'stormAddCapMs' ||
          k === 'maxFreezeAddMs' ||
          k === 'maxEchoChancePct'
        ) {
          continue;
        }
        const candidates = [v];
        if (v > 0 && v < 1) {
          candidates.push(Math.round(v * 100));
          candidates.push(Math.round((1 - v) * 100));
        }
        if (v >= 1000 && v % 100 === 0) candidates.push(v / 1000);
        if (!candidates.some(c => approxIn(tagNums, c, 0.01))) {
          violations.push(`[scaling_passive:${sp.id}] tuning.${k}=${v} not reflected in tagline "${sp.tagline}"`);
        }
      }

      // Modifiers passiveTuning effective values must agree with tagline
      for (const [k, delta] of Object.entries(sp.modifiers?.passiveTuning ?? {})) {
        let baseVal: number | undefined;
        for (const m of Object.values(PASSIVE_TUNING)) {
          if (k in m) baseVal = (m as Record<string, number>)[k];
        }
        if (baseVal === undefined) {
          violations.push(`[scaling_passive:${sp.id}] unknown passiveTuning key "${k}"`);
          continue;
        }
        const eff = Math.round((baseVal + delta) * 1000) / 1000;
        const cands = [Math.abs(delta), Math.abs(delta) / 1000, eff];
        if (eff > 0 && eff < 1) cands.push(Math.round((1 - eff) * 100));
        if (eff === 0 && /no shield|gives no/i.test(sp.tagline)) continue;
        if (!cands.some(c => approxIn(tagNums, c, 0.01))) {
          violations.push(
            `[scaling_passive:${sp.id}] passiveTuning.${k}=${delta} (base=${baseVal} -> eff=${eff}) not reflected in tagline "${sp.tagline}"`
          );
        }
      }

      // DamageSourceExplainer copy honesty
      const copy = resolveDamageSourceCopy({ sourceId: `scaling_passive:${sp.id}` });
      if (copy.title !== sp.name || copy.what !== sp.tagline) {
        violations.push(`[scaling_passive:${sp.id}] DamageSourceExplainer drifted from SCALING_PASSIVES`);
      }
      if (!copy.subtitle.includes(sp.fighter)) {
        violations.push(`[scaling_passive:${sp.id}] DamageSourceExplainer subtitle missing fighter ${sp.fighter}`);
      }
    }

    // 4. Synchronous Fire Law copy check on `fx:burn` in DamageSourceExplainer
    const burnCopy = resolveDamageSourceCopy({ sourceId: 'fx:burn' });
    const burnAllCopy = `${burnCopy.what} ${burnCopy.details.map(d => d.text).join(' ')}`;
    if (/over time as they smolder|finish on their own while you make fresh matches/i.test(burnAllCopy)) {
      violations.push(
        `[DamageSourceExplainer:fx:burn] copy violates Synchronous Fire Law by claiming burning cards smolder over time while player makes fresh matches: "${burnAllCopy}"`
      );
    }

    expect(violations).toEqual([]);
  });

  it('dynamically verifies all 14 Glass Cannon keystones lock maxHearts=1 and Calm Cataclysm live tuning in createRun', () => {
    for (const fighter of ALL_FIGHTER_NAMES) {
      const glassNode = SKILL_TREES[fighter].find(n => n.id.endsWith('-glass-1'));
      expect(glassNode).toBeDefined();
      const run = startPbtFight({
        fighter,
        skillNodes: [glassNode!.id],
        weapons: ['blast-powder'],
        levelId: '1-5',
        seed: 42,
      });
      expect(run.maxHearts).toBe(1);
      expect(run.hearts).toBe(1);
      const after = playValidMatch(run, 0);
      expect(after.maxHearts).toBe(1);
      expect(after.hearts).toBeLessThanOrEqual(1);
    }

    // Dynamic check: Chill Capybara `jellyfish-cap-1` alone claims "Calm penalty gone!" -> effective storm.calmMult must be >= 1.0
    const capyRun = startPbtFight({
      fighter: 'Chill Capybara',
      skillNodes: ['jellyfish-cap-1'],
      weapons: ['blast-powder'],
      levelId: '1-4D',
      seed: 7,
    });
    expect(passiveTuningOf(capyRun, 'storm.calmMult')).toBeGreaterThanOrEqual(1);
  });
});

// ─── 4. RENDERED COMPONENT DOM-TO-ENGINE NUMERIC TRUTH (RANDOMIZED FIGHTS) ──

describe('PBT 2.0 Copy Truth — 4. Rendered UI DOM-to-Engine Numeric Truth', () => {
  it('PBT: <MatchBreakdownReceipt> rendered DOM text matches exact live engine BASE, MULT, BONUS, TOTAL, rows & card points', () => {
    const arbScenario = arbFighterName.chain(fighter =>
      arbWeaponLoadout(1, 4).chain(weapons =>
        fc.record({
          fighter: fc.constant(fighter),
          weapons: fc.constant(weapons),
          equippedEvolutions: arbEvoMapForWeapons(weapons.map(w => w.id)),
          scalingPassive: arbScalingPassiveForFighter(fighter, { nullable: true }),
          skillNodes: arbSkillNodesForFighter(fighter, { min: 0, max: 4 }),
          levelId: arbLevelId,
          seed: arbSeed,
          labTier: arbLabTier,
        })
      )
    );

    fc.assert(
      fc.property(arbScenario, cfg => {
        let run = startPbtFight({
          fighter: cfg.fighter,
          weapons: cfg.weapons,
          equippedEvolutions: cfg.equippedEvolutions,
          scalingPassive: cfg.scalingPassive,
          skillNodes: cfg.skillNodes,
          levelId: cfg.levelId,
          evolutionLabTier: cfg.labTier,
          seed: cfg.seed,
        });

        // Play up to 3 valid matches to produce rich live math & follow-ups
        for (let i = 0; i < 3 && run.status === 'playing'; i++) {
          run = playValidMatch(run, i);
        }
        const heldIds = run.weapons.map(w => w.id);
        const ignition =
          run.lastSetIgnition ??
          (run.log.length > 0 ? ignitionFromLogEntry(run.log[run.log.length - 1], heldIds) : null);
        if (!ignition) return;

        const breakdown = buildBalatroBreakdown(ignition);
        const lastEntry = run.log[run.log.length - 1];
        const ctx = buildBreakdownContext(run, 'live');

        const view = render(
          wrap(
            <MatchBreakdownReceipt
              title="LAST MATCH"
              ignition={ignition}
              cards={lastEntry?.cards}
              context={ctx}
              testID="pbt-receipt"
            />
          )
        );

        const allText = collectAllText(view.toJSON());
        const violations: string[] = [];
        checkCleanText(allText.join(' '), `MatchBreakdownReceipt:${cfg.fighter}:${cfg.seed}`, violations);
        expect(violations).toEqual([]);

        // Equation bar DOM truth: BASE × MULT (+ BONUS) = TOTAL dmg
        const eqNode = view.getByTestId('pbt-receipt-equation');
        const eqText = collectAllText(eqNode).join(' ');
        expect(eqText).toContain(fmtEqNum(breakdown.finalBase));
        expect(eqText).toContain(`${fmtEqNum(breakdown.finalMult)}×`);
        if (breakdown.finalBonus > 0) {
          expect(eqText).toContain(`+${fmtEqNum(breakdown.finalBonus)}`);
        }
        expect(eqText).toContain(`${fmtEqNum(breakdown.finalTotal)} dmg`);

        // Total parity with engine ignition
        const expectedTotal = Math.round(ignition.turnDamage ?? ignition.math.hit);
        expect(Math.round(breakdown.finalTotal)).toBe(expectedTotal);

        // Every itemized step renders its exact label and value
        for (let i = 0; i < breakdown.steps.length; i++) {
          const step = breakdown.steps[i];
          const rowNode = view.getByTestId(`match-row-${i}`);
          const rowText = collectAllText(rowNode).join(' ');
          expect(rowText).toContain(step.value);
          expect(rowText).toContain(step.label);
        }

        // Matched card points match `loggedCardPoints`
        const matchedCards = lastEntry?.cards ?? [];
        for (let i = 0; i < matchedCards.length; i++) {
          const cardNode = view.getByTestId(`match-card-${i}`);
          const cardText = collectAllText(cardNode).join(' ');
          expect(cardText).toContain(`${loggedCardPoints(matchedCards[i])} dmg`);
        }

        view.unmount();
      }),
      pbtParams({ numRuns: 15 })
    );
  });

  it('PBT: <BattleDamageStory> rendered DOM totals, per-source damage, shares, and hits match buildDamageStory & run.totalDamage', () => {
    const arbScenario = arbFighterName.chain(fighter =>
      arbWeaponLoadout(2, 4).chain(weapons =>
        fc.record({
          fighter: fc.constant(fighter),
          weapons: fc.constant(weapons),
          equippedEvolutions: arbEvoMapForWeapons(weapons.map(w => w.id)),
          scalingPassive: arbScalingPassiveForFighter(fighter, { nullable: true }),
          steps: arbPbtStepSequence(3, 6),
          seed: arbSeed,
        })
      )
    );

    fc.assert(
      fc.property(arbScenario, cfg => {
        const initial = startPbtFight({
          fighter: cfg.fighter,
          weapons: cfg.weapons,
          equippedEvolutions: cfg.equippedEvolutions,
          scalingPassive: cfg.scalingPassive,
          levelId: '1-4D',
          seed: cfg.seed,
        });
        const { finalState: run } = playFightSequence(initial, cfg.steps);
        if (run.log.length === 0 || run.totalDamage <= 0) return;

        const story = buildDamageStory(run);
        if (story.totalDamage <= 0 || story.sources.length === 0) return;

        // Mathematical share & sum conservation in `story`
        const shareSum = story.sources.reduce((sum, s) => sum + s.share, 0);
        expect(Math.abs(shareSum - 1)).toBeLessThanOrEqual(0.02);
        const dmgSum = story.sources.reduce((sum, s) => sum + s.totalDamage, 0);
        expect(Math.abs(dmgSum - story.totalDamage)).toBeLessThanOrEqual(Math.max(2, story.sources.length));

        const view = render(
          wrap(
            <BattleDamageStory
              story={story}
              weaponBuilds={run.weaponBuilds}
              equippedEvolutions={run.equippedEvolutions}
              allEvolutionsUnlocked
              defaultExpanded
              reduced
              muted
              slotBonus={run.slotBonus}
              testID="pbt-story"
            />
          )
        );

        const allText = collectAllText(view.toJSON());
        const violations: string[] = [];
        checkCleanText(allText.join(' '), `BattleDamageStory:${cfg.fighter}:${cfg.seed}`, violations);
        expect(violations).toEqual([]);

        const expectedTotalStr = `${Math.round(story.totalDamage).toLocaleString()} Damage`;
        expect(collectRawText(view.getByTestId('pbt-story-summary-total').props.children)).toBe(expectedTotalStr);
        expect(collectRawText(view.getByTestId('pbt-story-total').props.children)).toBe(expectedTotalStr);

        // Expand "Show all" when present so EVERY source row is verified on screen
        const showAllBtn = view.queryByTestId('pbt-story-show-all');
        if (showAllBtn) {
          fireEvent.press(showAllBtn);
        }
        for (let i = 0; i < story.sources.length; i++) {
          const src = story.sources[i];
          const rowText = collectAllText(view.getByTestId(`pbt-story-row-${i}`)).join(' ');
          const expectedPct = Math.max(1, Math.round(src.share * 100));
          expect(rowText).toContain(Math.round(src.totalDamage).toLocaleString());
          expect(rowText).toContain(`${expectedPct}% · ${src.hits}×`);
        }

        // Non-weapon sources also mount cleanly in <DamageSourceExplainer> with honest copy
        const nonWeapon = story.sources.find(s => s.kind !== 'weapon');
        if (nonWeapon) {
          const copy = resolveDamageSourceCopy({
            sourceId: nonWeapon.id,
            name: nonWeapon.name,
            kind: nonWeapon.kind,
            icon: nonWeapon.icon,
          });
          const dse = render(
            wrap(
              <DamageSourceExplainer
                sourceId={nonWeapon.id}
                name={nonWeapon.name}
                kind={nonWeapon.kind}
                icon={nonWeapon.icon}
                result={{ text: `${Math.round(nonWeapon.totalDamage)} damage` }}
                defaultOpen
              />
            )
          );
          const dseText = collectAllText(dse.toJSON()).join(' ');
          expect(dseText).toContain(copy.title);
          expect(dseText).toContain(copy.what);
          expect(dseText).toContain(`${Math.round(nonWeapon.totalDamage)} damage`);
          const dseViolations: string[] = [];
          checkCleanText(dseText, `DamageSourceExplainer:${nonWeapon.id}`, dseViolations);
          expect(dseViolations).toEqual([]);
          dse.unmount();
        }

        view.unmount();
      }),
      pbtParams({ numRuns: 12 })
    );
  });

  it('PBT: <PassiveChips> rendered DOM text matches live engine passive state across all 14 fighters & scaling passives', () => {
    const arbScenario = arbFighterName.chain(fighter =>
      fc.record({
        fighter: fc.constant(fighter),
        scalingPassive: arbScalingPassiveForFighter(fighter, { nullable: true }),
        skillNodes: arbSkillNodesForFighter(fighter, { min: 0, max: 3 }),
        seed: arbSeed,
      })
    );

    fc.assert(
      fc.property(arbScenario, cfg => {
        let run = startPbtFight({
          fighter: cfg.fighter,
          scalingPassive: cfg.scalingPassive,
          skillNodes: cfg.skillNodes,
          weapons: ['blast-powder', 'echo-stone'],
          levelId: '2-1',
          seed: cfg.seed,
        });
        run = runReducer(run, { type: 'TICK', ms: 3000 });
        run = playValidMatch(run, 0);

        const view = render(
          wrap(
            <>
              {run.passives.map(pid => (
                <PassiveChip key={pid} id={pid} run={run} />
              ))}
              {run.scalingPassive && <ScalingPassiveChip run={run} />}
            </>
          )
        );

        const allText = collectAllText(view.toJSON()).join(' ');
        const violations: string[] = [];
        checkCleanText(allText, `PassiveChips:${cfg.fighter}:${cfg.seed}`, violations);
        expect(violations).toEqual([]);

        // Verify ScalingPassiveChip renders exact formatted live multiplier when stacked
        if (run.scalingPassive) {
          const chip = view.getByTestId(`run-scaling-passive-${run.scalingPassive}`);
          const chipText = collectAllText(chip).join(' ');
          const bucket = run.fightScaling?.fightMults?.[`scaling_passive:${run.scalingPassive}`];
          const liveMult = bucket?.value ?? run.passive.scalingMult ?? 1;
          if (liveMult > 1.005) {
            expect(chipText).toContain(formatMultiplier(liveMult));
          }
        }

        view.unmount();
      }),
      pbtParams({ numRuns: 18 })
    );
  });

  it('verifies <PassiveChips> DOM honesty when Scaling Passives disable or expand core passives (Scrappy, Patience, March Hare Harmony)', () => {
    const violations: string[] = [];

    // 1. Orange Tabby + `tabby_cataclysm_purr` at full hearts: Scrappy is OFF in engine (`+0`), so chip must NOT claim `+<positive>`!
    const tabbyRun = startPbtFight({
      fighter: 'Orange Tabby',
      scalingPassive: 'tabby_cataclysm_purr',
      weapons: ['blast-powder'],
      levelId: '1-5',
      hearts: 4,
      seed: 11,
    });
    expect(tabbyRun.hearts).toBe(tabbyRun.maxHearts);
    const tabbyView = render(wrap(<PassiveChip id="scrappy" run={tabbyRun} />));
    const tabbyText = collectAllText(tabbyView.getByTestId('run-passive-scrappy')).join(' ');
    if (/^\+[1-9]\d*/.test(tabbyText)) {
      violations.push(
        `[PassiveChip:scrappy] displays "${tabbyText}" while tabby_cataclysm_purr disables Scrappy above half hearts (engine adds +0)`
      );
    }
    tabbyView.unmount();

    // 2. Emperor Penguin + `penguin_aurora_refraction`: Patience bonus damage is OFF in engine, so chip must NOT claim "ready"!
    let pengRun = startPbtFight({
      fighter: 'Emperor Penguin',
      scalingPassive: 'penguin_aurora_refraction',
      weapons: ['blast-powder'],
      levelId: '2-1',
      seed: 12,
    });
    pengRun = runReducer(pengRun, { type: 'TICK', ms: 6000 });
    const pengView = render(wrap(<PassiveChip id="patience" run={pengRun} />));
    const pengText = collectAllText(pengView.getByTestId('run-passive-patience')).join(' ');
    if (pengText.toLowerCase().includes('ready')) {
      violations.push(
        `[PassiveChip:patience] displays "${pengText}" while penguin_aurora_refraction disables Patience bonus damage in engine`
      );
    }
    pengView.unmount();

    // 3. March Hare + `hare_symphonic_crescendo`: when Harmony climbs above base 5 (e.g., 7), HareBeatChip must NOT display `H7/5` (`cur > max`)!
    const hareBase = startPbtFight({
      fighter: 'March Hare',
      scalingPassive: 'hare_symphonic_crescendo',
      weapons: ['blast-powder'],
      levelId: '2-1',
      seed: 13,
    });
    const hareHighHarmony: RunState = {
      ...hareBase,
      passive: {
        ...hareBase.passive,
        hareHarmony: 7,
        scalingStacks: 3,
        scalingMult: Math.round(Math.pow(1.16, 3) * 10000) / 10000,
      },
    };
    const hareView = render(wrap(<HareBeatChip run={hareHighHarmony} active effects={false} />));
    const hareText = collectAllText(hareView.getByTestId('run-passive-four_four_pocket')).join(' ');
    const hMatch = hareText.match(/H(\d+)\/(\d+)/);
    if (!hMatch) {
      violations.push(`[HareBeatChip] missing H<cur>/<max> label in "${hareText}"`);
    } else {
      const cur = Number(hMatch[1]);
      const max = Number(hMatch[2]);
      if (max < cur) {
        violations.push(
          `[HareBeatChip] displays impossible "${hMatch[0]}" (cur=${cur} > max=${max}) because HareBeatChip ignores hare_symphonic_crescendo's expanded maxHarmony (engine allows up to 8 here)`
        );
      }
    }
    hareView.unmount();

    expect(violations).toEqual([]);
  });

  it('verifies <WeaponExplainer> live permanent evolution cards never show countdown timers across all 158 permanent evolutions', () => {
    const permanentEvos = WEAPON_EVOLUTIONS.filter(e => resolveEvolutionLifecycle(e) === 'permanent');
    expect(permanentEvos.length).toBeGreaterThan(100);

    // Sample 20 spread across the catalog for crisp < 6s execution while verifying view-model across all 158
    for (let i = 0; i < permanentEvos.length; i++) {
      const evo = permanentEvos[i];
      const runtime: WeaponEvolutionRuntime = {
        weaponId: evo.weaponId,
        evoId: evo.id,
        phase: 'active',
        progress: 0,
        target: 3,
        almostReady: false,
        activeRemainingMs: 18_000,
        durationMs: evo.durationMs,
        cooldownRemainingMs: 0,
        triggersCount: 2,
        permanent: true,
        ascensionTier: 2,
        overchargeProgress: 1,
        overchargeTarget: 4,
      };
      const liveVM = buildEvolutionLiveState(runtime)!;
      expect(liveVM.permanent).toBe(true);
      expect(liveVM.ascensionTier).toBe(2);

      if (i % 8 === 0) {
        const w = getArmoryWeapon(evo.weaponId)!;
        const view = render(
          wrap(
            <WeaponExplainer
              weapon={w}
              evolutionMode="live"
              equippedEvolutionId={evo.id}
              liveEvolution={liveVM}
              allEvolutionsUnlocked
            />
          )
        );
        const text = collectAllText(view.toJSON()).join(' ');
        expect(text).toContain('ACTIVE · Tier 2');
        expect(text).not.toMatch(/\bACTIVE · \d+s\b/);
        view.unmount();
      }
    }
  });
});
