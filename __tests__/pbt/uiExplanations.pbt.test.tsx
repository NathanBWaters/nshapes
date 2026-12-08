/**
 * Property-Based Testing (PBT) Suite — Bucket 2: UI & Explanations Honesty
 *
 * Exhaustively verifies every playable weapon (60), weapon evolution (180),
 * fighter (14), core passive (20), scaling passive (42), skill node, Workshop
 * upgrade, synergy node, and live UI explanation surface:
 *  0. Exhaustive `ICON_REGISTRY` verification across all data registries & rendered icons
 *  1. Exhaustive `WeaponExplainer` + `evolutionViewModel` + `weaponUpgradeDiff` +
 *     `weaponGuide` + `weaponRoles` sweep across all 60 weapons × Lv 1–5 × 180 evolutions
 *     (including live combat states, permanent evolution no-stale-countdown invariant,
 *     and spoiler-free locked evolution invariant)
 *  2. Exhaustive `DamageSourceExplainer` (`resolveDamageSourceCopy` + component render)
 *     across every canonical `sourceRef` family + dynamically emitted fight `sourceRef`s
 *  3. Randomized `MatchBreakdownReceipt` & `BattleDamageStory` UI render & interaction PBT
 *     (headline total parity, WeaponExplainer vs DamageSourceExplainer routing, card badge
 *     & explanation honesty for Holo+Power, Tar, Mark: Wanted, Cairn, Sticky Piñatas, etc.)
 *  4. Randomized `PassiveChips`, `GearChips`, & `HudInspector` HUD honesty PBT
 *     (`gearModifiers` vs engine `liveSources`, `patientWindowMsOf`, `comboWindowMs` floor,
 *     and all 7 `HudInspectTarget` kinds across all 14 fighters & 42 scaling passives)
 */
import * as fs from 'fs';
import * as path from 'path';
import React from 'react';
import * as fc from 'fast-check';
import { fireEvent, render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import type { CharacterName } from '@/types';
import type {
  AdventureWeapon,
  FightLogCard,
  FightLogEntry,
  PassiveId,
  RunState,
  ScalingPassiveId,
  SetIgnition,
  WeaponEvolutionPhase,
  WeaponEvolutionRuntime,
} from '@/adventure/types';
import {
  ALL_ARMORY_WEAPONS,
  ALL_ARMORY_WEAPON_IDS,
  ALL_EVOLUTION_IDS,
  ALL_FIGHTER_NAMES,
  ALL_PASSIVE_IDS,
  ALL_SCALING_PASSIVES,
  ALL_SCALING_PASSIVE_IDS,
  FIGHTERS,
  PASSIVES,
  SKILL_NODES,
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
  createPbtSave,
  evolutionsForWeapon,
  getArmoryWeapon,
  getFighter,
  getPassive,
  pbtParams,
  playFightSequence,
  playValidMatch,
  scalingPassivesForFighter,
  startPbtFight,
} from './harness';
import { WEAPON_GUIDE, hasWeaponGuide, weaponGuide } from '@/adventure/data/weaponGuide';
import { hasWeaponRole, weaponRole } from '@/adventure/data/weaponRoles';
import { UPGRADES } from '@/adventure/data/upgrades';
import { comboWindowFor, describePassive } from '@/adventure/data/passives';
import { SYNERGY_ATTR_META } from '@/adventure/data/synergy';
import { growthKey, growthModifiers } from '@/adventure/data/weaponGrowth';
import { weaponStatDefs } from '@/adventure/data/weaponStats';
import { evaluateChallenge } from '@/adventure/engine/challenges';
import { buildDamageStory, resolveDamageSourceMeta } from '@/adventure/engine/damageStory';
import { passiveTuningOf } from '@/adventure/engine/fight';
import { patientWindowMsForMods } from '@/adventure/engine/passives';
import { modifiersOf } from '@/adventure/engine/sources';
import {
  buildBalatroBreakdown,
  computePrimedEquation,
  ignitionFromLogEntry,
} from '@/adventure/fx/MultiplierIgnition';
import {
  buildAllLiveEvolutions,
  buildEvolutionLiveState,
  buildWeaponEvolutionsForWeapon,
  buildWeaponSynergyTags,
  isLiveEvoPermanent,
  resolveEvolutionLifecycle,
} from '@/adventure/ui/evolutionViewModel';
import { beltSynergyAttrSet } from '@/adventure/ui/synergyMeta';
import { formatStatDelta, weaponLevelDiff } from '@/adventure/ui/weaponUpgradeDiff';
import WeaponExplainer, {
  type EvolutionUnlockContext,
  type WeaponExplainerEvoMode,
} from '@/adventure/components/WeaponExplainer';
import {
  WeaponUpgradeCelebration,
  WeaponUpgradePreviewStrip,
} from '@/adventure/components/WeaponUpgradeDelta';
import DamageSourceExplainer, {
  resolveDamageSourceCopy,
} from '@/adventure/components/DamageSourceExplainer';
import MatchBreakdownReceipt, {
  resolveBreakdownSource,
  type MatchBreakdownContext,
} from '@/adventure/components/MatchBreakdownReceipt';
import BattleDamageStory from '@/adventure/components/BattleDamageStory';
import {
  HareBeatChip,
  PassiveChip,
  ScalingPassiveChip,
  comboWindowMs as hudComboWindowMs,
  patientWindowMsOf,
} from '@/adventure/components/PassiveChips';
import { GearChips, gearModifiers, wantedLabel } from '@/adventure/components/GearChips';
import HudInspector, { type HudInspectTarget } from '@/adventure/components/HudInspector';

// ─── RN / Jest Mocks & Icon Registry Capture ────────────────────────────────

const mockRenderedIconNames = new Set<string>();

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
    default: ({ name }: { name: string }) => {
      if (typeof name === 'string') {
        mockRenderedIconNames.add(name);
      }
      return ReactActual.createElement(RNView, {
        testID: `icon-${name}`,
        accessibilityLabel: `icon-${name}`,
      });
    },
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

// ─── Parse Canonical ICON_REGISTRY Keys (matches scripts/validate-icons.ts) ─

const VALID_ICON_NAMES: ReadonlySet<string> = (() => {
  const iconFile = path.join(__dirname, '../../src/components/Icon.tsx');
  const content = fs.readFileSync(iconFile, 'utf-8');
  const registryMatch = content.match(/const ICON_REGISTRY\s*=\s*\{([\s\S]*?)\}\s*as\s*const/);
  if (!registryMatch) {
    throw new Error('Could not parse ICON_REGISTRY from src/components/Icon.tsx');
  }
  const set = new Set<string>();
  const pathRegex = /'([^']+)':/g;
  let match: RegExpExecArray | null;
  while ((match = pathRegex.exec(registryMatch[1])) !== null) {
    set.add(match[1]);
  }
  return set;
})();

// ─── Shared UI / Text Inspection Helpers ────────────────────────────────────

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

const RAW_SOURCE_ID_RE =
  /\b(?:weapon|evo|node|passive|scaling_passive|upgrade|summit|bonus|synergy|fx):[a-z0-9_:-]+/;
