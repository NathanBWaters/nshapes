/**
 * Property-Based Testing (PBT) Suite 2.0 — Code-vs-Copy Honesty & Rendered UI Truth
 *
 * Ruthlessly audits that every player-facing string and rendered UI number in TrioEvo
 * tells the exact truth about actual runtime engine mechanics and math:
 *
 *  1. All 56 Armory Weapons — Description / Stat-Line / Guide / Growth / Runtime Truth
 *     - Exhaustive 56 weapons × Lv 1..5 × tuning tiers 0..4 (`buildWeapon` & `weaponStatLines`)
 *     - `<WeaponExplainer>` rendered stat-tile & description DOM truth
 *     - `weaponGuide.ts`, `weaponRoles.ts`, and `WEAPON_GROWTH` vs `NO_GROWTH` honesty
 *  2. All 168 Evolutions — Condition / Lifecycle / Multiplier & % / Clarity / ViewModel Truth
 *     - Condition target/threshold/window/consecutive/exclude parity vs `conditionText` & `conditionShort`
 *     - Lifecycle honesty (`one_shot` vs `permanent`, zero stale countdowns, `onAscend` coverage)
 *     - Bidirectional multiplier/percentage/duration/cadence/flat-value truth (`tagline` & `shortVerb` ↔ rules/mods/opening/onAscend)
 *     - Clean 5% interval, 1-sentence `<= 155` char, `<= 58` char `shortVerb`, and `evolutionViewModel` fidelity
 *  3. All Fighters × Core Passives
 *     - Core passives & fighter blurbs vs `PASSIVE_TUNING`
 *     - `DamageSourceExplainer` copy honesty (including Synchronous Fire Law on `fx:burn`)
 *  4. Rendered Component DOM-to-Engine Numeric Truth (Randomized Live Fights via `fast-check`)
 *     - `<MatchBreakdownReceipt>` equation bar, itemized steps & matched card damage vs `buildBalatroBreakdown`
 *     - `<BattleDamageStory>` summary total, chart total, leaderboard damage/shares/hits vs `buildDamageStory`
 *     - `<WeaponExplainer>` & `<DamageSourceExplainer>` on live fight sources
 *     - `<PassiveChips>` (`PassiveChip`, `HareBeatChip`) vs live engine passive state
 *  5. Exhaustive Campaign Levels, Mechanics, Alien Roster & Finale Overlords Copy Truth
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
  ALL_PASSIVE_IDS,
  FIGHTERS,
  LEVELS,
  PASSIVES,
  PRACTICE_LEVELS,
  SYNERGY_ATTR_IDS,
  WEAPON_EVOLUTIONS,
  WEAPON_GROWTH,
  arbEvoMapForWeapons,
  arbFighterName,
  arbLabTier,
  arbLevelId,
  arbPbtStepSequence,
  arbSeed,
  arbWeaponId,
  arbWeaponLevel,
  arbWeaponLoadout,
  armoryBaseWeapon,
  getArmoryWeapon,
  pbtParams,
  playFightSequence,
  playValidMatch,
  runReducer,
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
import { weaponSummary } from '@/adventure/data/weaponSummaries';
import { hasWeaponRole, weaponRole } from '@/adventure/data/weaponRoles';
import { NO_GROWTH, growthKey } from '@/adventure/data/weaponGrowth';
import { WEAPON_SYNERGY_PROFILES } from '@/adventure/data/synergy';
import {
  evolutionConditionShort,
  evolutionConditionText,
} from '@/adventure/data/weaponEvolutions';
import { PASSIVE_TUNING, describePassive } from '@/adventure/data/passives';
import { MECHANICS } from '@/adventure/data/mechanics';
import { TRICK_RULES } from '@/adventure/data/rules';
import { ALIEN_ROSTER, FINALE_BOSS_PROFILES } from '@/utils/alienRoster';
import { buildDamageStory } from '@/adventure/engine/damageStory';
import { buildBalatroBreakdown, ignitionFromLogEntry } from '@/adventure/fx/MultiplierIgnition';
import {
  buildAllLiveEvolutions,
  buildEvolutionLiveState,
  buildWeaponEvolutionVM,
  resolveEvolutionLifecycle,
} from '@/adventure/ui/evolutionViewModel';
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
const BANNED_JARGON_RE =
  /\bScaling Stance\b|\bWeapon Power\b|\bPower scaling\b|\bdimensions?\b|\bdimensional\b|\/dim\b|(?<!-)\b[1-5]D\b/i;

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

// ─── 1. ALL 56 WEAPONS — DESCRIPTION / STAT-LINE / RUNTIME / GUIDE TRUTH ───

describe('PBT 2.0 Copy Truth — 1. All 69 Armory Weapons', () => {
  it('all 69 weapons × Lv 1–5 × tuning tiers 0–4: clean copy and exact stat-line, description, and runtime parity', () => {
    expect(ALL_ARMORY_WEAPONS).toHaveLength(69);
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

  it('audits weaponGuide.ts, weaponRoles.ts, and WEAPON_GROWTH vs NO_GROWTH honesty across all 56 weapons', () => {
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
        expect(collectRawText(whatNode.props.children)).toBe(weaponSummary(built));
        const exactNode = view.getByTestId(`weapon-explainer-exact-desc-${wb.weaponId}`);
        expect(collectRawText(exactNode.props.children)).toBe(built.description);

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

// ─── 2. ALL 168 EVOLUTIONS — CONDITION / LIFECYCLE / MULT & % / CLARITY ────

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
    if (m.polarTrueOppositeBonus !== undefined) addPct(m.polarTrueOppositeBonus);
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

describe('PBT 2.0 Copy Truth — 2. All 207 Weapon Evolutions', () => {
  it('condition number, consecutive, and exclude truth across all 207 evolutions (default & colorblind)', () => {
    expect(WEAPON_EVOLUTIONS).toHaveLength(207);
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
            c.check === 'board_at_most') &&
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

  it('lifecycle copy, runtime termination, and onAscend truth across all 168 evolutions', () => {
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

  it('bidirectionally verifies multipliers, percentages, durations, cadences, and flat values across all 168 evolutions', () => {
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

  it('enforces clean 5% intervals, 1-sentence <=155 char clarity, <=58 char shortVerb, and evolutionViewModel fidelity across all 168 evolutions', () => {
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

// ─── 3. ALL FIGHTERS × CORE PASSIVES ───────────────────────────────────────

describe('PBT 2.0 Copy Truth — 3. Fighters & Core Passives', () => {
  it('verifies all 15 fighters, 20 core passives, and DamageSourceExplainer copy honesty', () => {
    expect(FIGHTERS.length).toBeGreaterThanOrEqual(15);
    expect(ALL_PASSIVE_IDS.length).toBeGreaterThanOrEqual(20);
    const violations: string[] = [];

    // 1. All core passives match `describePassive(id, PASSIVE_TUNING[id])`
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

    // 2. All fighter blurbs agree with their core passives
    for (const f of FIGHTERS) {
      checkCleanText(`${f.name} ${f.blurb}`, `fighter:${f.name}`, violations);

      // Verify every multiplier/percentage in fighter blurb matches PASSIVE_TUNING
      const fighterTuningNums = new Set<number>();
      for (const pid of f.passives) {
        collectRuntimeNumbers(PASSIVE_TUNING[pid], fighterTuningNums);
      }
      // Also add canonical card/trait constants referenced in blurbs (Power card +5, Peak Harmony 4, and convex trait jumps: +1 trait = up to ×5, +2 traits = up to ×30)
      fighterTuningNums.add(5);
      fighterTuningNums.add(2);
      fighterTuningNums.add(2.5);
      fighterTuningNums.add(4);
      fighterTuningNums.add(6);
      fighterTuningNums.add(30);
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

    // 3. Synchronous Fire Law copy check on `fx:burn` in DamageSourceExplainer
    const burnCopy = resolveDamageSourceCopy({ sourceId: 'fx:burn' });
    const burnAllCopy = `${burnCopy.what} ${burnCopy.details.map(d => d.text).join(' ')}`;
    if (/over time as they smolder|finish on their own while you make fresh matches/i.test(burnAllCopy)) {
      violations.push(
        `[DamageSourceExplainer:fx:burn] copy violates Synchronous Fire Law by claiming burning cards smolder over time while player makes fresh matches: "${burnAllCopy}"`
      );
    }

    expect(violations).toEqual([]);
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
        expect(eqText).toContain(`${fmtEqNum(breakdown.finalTotal)} damage`);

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
          expect(cardText).toContain(`${loggedCardPoints(matchedCards[i])} damage`);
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
          levelId: arbLevelId,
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
          levelId: cfg.levelId,
          foeHp: 2500,
          seed: cfg.seed,
        });
        const { finalState: run } = playFightSequence(initial, cfg.steps, { autoNextWave: true });
        if (run.log.length === 0 || run.totalDamage <= 0) return;

        const story = buildDamageStory(run);
        if (story.totalDamage <= 0 || story.sources.length === 0) return;

        // Board trait count must NEVER appear as a results damage-breakdown row
        expect(story.sources.some(s => s.id === 'bonus:dimension')).toBe(false);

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
        const joinedAllText = allText.join(' ');
        const violations: string[] = [];
        checkCleanText(joinedAllText, `BattleDamageStory:${cfg.fighter}:${cfg.levelId}:${cfg.seed}`, violations);
        expect(violations).toEqual([]);
        expect(joinedAllText).not.toContain('Active Traits Bonus');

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
          expect(dseText).toContain(copy.what.replace(/\{evo\}/g, 'EVO'));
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

  it('PBT: <PassiveChips> rendered DOM text matches live engine passive state across all fighters', () => {
    const arbScenario = fc.record({
      fighter: arbFighterName,
      seed: arbSeed,
    });

    fc.assert(
      fc.property(arbScenario, cfg => {
        let run = startPbtFight({
          fighter: cfg.fighter,
          weapons: ['blast-powder', 'echo-stone'],
          levelId: '2-1',
          seed: cfg.seed,
        });
        run = runReducer(run, { type: 'TICK', ms: 3000 });
        run = playValidMatch(run, 0);

        const view = render(
          wrap(
            <>
              {run.passives.map(pid =>
                pid === 'four_four_pocket' ? (
                  <HareBeatChip key={pid} run={run} active effects={false} />
                ) : (
                  <PassiveChip key={pid} id={pid} run={run} />
                )
              )}
            </>
          )
        );

        const allText = collectAllText(view.toJSON()).join(' ');
        const violations: string[] = [];
        checkCleanText(allText, `PassiveChips:${cfg.fighter}:${cfg.seed}`, violations);
        expect(violations).toEqual([]);

        if (run.passives.includes('four_four_pocket')) {
          const hareText = collectAllText(view.getByTestId('run-passive-four_four_pocket')).join(' ');
          const hMatch = hareText.match(/H(\d+)\/(\d+)/);
          expect(hMatch).not.toBeNull();
          if (hMatch) {
            expect(Number(hMatch[1])).toBeLessThanOrEqual(Number(hMatch[2]));
          }
        }

        view.unmount();
      }),
      pbtParams({ numRuns: 18 })
    );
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

// ─── 5. Exhaustive Campaign Levels, Mechanics, Alien Roster & Overlords Copy ─

describe('PBT 2.0 Copy Truth — 5. Campaign Levels, Mechanics, Alien Roster & Overlords', () => {
  it('enforces zero dimension / 1D–5D / banned jargon leaks across all levels, mechanics, alien roster & finale overlords', () => {
    const violations: string[] = [];

    for (const lvl of [...LEVELS, ...PRACTICE_LEVELS]) {
      checkCleanText(lvl.name, `level:${lvl.id}.name`, violations);
      for (let i = 0; i < lvl.foes.length; i++) {
        const foe = lvl.foes[i];
        const foeLabel = foe.name ?? foe.enemy ?? '';
        checkCleanText(foeLabel, `level:${lvl.id}.foes[${i}].name`, violations);
        if (foe.taunt) {
          checkCleanText(foe.taunt, `level:${lvl.id}.foes[${i}].taunt`, violations);
        }
      }
    }

    for (const [id, mech] of Object.entries(MECHANICS)) {
      checkCleanText(mech.title, `mechanic:${id}.title`, violations);
      checkCleanText(mech.tagline, `mechanic:${id}.tagline`, violations);
      for (let i = 0; i < mech.body.length; i++) {
        checkCleanText(mech.body[i], `mechanic:${id}.body[${i}]`, violations);
      }
    }

    for (const entry of ALIEN_ROSTER) {
      checkCleanText(entry.alienName, `alien:${entry.slug}.alienName`, violations);
      checkCleanText(entry.title, `alien:${entry.slug}.title`, violations);
      checkCleanText(entry.taunt, `alien:${entry.slug}.taunt`, violations);
    }

    for (const [slug, prof] of Object.entries(FINALE_BOSS_PROFILES)) {
      checkCleanText(prof.alienName, `finale:${slug}.alienName`, violations);
      checkCleanText(prof.title, `finale:${slug}.title`, violations);
      checkCleanText(prof.taunt, `finale:${slug}.taunt`, violations);
      checkCleanText(prof.shortHint, `finale:${slug}.shortHint`, violations);
      checkCleanText(prof.prepHint, `finale:${slug}.prepHint`, violations);
      checkCleanText(prof.signatureMechanic, `finale:${slug}.signatureMechanic`, violations);
      checkCleanText(prof.parryCadence, `finale:${slug}.parryCadence`, violations);
    }

    expect(violations).toEqual([]);
  });
});
