/**
 * Property-Based Testing (PBT) Suite — Bucket 2: UI & Explanations Honesty
 *
 * Exhaustively verifies every playable weapon (60), weapon evolution (180),
 * fighter (15), core passive (21), Workshop upgrade, synergy node, and live UI explanation surface:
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
 *     and all 6 `HudInspectTarget` kinds across all fighters)
 *  5. Enemy Overhead `<FxStage>`, Live `<MultiplierIgnition>`, and Trait HUDs
 *     (`<DimensionHud>`, `<DimensionLadderCard>`, `<SurgeBar>`) Render PBT
 */
import * as fs from 'fs';
import * as path from 'path';
import React from 'react';
import * as fc from 'fast-check';
import { fireEvent, render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import type { AttributeName, CharacterName } from '@/types';
import { formatBigNumber } from '@/utils/bigNumber';
import type {
  AdventureWeapon,
  FightLogCard,
  FightLogEntry,
  PassiveId,
  RunState,
  SetIgnition,
  WeaponEvolutionPhase,
  WeaponEvolutionRuntime,
} from '@/adventure/types';
import {
  ALL_ARMORY_WEAPONS,
  ALL_ARMORY_WEAPON_IDS,
  ALL_EVOLUTION_IDS,
  ALL_FIGHTER_NAMES,
  ALL_LEVELS,
  ALL_PASSIVE_IDS,
  FIGHTERS,
  LEVELS,
  PASSIVES,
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
  createPbtSave,
  createRng,
  evolutionsForWeapon,
  getArmoryWeapon,
  getFighter,
  getPassive,
  pbtParams,
  playFightSequence,
  playValidMatch,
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
import {
  dimensionMultiplier,
  effectiveDimensions,
  traitCountLabel,
} from '@/adventure/engine/dimensions';
import { passiveTuningOf } from '@/adventure/engine/fight';
import { patientWindowMsForMods } from '@/adventure/engine/passives';
import { modifiersOf } from '@/adventure/engine/sources';
import MultiplierIgnition, {
  buildBalatroBreakdown,
  computePrimedEquation,
  ignitionFromLogEntry,
} from '@/adventure/fx/MultiplierIgnition';
import { FxStage, leadParts } from '@/adventure/fx/FxStage';
import { scriptFor } from '@/adventure/fx/script';
import type { Anchors } from '@/adventure/fx/anchors';
import type { FightFx } from '@/adventure/fx/useFightFx';
import type { AnchorName, Rect } from '@/adventure/fx/types';
import { DimensionHud } from '@/adventure/components/DimensionHud';
import { DimensionLadderCard } from '@/adventure/components/DimensionLadderCard';
import { SurgeBar } from '@/adventure/components/BoardOverlays';
import { generateSpireEncounter } from '@/spire/data/encounters';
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
const BANNED_JARGON_RE =
  /\bScaling Stance\b|\bWeapon Power\b|\bPower scaling\b|\bdimensions?\b|\bdimensional\b|\/dim\b|(?<!-)\b[1-5]D\b/i;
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
  it('validates every icon across all 60 weapons, 180 evolutions, fighters, core passives, upgrades, synergy attrs, and weapon guides', () => {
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

  it('exhaustive sweep: all 180 evo:*, core passive:*, all upgrade:*, synergy:*, set:*, fx:*, and standard bonus:* resolve cleanly without fallback', () => {
    const standardSources: string[] = [
      ...ALL_EVOLUTION_IDS.map(id => `evo:${id}`),
      ...ALL_PASSIVE_IDS.map(id => `passive:${id}`),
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

  it('PBT: every sourceRef dynamically emitted during randomized multi-step fights resolves accurately (catches live bonus:marks / bonus:all_unique / summit fallthroughs)', () => {
    fc.assert(
      fc.property(
        fc.record({
          fighter: arbFighterName,
          weapons: arbWeaponLoadout(2, 5),
          levelId: arbLevelId,
          seed: arbSeed,
          steps: arbPbtStepSequence(4, 10),
        }),
        cfg => {
          const run0 = startPbtFight({
            fighter: cfg.fighter,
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

  it('exhaustive sweep: all fighters, core passives, and GearChips render cleanly with valid icons', () => {
    // 1. All fighters × their core passives × both collapseIdle modes
    for (const fighterName of ALL_FIGHTER_NAMES) {
      const fighter = getFighter(fighterName);
      const run = startPbtFight({
        fighter: fighterName,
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
        assertCleanUiText(desc, `describePassive:${fighterName}:${pid}`);
      }

      // Render PassiveChips for this fighter
      const baseRun = startPbtFight({
        fighter: fighterName,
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

  it('PBT: describePassive stays clean across randomized fighters', () => {
    fc.assert(
      fc.property(
        fc.record({
          fighter: arbFighterName,
          seed: arbSeed,
        }),
        cfg => {
          const run = startPbtFight({
            fighter: cfg.fighter,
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

  it('PBT: HUD gearModifiers(run) & patientWindowMsOf(run) match engine liveSources / patientWindowMs (pins Bug #6: blankEvolutionRules parity)', () => {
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
            weapons: run.weapons,
            weaponEvolutions: run.weaponEvolutions,
            growth: growthModifiers(run.growth ?? {}),
            boardLength: run.board.length,
            blankEvolutionRules: run.blankEvolutionRules,
          });
          const hudMods = gearModifiers(run);

          // 1. Passive tuning parity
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

  it('PBT: Emperor Penguin Patience chip readiness matches engine patientWindowMs (pins Bug #6)', () => {
    fc.assert(
      fc.property(
        fc.constantFrom<number>(3, 4, 5),
        arbSeed,
        (traitCount, seed) => {
          const allTraits = ['shape', 'color', 'number', 'shading', 'background'] as const;
          const run = startPbtFight({
            fighter: 'Emperor Penguin',
            attributes: [...allTraits.slice(0, traitCount)],
            seed,
          });
          const engineMods = modifiersOf({
            weapons: run.weapons,
            weaponEvolutions: run.weaponEvolutions,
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

  it('PBT: <HudInspector> renders all 6 target kinds (including all 6 buff variants) cleanly on randomized live fights', () => {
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
          });
          const challenge = evaluateChallenge(run, run.level.challenge);

          const targets: HudInspectTarget[] = [
            { kind: 'foe' },
            { kind: 'passive', id: run.passives[0] as PassiveId },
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

// ─── 5. Enemy Overhead <FxStage>, Live <MultiplierIgnition> & Trait HUDs PBT ─

const makeStageAnchors = (): Anchors => ({
  ref: () => () => {},
  rootRef: () => {},
  rect: (name: AnchorName): Rect | null => {
    if (name === 'foe') return { x: 255, y: 74, w: 88, h: 88 };
    if (name === 'fighter') return { x: 28, y: 76, w: 82, h: 82 };
    if (name === 'board') return { x: 16, y: 240, w: 358, h: 400 };
    if (name === 'hearts') return { x: 28, y: 168, w: 92, h: 24 };
    if (name === 'coins') return { x: 280, y: 170, w: 68, h: 22 };
    if (name === 'clock') return { x: 170, y: 16, w: 54, h: 22 };
    if (name === 'hint') return { x: 318, y: 170, w: 50, h: 24 };
    if (name === 'graces') return { x: 128, y: 170, w: 42, h: 22 };
    if (name === 'combo') return { x: 164, y: 92, w: 56, h: 24 };
    if (name.startsWith('slot:')) {
      const idx = Number(name.slice(5)) || 0;
      return { x: 24 + (idx % 3) * 116, y: 248 + Math.floor(idx / 3) * 96, w: 108, h: 86 };
    }
    return { x: 64, y: 196, w: 44, h: 44 };
  },
  measure: () => {},
  bump: () => {},
  onBump: () => () => {},
});

const fmtScoreVal = (n: number): string => {
  if (!Number.isFinite(n)) return '0';
  if (Math.abs(n) >= 1000) return formatBigNumber(n, { compactFrom: 1000 });
  const r = Math.round(n * 10) / 10;
  return Number.isInteger(r) ? r.toLocaleString() : r.toFixed(1);
};

describe('Bucket 2 PBT — 5. Enemy Overhead <FxStage>, <MultiplierIgnition> & Trait HUDs Render PBT', () => {
  it('PBT: <FxStage> renders exact positive lead damage stamps and clean enemy/follow-up labels across randomized live fights', () => {
    const anchors = makeStageAnchors();

    fc.assert(
      fc.property(
        arbFighterName.chain(fighter =>
          arbWeaponLoadout(1, 4).chain(weapons =>
            arbEvoMapForWeapons(
              weapons.map(w => w.id),
              { optional: true }
            ).chain(equippedEvolutions =>
              fc.record({
                fighter: fc.constant(fighter),
                weapons: fc.constant(weapons),
                equippedEvolutions: fc.constant(equippedEvolutions),
                levelId: arbLevelId,
                seed: arbSeed,
              })
            )
          )
        ),
        cfg => {
          let run = startPbtFight({
            fighter: cfg.fighter,
            weapons: cfg.weapons,
            equippedEvolutions: cfg.equippedEvolutions,
            levelId: cfg.levelId,
            seed: cfg.seed,
            foeHp: 4000,
          });
          let lastEventId = run.events.reduce((m, e) => Math.max(m, e.id), 0);

          for (let turn = 0; turn < 3 && run.status === 'playing'; turn++) {
            const next = playValidMatch(run, turn);
            const fresh = next.events.filter(e => e.id > lastEventId);
            if (fresh.length === 0) {
              run = next;
              continue;
            }
            lastEventId = fresh[fresh.length - 1].id;

            const stagedHasLead = fresh.some(
              e => !e.text && (e.type === 'hit' || e.type === 'rainbow' || e.type === 'surge_hit')
            );
            const script = scriptFor(fresh, {
              weapons: next.weapons,
              gridMs: 62.5,
              reduced: false,
              skipCutIn: true,
              turnDamage: stagedHasLead ? next.lastSetIgnition?.turnDamage : undefined,
            });
            const beats = script.segments
              .flatMap(s => (s.kind === 'beats' ? s.beats : []))
              .map(b => ({ ...b, landed: true }));
            if (beats.length === 0) {
              run = next;
              continue;
            }

            const mockFx: FightFx = {
              play: () => {},
              busy: true,
              pendingDamage: 0,
              beats,
              ghosts: [],
              cutIn: null,
              dismissCutIn: () => {},
              banner: null,
            };

            const view = render(
              wrap(
                <FxStage
                  fx={mockFx}
                  anchors={anchors}
                  size={{ w: 390, h: 700 }}
                  effects
                  dopamineMax={false}
                />
              )
            );
            const textNodes = collectAllText(view.toJSON());
            const fullCopy = textNodes.join(' ');
            if (fullCopy.length > 0) {
              assertCleanUiText(fullCopy, `FxStage:${cfg.fighter}:${cfg.levelId}:t${turn}`);
            }

            // Lead damage stamp over the enemy renders exact formatted damage & DMG unit with zero leading minus sign
            const leadBeat = beats.find(b => b.lead && b.label);
            if (leadBeat && leadBeat.label) {
              const parts = leadParts(leadBeat.label);
              const leadDmg = leadBeat.displayDamage ?? leadBeat.damage;
              const expectedNum = formatBigNumber(leadDmg, { compactFrom: 1000, decimals: 1 });
              expect(parts.number).toBe(expectedNum);
              expect(fullCopy).toContain(expectedNum);
              expect(textNodes.some(t => /^[-−]\d+/.test(t) && !t.includes('♥') && !t.includes('¢'))).toBe(false);
            }

            view.unmount();
            run = next;
          }
        }
      ),
      pbtParams({ numRuns: 14 })
    );
  });

  it('PBT: live <MultiplierIgnition> score bar matches primed & settled engine math with clean copy across randomized fights', () => {
    fc.assert(
      fc.property(
        arbFighterName.chain(fighter =>
          arbWeaponLoadout(1, 4).chain(weapons =>
            fc.record({
              fighter: fc.constant(fighter),
              weapons: fc.constant(weapons),
              levelId: arbLevelId,
              seed: arbSeed,
              compact: fc.boolean(),
            })
          )
        ),
        cfg => {
          let run = startPbtFight({
            fighter: cfg.fighter,
            weapons: cfg.weapons,
            levelId: cfg.levelId,
            seed: cfg.seed,
            foeHp: 3000,
          });

          // 1. Primed (`NEXT HIT`) mode before first match
          const primed = computePrimedEquation(run);
          const primedView = render(
            wrap(
              <MultiplierIgnition
                ignition={null}
                run={run}
                enabled={false}
                compact={cfg.compact}
                onPress={jest.fn()}
              />
            )
          );
          const primedCopy = collectAllText(primedView.toJSON()).join(' ');
          assertCleanUiText(primedCopy, `MultiplierIgnition:primed:${cfg.fighter}:${cfg.levelId}`);
          const primedBar = primedView.getByTestId('multiplier-ignition');
          assertCleanUiText(
            String(primedBar.props.accessibilityLabel ?? ''),
            `MultiplierIgnition:primedA11y:${cfg.levelId}`
          );
          expect(collectRawText(primedView.getByTestId('multiplier-ignition-total').props.children)).toBe(
            fmtScoreVal(primed.total)
          );
          expect(collectAllText(primedView.getByTestId('score-base-pill')).join(' ')).toContain(
            fmtScoreVal(primed.base)
          );
          expect(collectAllText(primedView.getByTestId('score-mult-pill')).join(' ')).toContain(
            `${fmtScoreVal(primed.mult)}×`
          );
          primedView.unmount();

          // 2. Settled (`LAST HIT`) mode after live match
          run = playValidMatch(run, 0);
          const ign =
            run.lastSetIgnition ??
            (run.log.length > 0 ? ignitionFromLogEntry(run.log[run.log.length - 1], run.weapons.map(w => w.id)) : null);
          if (!ign) return;
          const bd = buildBalatroBreakdown(ign);

          const settledView = render(
            wrap(
              <MultiplierIgnition
                ignition={ign}
                run={run}
                enabled={false}
                compact={cfg.compact}
                onPress={jest.fn()}
              />
            )
          );
          const settledCopy = collectAllText(settledView.toJSON()).join(' ');
          assertCleanUiText(settledCopy, `MultiplierIgnition:settled:${cfg.fighter}:${cfg.levelId}`);
          const settledBar = settledView.getByTestId('multiplier-ignition');
          assertCleanUiText(
            String(settledBar.props.accessibilityLabel ?? ''),
            `MultiplierIgnition:settledA11y:${cfg.levelId}`
          );
          expect(collectRawText(settledView.getByTestId('multiplier-ignition-total').props.children)).toBe(
            fmtScoreVal(bd.finalTotal)
          );
          expect(collectAllText(settledView.getByTestId('score-base-pill')).join(' ')).toContain(
            fmtScoreVal(bd.finalBase)
          );
          expect(collectAllText(settledView.getByTestId('score-mult-pill')).join(' ')).toContain(
            `${fmtScoreVal(bd.finalMult)}×`
          );
          settledView.unmount();
        }
      ),
      pbtParams({ numRuns: 14 })
    );
  });

  it('exhaustive + PBT: <DimensionHud>, <DimensionLadderCard>, and <SurgeBar> render exact trait math with zero banned dimension/1D-5D copy and valid icons', () => {
    // 1. Exhaustive sweep of <DimensionLadderCard> across EVERY campaign level (including 5-5 / 5-5B / 5-5C Overlords)
    for (const lvl of LEVELS) {
      const waveProfiles = lvl.foes
        .filter(f => Boolean(f.dimensions))
        .map(f => ({ foeName: f.name ?? f.enemy ?? lvl.name, profile: f.dimensions! }));
      const profile = lvl.rules.dimensions ?? waveProfiles[0]?.profile ?? null;
      if (!profile && waveProfiles.length === 0) continue;

      const view = render(
        wrap(
          <DimensionLadderCard
            profile={profile}
            waveProfiles={waveProfiles.length > 1 ? waveProfiles : undefined}
            hasShadingSurge={Boolean(lvl.rules.shadingSurge)}
          />
        )
      );
      const copy = collectAllText(view.toJSON()).join(' ');
      expect(copy.length).toBeGreaterThan(5);
      assertCleanUiText(copy, `DimensionLadderCard:campaign:${lvl.id}`);
      view.unmount();
    }

    // 2. Randomized Starfall Summit encounter previews across Acts 1–3, kinds & colorblind mode
    fc.assert(
      fc.property(
        fc.record({
          act: fc.constantFrom<1 | 2 | 3>(1, 2, 3),
          row: fc.integer({ min: 0, max: 6 }),
          kind: fc.constantFrom<'skirmish' | 'elite' | 'boss'>('skirmish', 'elite', 'boss'),
          seed: arbSeed,
          colorblind: fc.boolean(),
        }),
        spec => {
          const enc = generateSpireEncounter({
            act: spec.act,
            row: spec.row,
            kind: spec.kind,
            ascension: 0,
            rng: createRng(spec.seed),
            id: `pbt-a${spec.act}-r${spec.row}-${spec.kind}`,
          });
          const view = render(
            wrap(
              <DimensionLadderCard
                profile={enc.dimensions ?? null}
                hasShadingSurge={Boolean(enc.dimensions?.surge)}
                colorblind={spec.colorblind}
              />
            )
          );
          const copy = collectAllText(view.toJSON()).join(' ');
          if (copy.length > 0) {
            assertCleanUiText(copy, `DimensionLadderCard:spire:a${spec.act}:r${spec.row}:${spec.kind}`);
          }
          view.unmount();
        }
      ),
      pbtParams({ numRuns: 18 })
    );

    // 3. Randomized live <DimensionHud> + <SurgeBar> states (1–5 traits, Clarity Lens, Voltaic Storm, active Surge)
    const ALL_TRAIT_POOL: readonly AttributeName[] = ['shape', 'color', 'number', 'shading', 'background'];
    fc.assert(
      fc.property(
        fc.record({
          levelId: fc.constantFrom(...ALL_LEVELS.map(l => l.id)),
          seed: arbSeed,
          compact: fc.boolean(),
          clarityCount: fc.constantFrom(0, 1, 2),
          stormExtra: fc.boolean(),
          surgeActive: fc.boolean(),
          surgeTrait: fc.constantFrom<AttributeName>('shading', 'number', 'color', 'shape'),
        }),
        cfg => {
          let run = startPbtFight({
            levelId: cfg.levelId,
            seed: cfg.seed,
            weapons: ['clarity-lens'],
          });
          const extraAttrs: AttributeName[] = cfg.stormExtra
            ? ALL_TRAIT_POOL.filter(a => !run.attributes.includes(a)).slice(0, 1)
            : [];
          const attrs = [...run.attributes, ...extraAttrs];
          const simplifiedAttrs =
            cfg.clarityCount > 0 && attrs.length > 1
              ? attrs.slice(0, Math.min(cfg.clarityCount, attrs.length - 1))
              : [];

          run = {
            ...run,
            attributes: attrs,
            ...(simplifiedAttrs.length > 0
              ? {
                  simplified: {
                    attribute: simplifiedAttrs[0],
                    value: simplifiedAttrs[0] === 'number' ? 1 : 'red',
                    remainingMs: 8000,
                    ...(simplifiedAttrs[1]
                      ? { also: { attribute: simplifiedAttrs[1], value: simplifiedAttrs[1] === 'number' ? 1 : 'oval' } }
                      : {}),
                  },
                }
              : { simplified: null }),
            passive: {
              ...run.passive,
              ...(extraAttrs.length > 0 ? { stormTier: 1, stormAddedAttrs: extraAttrs } : {}),
            },
            surge: {
              active: cfg.surgeActive,
              msLeft: cfg.surgeActive ? 9000 : 14000,
              calmMs: 24000,
              surgeMs: 12000,
              count: cfg.surgeActive ? 1 : 0,
              sets: 0,
              surgeTrait: cfg.surgeTrait,
            },
          };

          const hudView = render(wrap(<DimensionHud run={run} compact={cfg.compact} effects={false} />));
          const hudCopy = collectAllText(hudView.toJSON()).join(' ');
          assertCleanUiText(hudCopy, `DimensionHud:${cfg.levelId}`);
          const effDim = effectiveDimensions(run);
          const mult = dimensionMultiplier(run);
          expect(hudCopy).toContain(traitCountLabel(effDim));
          expect(hudCopy).toContain(`×${mult.toLocaleString()}`);
          hudView.unmount();

          const surgeView = render(
            wrap(
              <SurgeBar
                surge={run.surge!}
                active={false}
                nextTrait={cfg.surgeTrait}
                compact={cfg.compact}
                effects={false}
              />
            )
          );
          const surgeCopy = collectAllText(surgeView.toJSON()).join(' ');
          assertCleanUiText(surgeCopy, `SurgeBar:${cfg.levelId}`);
          const barNode = surgeView.getByTestId('run-surge-bar');
          assertCleanUiText(String(barNode.props.accessibilityLabel ?? ''), `SurgeBar:a11y:${cfg.levelId}`);
          surgeView.unmount();
        }
      ),
      pbtParams({ numRuns: 20 })
    );

    assertAllRenderedIconsValid('EnemyFxAndTraitHuds:PBT');
  });
});