const CORRUPT_VALUE_RE = /\bNaN\b|\bInfinity\b|\bundefined\b|\[object\s/i;
const BANNED_JARGON_RE = /\bScaling Stance\b|\bWeapon Power\b|\bPower scaling\b/i;
const GENERIC_FALLBACK_WHAT =
  'Bonus damage contributed during combat alongside your matches and gear.';

const assertCleanUiText = (text: string, context: string): void => {
  if (CORRUPT_VALUE_RE.test(text)) {
    throw new Error(`[${context}] Corrupted UI text detected: ${JSON.stringify(text)}`);
  }
  if (RAW_SOURCE_ID_RE.test(text)) {
    throw new Error(`[${context}] Raw internal source ID leaked into UI text: ${JSON.stringify(text)}`);
  }
  if (BANNED_JARGON_RE.test(text)) {
    throw new Error(`[${context}] Banned legacy jargon detected in UI text: ${JSON.stringify(text)}`);
  }
  const withoutCatalystPrism = text.replace(/Catalyst Prism/gi, '');
  if (/\bCatalyst\b/i.test(withoutCatalystPrism)) {
    throw new Error(`[${context}] Legacy "Catalyst" jargon detected in UI text: ${JSON.stringify(text)}`);
  }
};

const assertAllRenderedIconsValid = (context: string): void => {
  const invalid: string[] = [];
  for (const name of mockRenderedIconNames) {
    if (!VALID_ICON_NAMES.has(name)) invalid.push(name);
  }
  if (invalid.length > 0) {
    throw new Error(`[${context}] Unregistered icon(s) rendered: ${invalid.join(', ')}`);
  }
};

const makeLiveEvoRuntime = (
  weaponId: string,
  evoId: string,
  opts: {
    phase: WeaponEvolutionPhase;
    permanent: boolean;
    ascensionTier?: number;
    progress?: number;
    target?: number;
    activeRemainingMs?: number;
    cooldownRemainingMs?: number;
    overchargeProgress?: number;
    overchargeTarget?: number;
    triggersCount?: number;
  }
): WeaponEvolutionRuntime => {
  const target = Math.max(1, opts.target ?? 3);
  const progress = Math.max(0, Math.min(target, opts.progress ?? 1));
  return {
    weaponId,
    evoId,
    phase: opts.phase,
    progress,
    target,
    almostReady: opts.phase === 'charging' && progress >= target - 1,
    activeRemainingMs: opts.activeRemainingMs ?? 20_000,
    durationMs: 20_000,
    cooldownRemainingMs: opts.cooldownRemainingMs ?? 3_000,
    triggersCount: opts.triggersCount ?? (opts.phase === 'active' ? opts.ascensionTier ?? 1 : 0),
    permanent: opts.permanent,
    ascensionTier: opts.permanent
      ? opts.phase === 'active'
        ? Math.max(1, opts.ascensionTier ?? 1)
        : 0
      : 0,
    overchargeProgress: opts.overchargeProgress ?? 0,
    overchargeTarget: Math.max(1, opts.overchargeTarget ?? target),
  };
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

const fmtEqNum = (n: number): string => {
  const r = Math.round(n * 10) / 10;
  return Number.isInteger(r) ? r.toLocaleString() : r.toFixed(1);
};

// ─── Arbitraries ────────────────────────────────────────────────────────────

const arbEvoMode = fc.constantFrom<WeaponExplainerEvoMode>('select', 'preview', 'live', 'none');
const arbEvoPhase = fc.constantFrom<WeaponEvolutionPhase>('charging', 'active', 'cooldown');
const arbUnlockContext = fc.constantFrom<EvolutionUnlockContext>('adventure', 'summit');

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

// ─── 0. Exhaustive ICON_REGISTRY Data Sweep ─────────────────────────────────

describe('Bucket 2 PBT — 0. ICON_REGISTRY Exhaustive Data Integrity', () => {
  it('validates every icon across all 60 weapons, 180 evolutions, 14 fighters, 20 passives, 42 scaling passives, skill nodes, upgrades, synergy attrs, and weapon guides', () => {
    expect(VALID_ICON_NAMES.size).toBeGreaterThan(50);

    const missing: string[] = [];
    const check = (label: string, icon: string | undefined) => {
      if (!icon || !VALID_ICON_NAMES.has(icon)) {
        missing.push(`${label}: ${String(icon)}`);
      }
    };

    expect(ALL_ARMORY_WEAPONS).toHaveLength(60);
    for (const w of ALL_ARMORY_WEAPONS) check(`weapon:${w.id}`, w.icon);

    expect(WEAPON_EVOLUTIONS).toHaveLength(180);
    for (const evo of WEAPON_EVOLUTIONS) check(`evo:${evo.id}`, evo.icon);

    expect(FIGHTERS.length).toBeGreaterThanOrEqual(15);
    for (const f of FIGHTERS) check(`fighter:${f.name}`, f.icon);

    expect(ALL_PASSIVE_IDS.length).toBeGreaterThanOrEqual(21);
    for (const pid of ALL_PASSIVE_IDS) check(`passive:${pid}`, PASSIVES[pid].icon);

    expect(ALL_SCALING_PASSIVES).toHaveLength(FIGHTERS.length * 3);
    for (const sp of ALL_SCALING_PASSIVES) check(`scaling_passive:${sp.id}`, sp.icon);

    expect(SKILL_NODES.length).toBeGreaterThan(0);
    for (const n of SKILL_NODES) check(`node:${n.id}`, n.icon);

    for (const u of UPGRADES) check(`upgrade:${u.id}`, u.icon);

    for (const attr of SYNERGY_ATTR_IDS) check(`synergy:${attr}`, SYNERGY_ATTR_META[attr]?.icon);

    for (const [wid, g] of Object.entries(WEAPON_GUIDE)) {
      if (g.look?.icon) check(`weaponGuide:${wid}`, g.look.icon);
    }

    expect(missing).toEqual([]);
  });
});

// ─── 1. WeaponExplainer, evolutionViewModel & weaponUpgradeDiff PBT ─────────

describe('Bucket 2 PBT — 1. WeaponExplainer, Evolution ViewModels & Upgrade Diffs', () => {
  beforeEach(() => {
    mockRenderedIconNames.clear();
  });

  it('exhaustive catalog sweep: all 60 weapons × Lv 1–5 × all 180 evolutions × Lab tiers 0–3 × colorblind', () => {
    const validSynergySet = new Set<string>(SYNERGY_ATTR_IDS);

    for (const weaponId of ALL_ARMORY_WEAPON_IDS) {
      const base = armoryBaseWeapon(weaponId);
      expect(base).toBeDefined();
      if (!base) continue;

      // Guide & role coverage
      expect(hasWeaponGuide(weaponId)).toBe(true);
      expect(hasWeaponRole(weaponId)).toBe(true);
      const guide = weaponGuide(weaponId);
      expect(guide.tip.trim().length).toBeGreaterThan(0);
      assertCleanUiText(guide.tip, `weaponGuide:${weaponId}`);
      if (guide.look) {
        expect(guide.look.text.trim().length).toBeGreaterThan(0);
        assertCleanUiText(guide.look.text, `weaponGuide.look:${weaponId}`);
      }
      expect(weaponRole(weaponId)).toBeTruthy();

      // 3 authored evolutions with canonical slot indices [0, 1, 2]
      const evos = evolutionsForWeapon(weaponId);
      expect(evos).toHaveLength(3);
      expect(evos.map(e => e.slotIndex)).toEqual([0, 1, 2]);

      // Synergy tags deduplicated & valid
      const tags = buildWeaponSynergyTags(weaponId, 1);
      const seenAttrs = new Set<string>();
      for (const t of tags) {
        expect(validSynergySet.has(t.id)).toBe(true);
        expect(seenAttrs.has(t.id)).toBe(false);
        seenAttrs.add(t.id);
        expect(VALID_ICON_NAMES.has(t.icon)).toBe(true);
        expect(t.label.trim().length).toBeGreaterThan(0);
        assertCleanUiText(`${t.label} ${t.hookText}`, `synergyTag:${weaponId}:${t.id}`);
      }

      // Built weapon copy across all levels 1..5
      for (let lv = 1; lv <= 5; lv++) {
        const built = getArmoryWeapon(weaponId, { [weaponId]: { level: lv, tuning: {} } });
        expect(built).toBeDefined();
        if (!built) continue;
        expect(built.name.trim().length).toBeGreaterThan(0);
        expect(built.description.trim().length).toBeGreaterThan(0);
        assertCleanUiText(`${built.name} ${built.description}`, `weapon:${weaponId}:lv${lv}`);
      }

      // Level upgrade diffs across all 1 <= fromLv < toLv <= 5
      for (let fromLv = 1; fromLv < 5; fromLv++) {
        for (let toLv = fromLv + 1; toLv <= 5; toLv++) {
          const diff = weaponLevelDiff(base, fromLv, toLv);
          expect(diff.fromLevel).toBe(fromLv);
          expect(diff.toLevel).toBe(toLv);
          for (const st of diff.stats) {
            expect(Number.isFinite(st.from)).toBe(true);
            expect(Number.isFinite(st.to)).toBe(true);
            expect(Number.isFinite(st.delta)).toBe(true);
            expect(Number.isFinite(st.maxValue)).toBe(true);
            expect(st.fromText.trim().length).toBeGreaterThan(0);
            expect(st.toText.trim().length).toBeGreaterThan(0);
            expect(st.deltaText.trim().length).toBeGreaterThan(0);
            assertCleanUiText(
              `${st.label} ${st.fromText} ${st.toText} ${st.deltaText} ${formatStatDelta(st.unit, st.delta)}`,
              `weaponLevelDiff:${weaponId}:${fromLv}->${toLv}:${st.key}`
            );
          }
          if (diff.changes.length === 0 && toLv < 5 && diff.stats.length > 0) {
            expect(diff.nextBreakpoint).toBeDefined();
            expect(diff.nextBreakpoint!.level).toBeGreaterThan(toLv);
            expect(diff.nextBreakpoint!.changes.length).toBeGreaterThan(0);
          }
        }
      }

      // Evolutions view model across Lab tiers 0..3 × colorblind false/true
      for (const colorblind of [false, true]) {
        for (const labTier of [0, 1, 2, 3]) {
          const summary = buildWeaponEvolutionsForWeapon(weaponId, {
            allUnlocked: true,
            colorblind,
            labTier,
          });
          expect(summary.options).toHaveLength(3);
          for (const opt of summary.options) {
            expect(VALID_ICON_NAMES.has(opt.icon)).toBe(true);
            expect(opt.name.trim().length).toBeGreaterThan(0);
            expect(opt.conditionShort.trim().length).toBeGreaterThan(0);
            expect(opt.conditionFull.trim().length).toBeGreaterThan(0);
            expect(opt.effectText.trim().length).toBeGreaterThan(0);
            expect(opt.effectText.length).toBeLessThanOrEqual(155);
            expect(opt.shortVerb.trim().length).toBeGreaterThan(0);

            if (opt.permanent || opt.oneShot) {
              expect(opt.durationSec).toBeNull();
            }
            for (const edge of opt.synergyEdges) {
              expect(VALID_ICON_NAMES.has(edge.icon)).toBe(true);
              expect(validSynergySet.has(edge.id)).toBe(true);
            }
            assertCleanUiText(
              `${opt.name} ${opt.conditionShort} ${opt.conditionFull} ${opt.effectText} ${opt.shortVerb}`,
              `evoVM:${opt.id}:cb=${colorblind}:lab=${labTier}`
            );
          }
        }
      }
    }
  });

  it('mounts <WeaponExplainer> across all 60 Armory weapons cleanly with zero stale countdown badges on permanent evolutions', () => {
    ALL_ARMORY_WEAPON_IDS.forEach((weaponId, idx) => {
      const lv = (idx % 5) + 1;
      const weapon = getArmoryWeapon(weaponId, { [weaponId]: { level: lv, tuning: {} } })!;
      const evos = evolutionsForWeapon(weaponId);
      const equipped = evos[idx % evos.length];
      const mode: WeaponExplainerEvoMode = idx % 2 === 0 ? 'select' : 'preview';

      const view = render(
        <WeaponExplainer
          weapon={weapon}
          build={{ level: lv, tuning: {} }}
          evolutionMode={mode}
          equippedEvolutionId={equipped.id}
          allEvolutionsUnlocked
          showEvolutionsWhenClosed={mode === 'select'}
          defaultOpen={idx % 3 === 0}
          evolutionLabTier={idx % 4}
          upgradeToLevel={lv < 5 ? lv + 1 : undefined}
          onSelectEvolution={mode === 'select' ? jest.fn() : undefined}
        />
      );

      const whatNode = view.getByTestId(`weapon-explainer-what-${weaponId}`);
      expect(whatNode).toBeTruthy();

      const textList = collectAllText(view.toJSON());
      const fullCopy = textList.join(' ');
      expect(fullCopy.length).toBeGreaterThan(10);
      assertCleanUiText(fullCopy, `WeaponExplainer:all60:${weaponId}:lv${lv}`);

      // Permanent evolutions must never display stale countdown timer pills (e.g. "20s", "26s")
      if (resolveEvolutionLifecycle(equipped) === 'permanent') {
        expect(fullCopy).not.toMatch(/ACTIVE · \d+s\b/);
        expect(fullCopy).not.toMatch(new RegExp(`${equipped.name}[^•]*·\\s*(?:20|22|24|26|28)s\\b`));
      }

      view.unmount();
    });

    assertAllRenderedIconsValid('WeaponExplainer:all60');
  });

  it('PBT: randomized <WeaponExplainer> across levels 1–5, tuning, Lab tiers 0–3, modes, growth, and live combat phases (permanent evos never show countdowns)', () => {
    fc.assert(
      fc.property(
        arbWeaponWithBuild,
        arbLabTier,
        arbEvoMode,
        arbEvoPhase,
        fc.integer({ min: 1, max: 5 }),
        fc.integer({ min: 1000, max: 28_000 }),
        fc.integer({ min: 0, max: 5 }),
        fc.boolean(),
        fc.integer({ min: 0, max: 2 }),
        (wb, labTier, mode, phase, ascensionTier, activeRemainingMs, growthStacks, defaultOpen, evoSlotIdx) => {
          const weapon = getArmoryWeapon(wb.weaponId, {
            [wb.weaponId]: { level: wb.level, tuning: wb.tuning },
          })!;
          const evos = evolutionsForWeapon(wb.weaponId);
          const evo = evos[evoSlotIdx % evos.length];
          const lifecycle = resolveEvolutionLifecycle(evo);
          const isPerm = lifecycle === 'permanent';

          const runtime = makeLiveEvoRuntime(wb.weaponId, evo.id, {
            phase,
            permanent: isPerm,
            ascensionTier,
            progress: phase === 'charging' ? 1 : 0,
            target: 3,
            activeRemainingMs,
            overchargeProgress: 1,
            overchargeTarget: 3,
            triggersCount: phase === 'active' ? ascensionTier : 1,
          });
          const liveVM = buildEvolutionLiveState(runtime)!;
          expect(isLiveEvoPermanent(liveVM)).toBe(isPerm);

          const growthDefs = WEAPON_GROWTH[wb.weaponId] ?? [];
          const growth =
            growthDefs.length > 0 && growthStacks > 0
              ? { [growthKey(wb.weaponId, 0)]: { stacks: growthStacks, progress: 0 } }
              : undefined;

          const upgradeToLevel = wb.level < 5 ? wb.level + 1 : undefined;

          const view = render(
            <WeaponExplainer
              weapon={weapon}
              build={{ level: wb.level, tuning: wb.tuning }}
              evolutionMode={mode}
              equippedEvolutionId={evo.id}
              allEvolutionsUnlocked
              liveEvolution={mode === 'live' ? liveVM : null}
              evolutionLabTier={labTier}
              growth={growth}
              defaultOpen={defaultOpen}
              showEvolutionsWhenClosed={mode === 'select'}
              upgradeToLevel={upgradeToLevel}
              beltSynergyIds={beltSynergyAttrSet([wb.weaponId, 'flint-spark'], wb.weaponId)}
              onSelectEvolution={mode === 'select' ? jest.fn() : undefined}
            />
          );

          const fullCopy = collectAllText(view.toJSON()).join(' ');
          expect(fullCopy.length).toBeGreaterThan(5);
          assertCleanUiText(
            fullCopy,
            `WeaponExplainer:PBT:${wb.weaponId}:lv${wb.level}:mode=${mode}:phase=${phase}`
          );

          if (mode === 'live' && isPerm && phase === 'active') {
            expect(fullCopy).toContain(`ACTIVE · Tier ${ascensionTier}`);
            const fakeSecs = Math.ceil(activeRemainingMs / 1000);
            expect(fullCopy).not.toContain(`ACTIVE · ${fakeSecs}s`);
            expect(fullCopy).not.toMatch(/\bACTIVE · \d+s\b/);
          }

          view.unmount();
        }
      ),
      pbtParams({ numRuns: 25 })
    );

    assertAllRenderedIconsValid('WeaponExplainer:PBT');
  });

  it('PBT: locked evolutions stay strictly spoiler-free across Adventure & Starfall Summit contexts', () => {
    fc.assert(
      fc.property(
        arbWeaponId,
        arbUnlockContext,
        fc.subarray([0, 1, 2], { minLength: 0, maxLength: 2 }),
        fc.constantFrom<'select' | 'preview'>('select', 'preview'),
        (weaponId, unlockContext, unlockedIndices, mode) => {
          const weapon = getArmoryWeapon(weaponId)!;
          const evos = evolutionsForWeapon(weaponId);
          const unlockedSet = new Set(unlockedIndices.map(i => evos[i].id));
          const unlockedIds = [...unlockedSet];
          const lockedEvos = evos.filter(e => !unlockedSet.has(e.id));
          const save = createPbtSave({ weapons: [weaponId], unlockedWeaponEvolutions: unlockedIds });

          const view = render(
            <WeaponExplainer
              weapon={weapon}
              evolutionMode={mode}
              equippedEvolutionId={unlockedIds[0] ?? null}
              unlockedEvolutionIds={unlockedIds}
              allEvolutionsUnlocked={false}
              evolutionUnlockContext={unlockContext}
              showEvolutionsWhenClosed={mode === 'select'}
              defaultOpen
              saveContext={save}
            />
          );

          const fullCopy = collectAllText(view.toJSON()).join(' ');
          assertCleanUiText(fullCopy, `WeaponExplainer:locked:${weaponId}:${unlockContext}`);

          for (const locked of lockedEvos) {
            // Locked evolution's effect tagline must NEVER leak
            expect(fullCopy).not.toContain(locked.tagline);
            // Locked evolution's name must not leak unless it happens to match weapon name itself
            if (locked.name !== weapon.name) {
              expect(fullCopy).not.toContain(locked.name);
            }
          }

          view.unmount();
        }
      ),
      pbtParams({ numRuns: 20 })
    );

    assertAllRenderedIconsValid('WeaponExplainer:locked');
  });

  it('PBT: <WeaponUpgradePreviewStrip> and <WeaponUpgradeCelebration> render clean diffs across randomized upgrades', () => {
    fc.assert(
      fc.property(
        arbWeaponWithBuild,
        fc.integer({ min: 1, max: 4 }),
        fc.boolean(),
        (wb, deltaLevels, compact) => {
          const fromLevel = Math.min(4, wb.level);
          const toLevel = Math.min(5, fromLevel + deltaLevels);
          const base = armoryBaseWeapon(wb.weaponId)!;

          const preview = render(
            <WeaponUpgradePreviewStrip
              weapon={base}
              fromLevel={fromLevel}
              toLevel={toLevel}
              tuning={wb.tuning}
              compact={compact}
              testID="pbt-upgrade-preview"
            />
          );
          const previewText = collectAllText(preview.toJSON()).join(' ');
          expect(previewText.length).toBeGreaterThan(0);
          assertCleanUiText(previewText, `UpgradePreview:${wb.weaponId}:${fromLevel}->${toLevel}`);
          preview.unmount();

          const celeb = render(
            <WeaponUpgradeCelebration
              weapon={base}
              fromLevel={fromLevel}
              toLevel={toLevel}
              tuning={wb.tuning}
              onDismiss={jest.fn()}
              testID="pbt-upgrade-celeb"
            />
          );
          const celebText = collectAllText(celeb.toJSON()).join(' ');
          expect(celebText.length).toBeGreaterThan(0);
          assertCleanUiText(celebText, `UpgradeCelebration:${wb.weaponId}:${fromLevel}->${toLevel}`);
          celeb.unmount();
        }
      ),
      pbtParams({ numRuns: 20 })
    );

    assertAllRenderedIconsValid('WeaponUpgradeDelta:PBT');
  });
});

// ─── 2. Exhaustive DamageSourceExplainer Sweep ──────────────────────────────

describe('Bucket 2 PBT — 2. DamageSourceExplainer Exhaustive & Fight-Emitted Source Sweep', () => {
  beforeEach(() => {
    mockRenderedIconNames.clear();
  });

  const assertDedicatedSourceCopy = (sourceId: string) => {
    const info = resolveDamageSourceCopy({ sourceId });
    const rawId = sourceId.includes(':') ? sourceId.slice(sourceId.indexOf(':') + 1) : sourceId;

    expect(VALID_ICON_NAMES.has(info.icon)).toBe(true);
    expect(info.title.trim().length).toBeGreaterThan(0);
    expect(info.what.trim().length).toBeGreaterThan(0);
    expect(info.subtitle.trim().length).toBeGreaterThan(0);
    expect(info.categoryLabel.trim().length).toBeGreaterThan(0);

    // Must never fall through to generic fallback or leak raw IDs
    if (info.what === GENERIC_FALLBACK_WHAT) {
      throw new Error(
        `[${sourceId}] Fell through to generic DamageSourceExplainer fallback (title=${JSON.stringify(info.title)})`
      );
    }
    if (info.title === sourceId || info.title === rawId || /^[a-z0-9]+_[a-z0-9_]+$/.test(info.title)) {
      throw new Error(`[${sourceId}] Leaked raw source ID as title: ${JSON.stringify(info.title)}`);
    }

    assertCleanUiText(
      [
        info.title,
        info.subtitle,
        info.categoryLabel,
        info.what,
        ...info.details.map(d => `${d.title} ${d.text}`),
      ].join(' '),
      `resolveDamageSourceCopy(${sourceId})`
    );
    for (const d of info.details) {
      expect(VALID_ICON_NAMES.has(d.icon)).toBe(true);
    }
  };

  it('resolves all 60 weapon:<id> refs to WeaponExplainer routing via resolveDamageSourceMeta & resolveBreakdownSource', () => {
    for (const weaponId of ALL_ARMORY_WEAPON_IDS) {
      const ref = `weapon:${weaponId}`;
      const meta = resolveDamageSourceMeta({ sourceRef: ref, held: [weaponId] });
      expect(meta.kind).toBe('weapon');
      expect(meta.weaponId).toBe(weaponId);
      expect(meta.name).not.toBe(weaponId);
      expect(VALID_ICON_NAMES.has(meta.icon)).toBe(true);

      const routed = resolveBreakdownSource({ sourceRef: ref, label: meta.name }, [weaponId]);
      expect(routed.kind).toBe('weapon');
      expect(routed.weaponId).toBe(weaponId);
    }
  });

  it('exhaustive sweep: all 180 evo:*, 20 passive:*, all node:*, all upgrade:*, 30 synergy:*, set:*, fx:*, and standard bonus:* resolve cleanly without fallback', () => {
    const standardSources: string[] = [
      ...ALL_EVOLUTION_IDS.map(id => `evo:${id}`),
      ...ALL_PASSIVE_IDS.map(id => `passive:${id}`),
      ...SKILL_NODES.map(n => `node:${n.id}`),
      ...UPGRADES.map(u => `upgrade:${u.id}`),
      ...SYNERGY_ATTR_IDS.map(a => `synergy:${a}`),
      'bonus:synergy',
      'bonus:holo',
      'set:holo',
      'bonus:parry',
      'bonus:surge',
      'bonus:rainbow',
      'bonus:purity',
      'bonus:traps',
      'bonus:board_power',
      'bonus:battle_scaling',
      'bonus:time_surge',
      'bonus:clock_slow',
      'bonus:number_lock',
      'bonus:flat',
      'bonus:mult',
      'bonus:next_set_boost',
      'bonus:foe_weakness',
      'set:cards',
      'set:card_bonus',
      'fx:burn',
      'fx:blast',
      'fx:laser',
      'fx:ricochet',
      'fx:link',
      'fx:board_wipe',
      'fx:triggered',
    ];

    for (const sourceId of standardSources) {
      assertDedicatedSourceCopy(sourceId);
    }
  });

  it('exhaustive sweep: all 42 scaling_passive:<id> resolve to dedicated copy (pins Bug #4)', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...(ALL_SCALING_PASSIVE_IDS as [ScalingPassiveId, ...ScalingPassiveId[]])),
        spId => {
          assertDedicatedSourceCopy(`scaling_passive:${spId}`);
        }
      ),
      { seed: 20260417, numRuns: ALL_SCALING_PASSIVE_IDS.length }
    );
  });

  it('exhaustive sweep: summit:* and bonus:marks / bonus:all_unique resolve to dedicated copy (pins Bug #4)', () => {
    const canonicalMissingHandlers = [
      'summit:resonance',
      'summit:slot_mastery',
      'bonus:marks',
      'bonus:all_unique',
    ] as const;

    fc.assert(
      fc.property(fc.constantFrom(...canonicalMissingHandlers), sourceId => {
        assertDedicatedSourceCopy(sourceId);
      }),
      { seed: 20260417, numRuns: 20 }
    );
  });

  it('PBT: renders <DamageSourceExplainer defaultOpen> cleanly across randomized canonical sources', () => {
    const renderPool: string[] = [
      ...ALL_EVOLUTION_IDS.map(id => `evo:${id}`),
      ...ALL_PASSIVE_IDS.map(id => `passive:${id}`),
      ...SKILL_NODES.map(n => `node:${n.id}`),
      ...UPGRADES.map(u => `upgrade:${u.id}`),
      ...SYNERGY_ATTR_IDS.map(a => `synergy:${a}`),
      'bonus:holo',
      'bonus:parry',
      'bonus:surge',
      'bonus:rainbow',
      'bonus:purity',
      'bonus:traps',
      'bonus:board_power',
      'bonus:battle_scaling',
      'bonus:time_surge',
      'bonus:clock_slow',
      'bonus:number_lock',
      'set:cards',
      'set:card_bonus',
      'fx:burn',
      'fx:blast',
      'fx:laser',
      'fx:ricochet',
      'fx:link',
    ];

    fc.assert(
      fc.property(
        fc.constantFrom(...(renderPool as [string, ...string[]])),
        fc.double({ min: 0.01, max: 1, noNaN: true }),
        (sourceId, share) => {
          const view = render(
            <DamageSourceExplainer
              sourceId={sourceId}
              badge={`${Math.round(share * 100)}% Damage`}
              result={{ text: '120 total damage · 3 hits', share }}
              defaultOpen
            />
          );
          const copy = collectAllText(view.toJSON()).join(' ');
          expect(copy.length).toBeGreaterThan(10);
          assertCleanUiText(copy, `DamageSourceExplainer:render:${sourceId}`);
          view.unmount();
        }
      ),
      pbtParams({ numRuns: 25 })
    );

    assertAllRenderedIconsValid('DamageSourceExplainer:render');
  });

  it('PBT: every sourceRef dynamically emitted during randomized multi-step fights resolves accurately (catches live scaling_passive / bonus:marks / bonus:all_unique / summit fallthroughs)', () => {
    fc.assert(
      fc.property(
        arbFighterName.chain(fighter =>
          fc.record({
            fighter: fc.constant(fighter),
            scalingPassive: arbScalingPassiveForFighter(fighter),
            skillNodes: arbSkillNodesForFighter(fighter, { min: 0, max: 5, includeGlassCannon: false }),
            weapons: arbWeaponLoadout(2, 5),
            levelId: arbLevelId,
            seed: arbSeed,
            steps: arbPbtStepSequence(4, 10),
          })
        ),
        cfg => {
          const run0 = startPbtFight({
            fighter: cfg.fighter,
            scalingPassive: cfg.scalingPassive,
            skillNodes: cfg.skillNodes,
            weapons: cfg.weapons,
            levelId: cfg.levelId,
            seed: cfg.seed,
            foeHp: 2000,
          });
          const { finalState: run } = playFightSequence(run0, cfg.steps, { autoNextWave: true });

          const dynamicRefs = new Set<string>();
          for (const entry of run.log) {
            if (entry.set) {
              for (const it of entry.set.flatItems ?? []) if (it.sourceRef) dynamicRefs.add(it.sourceRef);
              for (const it of entry.set.multItems ?? []) if (it.sourceRef) dynamicRefs.add(it.sourceRef);
              for (const it of entry.set.collateralItems ?? []) if (it.sourceRef) dynamicRefs.add(it.sourceRef);
              for (const it of entry.set.cardPowerItems ?? []) if (it.sourceRef) dynamicRefs.add(it.sourceRef);
              for (const it of entry.set.slotBonusItems ?? []) if (it.sourceRef) dynamicRefs.add(it.sourceRef);
            }
            for (const line of entry.lines) {
              if (line.sourceRef) dynamicRefs.add(line.sourceRef);
            }
          }
          const primed = computePrimedEquation(run);
          for (const item of primed.items) {
            if (item.sourceRef) dynamicRefs.add(item.sourceRef);
          }
          const story = buildDamageStory(run);
          for (const src of story.sources) {
            dynamicRefs.add(src.id);
          }

          const heldIds = run.weapons.map(w => w.id);
          for (const ref of dynamicRefs) {
            if (ref.startsWith('weapon:')) {
              const routed = resolveBreakdownSource({ sourceRef: ref, label: ref }, heldIds);
              expect(routed.kind).toBe('weapon');
              expect(routed.weaponId).toBe(ref.slice(7));
              expect(VALID_ICON_NAMES.has(routed.icon)).toBe(true);
            } else {
              assertDedicatedSourceCopy(ref);
            }
          }
        }
      ),
      pbtParams({ numRuns: 15 })
    );
  });
});

// ─── 3. MatchBreakdownReceipt & BattleDamageStory UI Render PBT ─────────────

describe('Bucket 2 PBT — 3. MatchBreakdownReceipt & BattleDamageStory UI Render PBT', () => {
  beforeEach(() => {
    mockRenderedIconNames.clear();
  });

  it('PBT: <MatchBreakdownReceipt> renders live fight receipts cleanly, reconciles headline total with entry.damage, and routes row dropdowns honestly', () => {
    fc.assert(
      fc.property(
        arbFighterName.chain(fighter =>
          arbWeaponLoadout(2, 5).chain(weapons =>
            arbEvoMapForWeapons(
              weapons.map(w => w.id),
              { optional: true }
            ).chain(equippedEvolutions =>
              fc.record({
                fighter: fc.constant(fighter),
                scalingPassive: arbScalingPassiveForFighter(fighter, { nullable: true }),
                weapons: fc.constant(weapons),
                equippedEvolutions: fc.constant(equippedEvolutions),
                levelId: arbLevelId,
                seed: arbSeed,
                steps: arbPbtStepSequence(3, 8),
              })
            )
          )
        ),
        cfg => {
          let run = startPbtFight({
            fighter: cfg.fighter,
            scalingPassive: cfg.scalingPassive,
            weapons: cfg.weapons,
            equippedEvolutions: cfg.equippedEvolutions,
            levelId: cfg.levelId,
            seed: cfg.seed,
            foeHp: 2000,
          });
          // Guarantee at least one match is scored
          run = playValidMatch(run, 0);
          run = playFightSequence(run, cfg.steps, { autoNextWave: true }).finalState;

          const setEntries = run.log.filter((e): e is FightLogEntry => e.kind === 'set');
          if (setEntries.length === 0) return;

          const lastEntry = setEntries[setEntries.length - 1];
          const heldIds = run.weapons.map(w => w.id);
          const ignition = ignitionFromLogEntry(lastEntry, heldIds, run.foeName);
          if (!ignition) return;

          const ctx = buildBreakdownContext(run, 'preview');
          const view = render(
            wrap(
              <MatchBreakdownReceipt
                testID="pbt-receipt"
                title="MATCH RECEIPT"
                ignition={ignition}
                cards={lastEntry.cards}
                context={ctx}
                cardTestIdPrefix="pbt-card"
                rowTestIdPrefix="pbt-row"
              />
            )
          );

          const fullCopy = collectAllText(view.toJSON()).join(' ');
          assertCleanUiText(fullCopy, `MatchBreakdownReceipt:${cfg.fighter}:${cfg.seed}`);

          // Headline equation bar total must match logged entry.damage
          const eqNode = view.getByTestId('pbt-receipt-equation');
          const eqText = collectAllText(eqNode.children).join(' ');
          const breakdown = buildBalatroBreakdown(ignition);
          expect(eqText).toContain(`${fmtEqNum(breakdown.finalTotal)} dmg`);
          expect(Math.abs(breakdown.finalTotal - lastEntry.damage)).toBeLessThanOrEqual(
            1 + (ignition.followUps?.length ?? 0)
          );

          // Tap first 3 breakdown rows to verify canonical WeaponExplainer vs DamageSourceExplainer routing
          const rowsToTap = Math.min(3, breakdown.steps.length);
          for (let i = 0; i < rowsToTap; i++) {
            const step = breakdown.steps[i];
            fireEvent.press(view.getByTestId(`pbt-row-${i}`));
            const detail = view.getByTestId(`pbt-row-detail-${i}`);
            const detailText = collectAllText(detail.children).join(' ');
            assertCleanUiText(detailText, `MatchBreakdownReceipt:rowDetail:${step.sourceRef ?? step.label}`);

            const meta = resolveBreakdownSource(
              { sourceRef: step.sourceRef, label: step.label, rawLabel: step.rawLabel },
              heldIds
            );
            if (meta.kind === 'weapon' && meta.weaponId) {
              expect(view.getByTestId(`weapon-explainer-${meta.weaponId}`)).toBeTruthy();
              expect(view.queryByTestId(`damage-source-explainer-weapon:${meta.weaponId}`)).toBeNull();
            } else {
              expect(view.getByTestId(`damage-source-explainer-${meta.id}`)).toBeTruthy();
            }
          }

          // Tap first matched card to verify clean card explanation drawer
          if (lastEntry.cards && lastEntry.cards.length > 0) {
            fireEvent.press(view.getByTestId('pbt-card-0'));
            const cardDetail = view.getByTestId('pbt-card-detail-0');
            assertCleanUiText(
              collectAllText(cardDetail.children).join(' '),
              `MatchBreakdownReceipt:cardDetail:${cfg.seed}`
            );
          }

          view.unmount();
        }
      ),
      pbtParams({ numRuns: 15 })
    );

    assertAllRenderedIconsValid('MatchBreakdownReceipt:PBT');
  });

  it('PBT: <MatchBreakdownReceipt> explains BOTH Holo and Power when a card has both (pins Bug #11a)', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 25 }), powerBonus => {
        const run = startPbtFight({
          fighter: 'Orange Tabby',
          weapons: ['field-stone', 'war-drum'],
          seed: 42,
        });
        const ctx = buildBreakdownContext(run, 'live');
        const cards: FightLogCard[] = [
          {
            shape: 'diamond',
            color: 'red',
            number: 2,
            shading: 'solid',
            tags: ['Holo +4 ×1.2', `Power +${powerBonus}`],
            points: 2 + 4 + powerBonus,
          },
          { shape: 'oval', color: 'green', number: 1, shading: 'open', tags: [], points: 2 },
          { shape: 'squiggle', color: 'purple', number: 3, shading: 'striped', tags: [], points: 2 },
        ];
        const totalCards = 10 + powerBonus;
        const ignition: SetIgnition = {
          id: 1,
          math: {
            baseCards: 6,
            cardBonus: 4 + powerBonus,
            cards: totalCards,
            collateral: {},
            flatBonus: 0,
            baseDamageBeforeMult: totalCards,
            multiplier: 1.2,
            multItems: [{ label: 'Holo (1×)', amount: 1.2, sourceRef: 'bonus:holo' }],
            extra: 0,
            hit: Math.round(totalCards * 1.2),
            rainbow: false,
            diffTraits: 3,
            graceUsed: false,
            sinceLastMs: 1000,
            combo: 1,
          },
          turnDamage: Math.round(totalCards * 1.2),
          lethal: false,
          isBossOrElite: false,
          foeName: run.foeName,
        };

        const view = render(
          wrap(
            <MatchBreakdownReceipt
              testID="pbt-holo-power-receipt"
              title="HOLO+POWER RECEIPT"
              ignition={ignition}
              cards={cards}
              context={ctx}
              cardTestIdPrefix="pbt-hpcard"
              rowTestIdPrefix="pbt-hprow"
            />
          )
        );
        fireEvent.press(view.getByTestId('pbt-hpcard-0'));
        const detailText = collectAllText(view.getByTestId('pbt-hpcard-detail-0').children).join(' ');
        assertCleanUiText(detailText, `MatchBreakdownReceipt:holo_power:${powerBonus}`);
        expect(detailText).toMatch(/Holo/i);
        expect(detailText).toMatch(/Power/i);
        view.unmount();
      }),
      pbtParams({ numRuns: 10 })
    );
    assertAllRenderedIconsValid('MatchBreakdownReceipt:holo_power');
  });

  it('PBT: <MatchBreakdownReceipt> faithfully reflects Tar, Mark: Wanted, Cairn, and Sticky Piñata card badges & explanations (pins Bug #11b)', () => {
    const arbSpecialTagScenario = fc.constantFrom<
      'tar' | 'mark_wanted' | 'cairn' | 'sticky_pinata'
    >('tar', 'mark_wanted', 'cairn', 'sticky_pinata');

    fc.assert(
      fc.property(
        arbSpecialTagScenario,
        fc.integer({ min: 1, max: 3 }),
        (scenario, cairnTier) => {
          const run = startPbtFight({
            fighter: 'Cairn Turtle',
            weapons: ['bounty-poster', 'tar-pit', 'pinata'],
            seed: 42,
          });
          const ctx = buildBreakdownContext(run, 'live');

          const makeCard = (tags: string[], points: number): FightLogCard => ({
            shape: 'diamond',
            color: 'red',
            number: 2,
            shading: 'solid',
            tags,
            points,
          });

          const makeIgnition = (id: number, flatBonus: number, label: string, sourceRef: string): SetIgnition => ({
            id,
            math: {
              baseCards: 6,
              cards: 6,
              collateral: {},
              flatBonus,
              flatItems: [{ label, amount: flatBonus, sourceRef }],
              baseDamageBeforeMult: 6 + flatBonus,
              multiplier: 1,
              extra: 0,
              hit: 6 + flatBonus,
              rainbow: false,
              diffTraits: 2,
              graceUsed: false,
              sinceLastMs: 1200,
              combo: 1,
            },
            turnDamage: 6 + flatBonus,
            lethal: false,
            isBossOrElite: false,
            foeName: run.foeName,
          });

          const cards: FightLogCard[] =
            scenario === 'tar'
              ? [makeCard(['Tar'], 2), makeCard([], 2), makeCard([], 2)]
              : scenario === 'mark_wanted'
                ? [makeCard(['Mark: Wanted'], 2), makeCard([], 2), makeCard([], 2)]
                : scenario === 'cairn'
                  ? [makeCard([`Cairn T${cairnTier}`], 2), makeCard([], 2), makeCard([], 2)]
                  : [makeCard(['Sticky 2', 'Mark: Piñata +12'], 2), makeCard([], 2), makeCard([], 2)];

          const ignition =
            scenario === 'tar'
              ? makeIgnition(2, 6, 'Tar Pit', 'weapon:tar-pit')
              : scenario === 'mark_wanted'
                ? makeIgnition(3, 8, 'Bounty Poster', 'weapon:bounty-poster')
                : scenario === 'cairn'
                  ? makeIgnition(4, 10, 'Living Monument', 'passive:living_monument')
                  : makeIgnition(5, 12, 'Piñata', 'weapon:pinata');

          const view = render(
            wrap(
              <MatchBreakdownReceipt
                testID="pbt-special-receipt"
                title="SPECIAL RECEIPT"
                ignition={ignition}
                cards={cards}
                context={ctx}
                cardTestIdPrefix="pbt-scard"
                rowTestIdPrefix="pbt-srow"
              />
            )
          );

          const fullCopy = collectAllText(view.toJSON()).join(' ');
          assertCleanUiText(fullCopy, `MatchBreakdownReceipt:special:${scenario}`);

          fireEvent.press(view.getByTestId('pbt-scard-0'));
          const detailText = collectAllText(view.getByTestId('pbt-scard-detail-0').children).join(' ');
          assertCleanUiText(detailText, `MatchBreakdownReceipt:specialCard:${scenario}`);

          if (scenario === 'tar') {
            expect(detailText).toMatch(/Tar|Sticky/i);
            expect(view.queryByTestId('card-sticky-badge')).not.toBeNull();
          } else if (scenario === 'mark_wanted') {
            expect(detailText).toMatch(/Wanted|Bounty/i);
            expect(view.queryByTestId('card-marked-badge')).not.toBeNull();
          } else if (scenario === 'cairn') {
            expect(detailText).toMatch(/Cairn/i);
            expect(view.queryByTestId('card-cairn-frame')).not.toBeNull();
          } else {
            expect(detailText).toMatch(/Piñata/i);
            expect(view.queryByTestId('card-sticky-badge')).not.toBeNull();
            expect(view.queryByTestId('card-marked-badge')).not.toBeNull();
          }

          view.unmount();
        }
      ),
      pbtParams({ numRuns: 20 })
    );

    assertAllRenderedIconsValid('MatchBreakdownReceipt:special');
  });

  it('PBT: <MatchBreakdownReceipt> headline equation handles negative flat modifiers before positive ones without mid-loop clamping (pins Bug #9)', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 8, max: 25 }),
        fc.integer({ min: 10, max: 35 }),
        fc.constantFrom(1, 1.5, 2),
        (negAmt, posAmt, mult) => {
          const run = startPbtFight({
            fighter: 'Orange Tabby',
            weapons: ['echo-stone'],
            heavyHitterTier: 3,
            seed: 42,
          });
          const ctx = buildBreakdownContext(run, 'live');
          const trueBase = Math.max(0, 6 - negAmt + posAmt);
          const trueHit = Math.round(trueBase * mult);

          const ignition: SetIgnition = {
            id: 99,
            math: {
              baseCards: 6,
              cards: 6,
              collateral: {},
              flatBonus: posAmt - negAmt,
              flatItems: [
                { label: 'Eight-Arm Encore', amount: -negAmt, sourceRef: 'evo:echo-stone:eight-arm-encore' },
                { label: 'Heavy Hitter', amount: posAmt, sourceRef: 'upgrade:heavy_hitter' },
              ],
              baseDamageBeforeMult: trueBase,
              multiplier: mult,
              multItems: mult > 1 ? [{ label: 'Rainbow Match', amount: mult, sourceRef: 'bonus:rainbow' }] : [],
              extra: 0,
              hit: trueHit,
              rainbow: mult > 1,
              diffTraits: 3,
              graceUsed: false,
              sinceLastMs: 1000,
              combo: 1,
            },
            turnDamage: trueHit,
            lethal: false,
            isBossOrElite: false,
            foeName: run.foeName,
          };

          const view = render(
            wrap(
              <MatchBreakdownReceipt
                testID="pbt-negflat-receipt"
                title="NEGATIVE FLAT RECEIPT"
                ignition={ignition}
                context={ctx}
                rowTestIdPrefix="pbt-nfrow"
              />
            )
          );
          const eqText = collectAllText(view.getByTestId('pbt-negflat-receipt-equation').children).join(' ');
          assertCleanUiText(eqText, `MatchBreakdownReceipt:negFlat:-${negAmt}+${posAmt}`);
          // Equation bar's BASE × MULT = TOTAL must reflect true un-clamped intermediate sum (not mid-loop clamped base!)
          const bd = buildBalatroBreakdown(ignition);
          expect(bd.finalBase).toBe(trueBase);
          expect(eqText).toContain(`${fmtEqNum(trueBase)} ×`);
          expect(eqText).toContain(`${fmtEqNum(trueHit)} dmg`);
          view.unmount();
        }
      ),
      pbtParams({ numRuns: 15 })
    );
  });

  it('PBT: <BattleDamageStory> renders cleanly on randomized fights, reconciles total damage, and opens canonical row inspectors', () => {
    fc.assert(
      fc.property(
        arbFighterName.chain(fighter =>
          arbWeaponLoadout(2, 5).chain(weapons =>
            arbEvoMapForWeapons(
              weapons.map(w => w.id),
              { optional: true }
            ).chain(equippedEvolutions =>
              fc.record({
                fighter: fc.constant(fighter),
                scalingPassive: arbScalingPassiveForFighter(fighter, { nullable: true }),
                weapons: fc.constant(weapons),
                equippedEvolutions: fc.constant(equippedEvolutions),
                levelId: arbLevelId,
                seed: arbSeed,
                steps: arbPbtStepSequence(4, 10),
                reelMode: fc.boolean(),
              })
            )
          )
        ),
        cfg => {
          let run = startPbtFight({
            fighter: cfg.fighter,
            scalingPassive: cfg.scalingPassive,
            weapons: cfg.weapons,
            equippedEvolutions: cfg.equippedEvolutions,
            levelId: cfg.levelId,
            seed: cfg.seed,
            foeHp: 2000,
          });
          run = playValidMatch(run, 0);
          run = playFightSequence(run, cfg.steps, { autoNextWave: true }).finalState;

          const story = buildDamageStory(run);
          if (story.totalDamage <= 0 || story.sources.length === 0) return;

          const view = render(
            wrap(
              <BattleDamageStory
                story={story}
                weaponBuilds={run.weaponBuilds}
                equippedEvolutions={run.equippedEvolutions}
                allEvolutionsUnlocked
                reduced
                muted
                defaultExpanded
                reelMode={cfg.reelMode}
                slotBonus={run.slotBonus}
                testID="pbt-story"
              />
            )
          );

          const fullCopy = collectAllText(view.toJSON()).join(' ');
          assertCleanUiText(fullCopy, `BattleDamageStory:${cfg.fighter}:${cfg.seed}`);

          // Headline summary total matches story.totalDamage
          const summaryTotal = collectRawText(view.getByTestId('pbt-story-summary-total').children).trim();
          expect(summaryTotal).toBe(`${Math.round(story.totalDamage).toLocaleString()} Damage`);

          // Tap top 2 rows in non-reel mode to verify inline WeaponExplainer / DamageSourceExplainer
          if (!cfg.reelMode) {
            const visibleCount = Math.min(2, story.sources.length);
            for (let i = 0; i < visibleCount; i++) {
              const src = story.sources[i];
              fireEvent.press(view.getByTestId(`pbt-story-row-${i}`));
              const inspector = view.getByTestId('pbt-story-inspector');
              const inspectorCopy = collectAllText(inspector.children).join(' ');
              assertCleanUiText(inspectorCopy, `BattleDamageStory:inspector:${src.id}`);

              if (src.kind === 'weapon' && src.weaponId && getArmoryWeapon(src.weaponId)) {
                expect(view.getByTestId(`weapon-explainer-${src.weaponId}`)).toBeTruthy();
              } else {
                expect(view.getByTestId(`damage-source-explainer-${src.id}`)).toBeTruthy();
              }
            }
          }

          view.unmount();
        }
      ),
      pbtParams({ numRuns: 15 })
    );

    assertAllRenderedIconsValid('BattleDamageStory:PBT');
  });
});

// ─── 4. PassiveChips, GearChips & HudInspector HUD Honesty PBT ──────────────

describe('Bucket 2 PBT — 4. PassiveChips, GearChips & HudInspector HUD Honesty PBT', () => {
  beforeEach(() => {
    mockRenderedIconNames.clear();
  });

  it('exhaustive sweep: all 14 fighters, 20 core passives, 42 scaling passives, and GearChips render cleanly with valid icons', () => {
    // 1. All 14 fighters × their core passives × both collapseIdle modes
    for (const fighterName of ALL_FIGHTER_NAMES) {
      const fighter = getFighter(fighterName);
      const scalingDefs = scalingPassivesForFighter(fighterName);

      for (const sp of scalingDefs) {
        const run = startPbtFight({
          fighter: fighterName,
          scalingPassive: sp.id,
          weapons: ['bounty-poster', 'snowball', 'collectors-album', 'glass-sword'],
          seed: 7,
        });

        // Verify describePassive on live tuning
        for (const pid of fighter.passives) {
          const pDef = getPassive(pid);
          const liveTuning = Object.fromEntries(
            Object.keys(pDef.tuning).map(k => [k, passiveTuningOf(run, k)])
          );
          const desc = describePassive(pid, liveTuning);
          expect(desc.trim().length).toBeGreaterThan(0);
          assertCleanUiText(desc, `describePassive:${fighterName}:${pid}:${sp.id}`);
        }

        // Render ScalingPassiveChip (both idle and lit)
        const litRun: RunState = {
          ...run,
          passive: { ...run.passive, scalingStacks: 3, scalingMult: 1.56 },
        };
        const spView = render(<ScalingPassiveChip run={litRun} onPress={jest.fn()} />);
        const spCopy = collectAllText(spView.toJSON()).join(' ');
        expect(spCopy.length).toBeGreaterThan(0);
        assertCleanUiText(spCopy, `ScalingPassiveChip:${sp.id}`);
        spView.unmount();
      }

      // Render PassiveChips for this fighter
      const baseRun = startPbtFight({
        fighter: fighterName,
        scalingPassive: scalingDefs[0].id,
        seed: 11,
      });
      for (const pid of fighter.passives) {
        for (const collapseIdle of [false, true]) {
          const pView = render(
            <PassiveChip id={pid} run={baseRun} collapseIdle={collapseIdle} onPress={jest.fn()} />
          );
          const pCopy = collectAllText(pView.toJSON()).join(' ');
          assertCleanUiText(pCopy, `PassiveChip:${fighterName}:${pid}:collapse=${collapseIdle}`);
          pView.unmount();
        }
      }
    }

    // 2. March HareBeatChip across RUSH / ON BEAT / DRAG & Fermata shield states
    const hareBase = startPbtFight({
      fighter: 'March Hare',
      scalingPassive: 'hare_fermata_overture',
      seed: 13,
    });
    for (const [setsThisWave, elapsed, shield] of [
      [0, 0, false],
      [1, 1000, false],
      [1, 3000, true],
      [1, 6000, false],
    ] as const) {
      const hareRun: RunState = {
        ...hareBase,
        setsThisWave,
        passive: {
          ...hareBase.passive,
          hareBeatElapsedMs: elapsed,
          hareHarmony: 3,
          hareFermataShield: shield,
        },
      };
      const hv = render(<HareBeatChip run={hareRun} active effects onPress={jest.fn()} />);
      const hCopy = collectAllText(hv.toJSON()).join(' ');
      expect(hCopy.length).toBeGreaterThan(0);
      assertCleanUiText(hCopy, `HareBeatChip:elapsed=${elapsed}:shield=${shield}`);
      hv.unmount();
    }

    // 3. GearChips across all trick weapons (intact + broken Glass Sword, all bounty attributes × colorblind)
    const trickRun = startPbtFight({
      fighter: 'Corgi',
      weapons: ['bounty-poster', 'snowball', 'collectors-album', 'glass-sword'],
      seed: 19,
    });
    const trickMods = gearModifiers(trickRun);
    for (const glassBroken of [false, true]) {
      const gRun: RunState = {
        ...trickRun,
        gear: {
          ...trickRun.gear,
          snowball: 4,
          album: ['shape', 'color'],
          glassBroken,
          glassReforgeStreak: glassBroken ? 2 : 0,
        },
      };
      const gv = render(<GearChips run={gRun} mods={trickMods} onInspectWeapon={jest.fn()} />);
      const gCopy = collectAllText(gv.toJSON()).join(' ');
      expect(gCopy.length).toBeGreaterThan(0);
      assertCleanUiText(gCopy, `GearChips:glassBroken=${glassBroken}`);
      gv.unmount();
    }

    // wantedLabel across all attributes & colorblind modes
    for (const cb of [false, true]) {
      for (const [attr, val] of [
        ['shape', 'diamond'],
        ['color', 'red'],
        ['number', 3],
        ['shading', 'striped'],
        ['background', 'tinted'],
      ] as const) {
        const lbl = wantedLabel(attr, val, cb);
        expect(lbl.trim().length).toBeGreaterThan(0);
        assertCleanUiText(lbl, `wantedLabel:${attr}:${val}:cb=${cb}`);
      }
    }

    assertAllRenderedIconsValid('PassiveChips+GearChips:exhaustive');
  });

  it('PBT: describePassive stays clean across randomized fighters and legal skill-node subsets', () => {
    fc.assert(
      fc.property(
        arbFighterName.chain(fighter =>
          fc.record({
            fighter: fc.constant(fighter),
            scalingPassive: arbScalingPassiveForFighter(fighter, { nullable: true }),
            skillNodes: arbSkillNodesForFighter(fighter, { min: 0, max: 12 }),
            seed: arbSeed,
          })
        ),
        cfg => {
          const run = startPbtFight({
            fighter: cfg.fighter,
            scalingPassive: cfg.scalingPassive,
            skillNodes: cfg.skillNodes,
            seed: cfg.seed,
          });
          for (const pid of run.passives) {
            const def = getPassive(pid);
            const liveTuning = Object.fromEntries(
              Object.keys(def.tuning).map(k => [k, passiveTuningOf(run, k)])
            );
            const desc = describePassive(pid, liveTuning);
            expect(desc.trim().length).toBeGreaterThan(0);
            assertCleanUiText(desc, `describePassive:PBT:${cfg.fighter}:${pid}`);
          }
        }
      ),
      pbtParams({ numRuns: 30 })
    );
  });

  it('PBT: HUD gearModifiers(run) & patientWindowMsOf(run) match engine liveSources / patientWindowMs (pins Bug #6: scalingPassive & blankEvolutionRules omission)', () => {
    fc.assert(
      fc.property(
        arbFighterName.chain(fighter =>
          arbWeaponLoadout(1, 5).chain(weapons =>
            arbEvoMapForWeapons(
              weapons.map(w => w.id),
              { optional: false }
            ).chain(equippedEvolutions =>
              fc.record({
                fighter: fc.constant(fighter),
                scalingPassive: arbScalingPassiveForFighter(fighter),
                skillNodes: arbSkillNodesForFighter(fighter, { min: 0, max: 6, includeGlassCannon: false }),
                weapons: fc.constant(weapons),
                equippedEvolutions: fc.constant(equippedEvolutions),
                blankEvolutionRules: fc.boolean(),
                activateEvos: fc.boolean(),
                seed: arbSeed,
              })
            )
          )
        ),
        cfg => {
          const baseRun = startPbtFight({
            fighter: cfg.fighter,
            scalingPassive: cfg.scalingPassive,
            skillNodes: cfg.skillNodes,
            weapons: cfg.weapons,
            equippedEvolutions: cfg.equippedEvolutions,
            seed: cfg.seed,
          });
          const run: RunState = {
            ...baseRun,
            blankEvolutionRules: cfg.blankEvolutionRules,
            weaponEvolutions: cfg.activateEvos
              ? baseRun.weaponEvolutions.map(e => ({ ...e, phase: 'active' as const }))
              : baseRun.weaponEvolutions,
          };

          const engineMods = modifiersOf({
            skillNodes: run.skillNodes,
            weapons: run.weapons,
            weaponEvolutions: run.weaponEvolutions,
            scalingPassive: run.scalingPassive,
            growth: growthModifiers(run.growth ?? {}),
            boardLength: run.board.length,
            blankEvolutionRules: run.blankEvolutionRules,
          });
          const hudMods = gearModifiers(run);

          // 1. Passive tuning parity (directly catches Emperor Penguin `penguin_permafrost_canvas` +1500ms Patience & March Hare `hare_symphonic_crescendo`!)
          expect(hudMods.passiveTuning ?? {}).toEqual(engineMods.passiveTuning ?? {});

          // 2. Patience window parity between HUD `patientWindowMsOf(run)` and engine `patientWindowMs(run)`
          expect(patientWindowMsOf(run)).toBe(
            patientWindowMsForMods(engineMods.passiveTuning, run.attributes.length)
          );

          // 3. Trick weapon & standing modifier parity when blankEvolutionRules is active
          expect(hudMods.bountyDamage ?? 0).toBe(engineMods.bountyDamage ?? 0);
          expect(hudMods.snowballStep ?? 0).toBe(engineMods.snowballStep ?? 0);
          expect(hudMods.albumDamage ?? 0).toBe(engineMods.albumDamage ?? 0);
          expect(hudMods.glassDamage ?? 0).toBe(engineMods.glassDamage ?? 0);
          expect(hudMods.glassWindowMs ?? 0).toBe(engineMods.glassWindowMs ?? 0);
        }
      ),
      pbtParams({ numRuns: 45 })
    );
  });

  it('PBT: Emperor Penguin Patience chip readiness matches engine patientWindowMs with penguin_permafrost_canvas (pins Bug #6)', () => {
    fc.assert(
      fc.property(
        arbSkillNodesForFighter('Emperor Penguin', { min: 0, max: 6, includeGlassCannon: false }),
        fc.constantFrom<number>(3, 4, 5),
        (skillNodes, traitCount) => {
          const allTraits = ['shape', 'color', 'number', 'shading', 'background'] as const;
          const run = startPbtFight({
            fighter: 'Emperor Penguin',
            scalingPassive: 'penguin_permafrost_canvas',
            skillNodes,
            attributes: [...allTraits.slice(0, traitCount)],
            seed: 31,
          });
          const engineMods = modifiersOf({
            skillNodes: run.skillNodes,
            weapons: run.weapons,
            weaponEvolutions: run.weaponEvolutions,
            scalingPassive: run.scalingPassive,
            growth: growthModifiers(run.growth ?? {}),
            boardLength: run.board.length,
            blankEvolutionRules: run.blankEvolutionRules,
          });
          const enginePatienceMs = patientWindowMsForMods(engineMods.passiveTuning, run.attributes.length);
          const hudPatienceMs = patientWindowMsOf(run);

          expect(hudPatienceMs).toBe(enginePatienceMs);

          // At (enginePatienceMs - 500)ms since last match, HUD Patience chip MUST NOT claim "ready" yet!
          const almostReadyRun: RunState = {
            ...run,
            elapsedMs: enginePatienceMs - 500,
            realElapsedMs: enginePatienceMs - 500,
            lastMatchAtMs: 0,
            lastMatchRealMs: 0,
          };
          const chip = render(<PassiveChip id="patience" run={almostReadyRun} onPress={jest.fn()} />);
          const chipText = collectAllText(chip.toJSON()).join(' ');
          expect(chipText).not.toBe('ready');
          chip.unmount();
        }
      ),
      pbtParams({ numRuns: 20 })
    );
  });

  it('PBT: HUD comboWindowMs(run) honors the engine Math.max(2500, ...) floor (pins Bug #7)', () => {
    fc.assert(
      fc.property(
        fc.constantFrom<CharacterName>('Sly Fox', 'Orange Tabby', 'Emperor Penguin'),
        fc.integer({ min: -6000, max: 3000 }),
        fc.constantFrom<number>(3, 4, 5),
        (fighter, windowDeltaMs, traitCount) => {
          const allTraits = ['shape', 'color', 'number', 'shading', 'background'] as const;
          const baseRun = startPbtFight({
            fighter,
            scalingPassive: fighter === 'Sly Fox' ? 'fox_afterburner' : null,
            attributes: [...allTraits.slice(0, traitCount)],
            seed: 23,
          });

          // Attach a rule-bearing AdventureWeapon carrying a randomized `combo.windowMs` passiveTuning delta
          const synthWeapon: AdventureWeapon = {
            ...armoryBaseWeapon('blast-powder')!,
            id: 'pbt-combo-window-probe',
            modifiers: { passiveTuning: { 'combo.windowMs': windowDeltaMs } },
          };
          const run: RunState = {
            ...baseRun,
            weapons: [...baseRun.weapons, synthWeapon],
          };

          const hudWindow = hudComboWindowMs(run);
          const engineWindow = Math.max(
            2500,
            comboWindowFor(passiveTuningOf(run, 'combo.windowMs'), run.attributes.length)
          );

          expect(hudWindow).toBeGreaterThanOrEqual(2500);
          if (run.passives.includes('combo')) {
            expect(hudWindow).toBe(engineWindow);
          }
        }
      ),
      pbtParams({ numRuns: 30 })
    );
  });

  it('PBT: <HudInspector> renders all 7 target kinds (including all 6 buff variants) cleanly on randomized live fights', () => {
    const buffVariants = ['purity', 'double', 'charged', 'simplified', 'graces', 'shields'] as const;

    fc.assert(
      fc.property(
        arbFighterName.chain(fighter =>
          arbWeaponLoadout(2, 5).chain(weapons =>
            arbEvoMapForWeapons(
              weapons.map(w => w.id),
              { optional: false }
            ).chain(equippedEvolutions =>
              fc.record({
                fighter: fc.constant(fighter),
                scalingPassive: arbScalingPassiveForFighter(fighter),
                skillNodes: arbSkillNodesForFighter(fighter, { min: 0, max: 5, includeGlassCannon: false }),
                weapons: fc.constant(weapons),
                equippedEvolutions: fc.constant(equippedEvolutions),
                levelId: arbLevelId,
                seed: arbSeed,
                buffWhich: fc.constantFrom(...buffVariants),
              })
            )
          )
        ),
        cfg => {
          let run = startPbtFight({
            fighter: cfg.fighter,
            scalingPassive: cfg.scalingPassive,
            skillNodes: cfg.skillNodes,
            weapons: cfg.weapons,
            equippedEvolutions: cfg.equippedEvolutions,
            levelId: cfg.levelId,
            seed: cfg.seed,
            foeHp: 1500,
          });
          // Play 2 matches so lastSetIgnition & log are populated
          run = playValidMatch(run, 0);
          run = playValidMatch(run, 1);

          // Activate the first evolution as permanent active with a fake non-zero activeRemainingMs
          // to verify HudInspector never leaks stale countdown badges on permanent evolutions!
          if (run.weaponEvolutions.length > 0) {
            const first = run.weaponEvolutions[0];
            run = {
              ...run,
              weaponEvolutions: [
                {
                  ...first,
                  phase: 'active',
                  permanent: true,
                  ascensionTier: 2,
                  activeRemainingMs: 19_000,
                  triggersCount: 2,
                  overchargeProgress: 1,
                  overchargeTarget: 3,
                },
                ...run.weaponEvolutions.slice(1),
              ],
            };
          }

          const save = createPbtSave({
            fighter: cfg.fighter,
            weapons: cfg.weapons,
            equippedEvolutions: cfg.equippedEvolutions,
            skillNodes: cfg.skillNodes,
          });
          const challenge = evaluateChallenge(run, run.level.challenge);

          const targets: HudInspectTarget[] = [
            { kind: 'foe' },
            { kind: 'passive', id: run.passives[0] as PassiveId },
            { kind: 'scalingPassive' },
            { kind: 'challenge' },
            { kind: 'evolutions' },
            { kind: 'score' },
            { kind: 'buff', which: cfg.buffWhich },
          ];

          for (const target of targets) {
            const view = render(
              wrap(
                <HudInspector
                  target={target}
                  run={run}
                  shownHp={run.foeHp}
                  challenge={challenge}
                  save={save}
                  showGuardTip={target.kind === 'score'}
                  onClose={jest.fn()}
                />
              )
            );
            const copy = collectAllText(view.toJSON()).join(' ');
            expect(copy.length).toBeGreaterThan(5);
            assertCleanUiText(copy, `HudInspector:${target.kind}:${cfg.fighter}:${cfg.levelId}`);

            if (target.kind === 'evolutions' && run.weaponEvolutions.length > 0) {
              expect(copy).toContain('ACTIVE · Tier 2');
              expect(copy).not.toContain('ACTIVE · 19s');
            }

            view.unmount();
          }
        }
      ),
      pbtParams({ numRuns: 10 })
    );

    assertAllRenderedIconsValid('HudInspector:PBT');
  });
});
