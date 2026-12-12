/**
 * Render & integration tests for Dynamic Enemy Dimensions UI:
 *  - `DimensionHud` (1D..5D, Clarity Lens −1D/−2D, Voltaic Storm +1D, Trait Surge, Experimental Gate progress)
 *  - `DimensionLadderCard` (locked visual look, colorblind, escalation steps, experimental fast-track gate, Trait Surge, multi-wave)
 *  - Adapted `ParryIntentBar` (1D Blue-Bolt board adapts All-Orange counter to ANY MATCH; restores once Color unlocks)
 *  - Generalized `SurgeBar` (`+1D · ×4` across Shading/Number/Shape/Color)
 *  - `DamageSourceExplainer` (`bonus:dimension` & generalized `bonus:surge`)
 *  - `AdventureRun` live `DimensionHud` & Co-Op `localMovesExhausted` banner
 *  - `LevelPreview` & `SpireEncounterPreview` `DimensionLadderCard` integration
 */
import React from 'react';
import { StyleSheet, Text } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import AdventureRun from '@/adventure/components/AdventureRun';
import { SurgeBar } from '@/adventure/components/BoardOverlays';
import DamageSourceExplainer, { resolveDamageSourceCopy } from '@/adventure/components/DamageSourceExplainer';
import { DimensionHud } from '@/adventure/components/DimensionHud';
import {
  buildEvolutionStages,
  buildStageSampleCards,
  DimensionLadderCard,
  formatLockedLookSummary,
} from '@/adventure/components/DimensionLadderCard';
import LevelPreview from '@/adventure/components/LevelPreview';
import ParryIntentBar from '@/adventure/components/ParryIntentBar';
import { ALL_ARMORY_WEAPON_IDS, getArmoryWeapon } from '@/adventure/data/armory';
import { getLevel, LEVELS } from '@/adventure/data/levels';
import { MECHANICS } from '@/adventure/data/mechanics';
import { WEAPON_GUIDE } from '@/adventure/data/weaponGuide';
import { EVENT_FX } from '@/adventure/fx/catalog';
import { describeLines } from '@/adventure/components/fightReplayText';
import { activeLocksOf, adaptParryRequirement } from '@/adventure/engine/dimensions';
import { createRun } from '@/adventure/engine/run';
import { createMaxedSave, createSaveBefore } from '@/adventure/progress';
import type { CoopCombatSession, DimensionProfile, LevelDef, ParryState, RunState } from '@/adventure/types';
import SpireEncounterPreview from '@/spire/components/SpireEncounterPreview';
import { createSpireRun } from '@/spire/engine/runState';
import type { SpireEncounter } from '@/spire/types';
import { MIN_READABLE_FONT_PX } from '@/utils/textSizeStorage';

jest.mock('@/audio', () => {
  const band = new Proxy({}, { get: (_t, key) => (key === 'inFight' ? false : () => undefined) });
  return { sfx: () => undefined, music: band, band, setMusicEnabled: () => undefined, setSfxOverride: () => undefined };
});

jest.mock('@/components/Icon', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  const MockIcon = ({ name }: { name: string }) =>
    ReactActual.createElement(View, { testID: `icon-${name}`, accessibilityLabel: `icon-${name}` });
  return { __esModule: true, default: MockIcon, Icon: MockIcon };
});

jest.mock('@/components/fighters', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  return {
    FighterAvatar: ({ testID, character, size }: { testID?: string; character: string; size?: number }) =>
      ReactActual.createElement(View, {
        testID,
        style: size ? { width: size, height: size } : undefined,
        accessibilityLabel: `fighter-avatar-${character}`,
      }),
  };
});

jest.mock('@/components/enemies', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  return {
    EnemyAvatar: ({ testID, enemy, size }: { testID?: string; enemy?: { name?: string }; size?: number }) =>
      ReactActual.createElement(View, {
        testID,
        style: size ? { width: size, height: size } : undefined,
        accessibilityLabel: `enemy-avatar-${enemy?.name ?? 'foe'}`,
      }),
  };
});

jest.mock('@/components/weapons', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  return {
    WeaponAvatar: ({ testID, weapon, size }: { testID?: string; weapon?: { name?: string }; size?: number }) =>
      ReactActual.createElement(View, {
        testID,
        style: size ? { width: size, height: size } : undefined,
        accessibilityLabel: `weapon-avatar-${weapon?.name ?? 'weapon'}`,
      }),
  };
});

jest.mock('@/adventure/components/WeaponDemoClip', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  const MockDemoClip = () => ReactActual.createElement(View, { testID: 'weapon-demo-clip-mock' });
  return { __esModule: true, default: MockDemoClip };
});

jest.mock('react-native-svg', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  const makeSvgMock = (name: string) => {
    const Comp = (props: Record<string, unknown>) =>
      ReactActual.createElement(View, props, props?.children as React.ReactNode);
    Comp.displayName = name;
    return Comp;
  };
  const SvgRoot = makeSvgMock('Svg');
  return new Proxy(
    { __esModule: true, default: SvgRoot, Svg: SvgRoot } as Record<string, unknown>,
    {
      get(target, prop: string) {
        if (!(prop in target)) target[prop] = makeSvgMock(String(prop));
        return target[prop];
      },
    }
  );
});

const INSETS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, bottom: 0, left: 0, right: 0 },
};

const wrap = (ui: React.ReactElement) => (
  <SafeAreaProvider initialMetrics={INSETS}>{ui}</SafeAreaProvider>
);

const collectAllText = (node: unknown): string => {
  if (node == null) return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(collectAllText).join(' ');
  if (typeof node === 'object' && 'children' in (node as Record<string, unknown>)) {
    return collectAllText((node as { children?: unknown }).children);
  }
  return '';
};

const assertMinFontFloor = (root: ReturnType<typeof render>, minPx = MIN_READABLE_FONT_PX) => {
  const texts = root.UNSAFE_queryAllByType(Text);
  expect(texts.length).toBeGreaterThan(0);
  const violations: string[] = [];
  for (const node of texts) {
    const flat = StyleSheet.flatten(node.props.style);
    if (flat && typeof flat.fontSize === 'number' && flat.fontSize < minPx) {
      violations.push(`fontSize=${flat.fontSize} on "${String(node.props.children).slice(0, 30)}"`);
    }
  }
  expect(violations).toEqual([]);
};

const makeProfileLevel = (profile: DimensionProfile, opts: Partial<LevelDef['rules']> = {}): LevelDef => {
  const base = getLevel('1-5');
  return {
    ...base,
    id: 'dim-ui-test',
    name: 'Dimension Test',
    rules: {
      ...base.rules,
      attributes: [...profile.start],
      boardSize: 12,
      hearts: 5,
      timer: 90,
      moves: undefined,
      dimensions: profile,
      ...opts,
    },
    foes: [{ name: 'Test Critter', icon: 'delapouite/squirrel', hp: 5000 }],
  };
};

const BLUE_BOLTS_PROFILE: DimensionProfile = {
  start: ['number'],
  locks: { shape: 'squiggle', color: 'green', shading: 'solid' },
  steps: [
    { addTrait: 'color', atMoves: 4 },
    { addTrait: 'shape', atMoves: 7 },
  ],
};

const FIRE_GATE_PROFILE: DimensionProfile = {
  start: ['number'],
  locks: { shape: 'squiggle', color: 'green', shading: 'solid' },
  steps: [
    {
      addTrait: 'color',
      gate: {
        kind: 'ignite_cards',
        target: 2,
        label: 'Light 2 cards on fire',
        fallbackSec: 38,
      },
    },
    { addTrait: 'shape', atSec: 60 },
  ],
};

const SHADING_SURGE_PROFILE: DimensionProfile = {
  start: ['shading'],
  locks: { shape: 'oval', color: 'red', number: 1 },
  steps: [
    { addTrait: 'color', atSec: 20 },
    { addTrait: 'shape', atSec: 40 },
  ],
  surge: { trait: 'number', calmMs: 45_000, surgeMs: 15_000 },
};

describe('DimensionHud', () => {
  it('renders 1D, 2D, 3D, 4D badges, active trait mini-pills, and time/move escalation progress', () => {
    const save = createMaxedSave();
    const run1d = createRun(makeProfileLevel(BLUE_BOLTS_PROFILE, { timer: undefined, moves: 10 }), save, { seed: 7 });
    const v1 = render(<DimensionHud run={run1d} effects={false} />);
    expect(v1.getByTestId('dimension-hud-mult')).toHaveTextContent('1 Trait · ×1');
    expect(v1.getByTestId('dimension-trait-number')).toBeTruthy();
    expect(v1.getByTestId('dimension-hud-next')).toHaveTextContent('+Color (2 Traits) in 4 moves');
    assertMinFontFloor(v1);
    expect(collectAllText(v1.toJSON())).not.toMatch(/[⚡✨🔥⚔]/);
    expect(collectAllText(v1.toJSON())).not.toMatch(/\bdimensions?\b|\b[1-5]D\b/i);
    v1.unmount();

    // 2 traits with timed escalation countdown
    const timedProfile: DimensionProfile = {
      start: ['number', 'color'],
      steps: [{ addTrait: 'shape', atSec: 30 }],
    };
    const run2dBase = createRun(makeProfileLevel(timedProfile), save, { seed: 7 });
    const run2d: RunState = {
      ...run2dBase,
      dimension: { ...run2dBase.dimension!, waveElapsedMs: 16_000 },
    };
    const v2 = render(<DimensionHud run={run2d} effects={false} />);
    expect(v2.getByTestId('dimension-hud-mult')).toHaveTextContent('2 Traits · ×4');
    expect(v2.getByTestId('dimension-trait-number')).toBeTruthy();
    expect(v2.getByTestId('dimension-trait-color')).toBeTruthy();
    expect(v2.getByTestId('dimension-hud-next')).toHaveTextContent('+Shape (3 Traits) in 14s');
    v2.unmount();

    // 3 traits peak
    const run3dBase = createRun(
      makeProfileLevel({ start: ['shape', 'color', 'number'], steps: [] }),
      save,
      { seed: 7 }
    );
    const v3 = render(<DimensionHud run={run3dBase} effects={false} />);
    expect(v3.getByTestId('dimension-hud-mult')).toHaveTextContent('3 Traits · ×16');
    expect(v3.getByTestId('dimension-hud-next')).toHaveTextContent('MAX 3 TRAITS · ×16');
    v3.unmount();

    // 4 traits peak
    const run4dBase = createRun(
      makeProfileLevel({ start: ['shape', 'color', 'number', 'shading'], steps: [] }, { boardSize: 15 }),
      save,
      { seed: 7 }
    );
    const v4 = render(<DimensionHud run={run4dBase} effects={false} />);
    expect(v4.getByTestId('dimension-hud-mult')).toHaveTextContent('4 Traits · ×64');
    expect(v4.getByTestId('dimension-hud-next')).toHaveTextContent('MAX 4 TRAITS · ×64');
    v4.unmount();
  });

  it('displays Clarity Lens −1 Trait/÷4, Voltaic Storm +1 Trait/×4 (5 Traits), and Trait Surge +Trait badges', () => {
    const save = createMaxedSave();
    const base3d = createRun(
      makeProfileLevel({ start: ['shape', 'color', 'number'], steps: [] }),
      save,
      { seed: 9 }
    );

    // Clarity Lens −1 Trait drops 3 Traits → 2 Traits · ×4 and renders CLARITY −1 TRAIT · ÷4
    const clarityRun: RunState = {
      ...base3d,
      simplified: { attribute: 'color', value: 'red', remainingMs: 10_000 },
    };
    const vClarity = render(<DimensionHud run={clarityRun} effects={false} />);
    expect(vClarity.getByTestId('dimension-hud-mult')).toHaveTextContent('2 Traits · ×4');
    expect(vClarity.getByTestId('dimension-mod-clarity')).toHaveTextContent('CLARITY −1 TRAIT · ÷4');
    assertMinFontFloor(vClarity);
    vClarity.unmount();

    // Voltaic Storm on 4 traits pushes to 5 Traits · ×256 with STORM +1 TRAIT · ×4
    const stormRun: RunState = {
      ...base3d,
      attributes: ['shape', 'color', 'number', 'shading', 'background'],
      passive: { ...base3d.passive, stormTier: 1, stormAddedAttrs: ['background'] },
    };
    const vStorm = render(<DimensionHud run={stormRun} effects={false} />);
    expect(vStorm.getByTestId('dimension-hud-mult')).toHaveTextContent('5 Traits · ×256');
    expect(vStorm.getByTestId('dimension-mod-storm')).toHaveTextContent('STORM +1 TRAIT · ×4');
    vStorm.unmount();

    // Generalized Trait Surge (+Shading on 3 traits → 4 Traits · ×64)
    const surgeRun: RunState = {
      ...base3d,
      attributes: ['shape', 'color', 'number', 'shading'],
      surge: { active: true, msLeft: 12_000, count: 1, sets: 0, surgeTrait: 'shading', calmMs: 45_000, surgeMs: 15_000 },
    };
    const vSurge = render(<DimensionHud run={surgeRun} effects={false} />);
    expect(vSurge.getByTestId('dimension-hud-mult')).toHaveTextContent('4 Traits · ×64');
    expect(vSurge.getByTestId('dimension-mod-surge')).toHaveTextContent('SURGE +Shading · ×4');
    expect(vSurge.getByTestId('dimension-hud-next')).toHaveTextContent('SURGE +Shading · 12s');
    vSurge.unmount();
  });

  it('displays Experimental Conditional Gate progress AND slow fallback cleanly', () => {
    const save = createMaxedSave();
    const base = createRun(makeProfileLevel(FIRE_GATE_PROFILE), save, { seed: 12 });
    const midGate: RunState = {
      ...base,
      dimension: {
        ...base.dimension!,
        gateProgress: 1,
        waveElapsedMs: 10_000, // 38 - 10 = 28s remaining
      },
    };
    const view = render(<DimensionHud run={midGate} compact effects={false} />);
    expect(view.getByTestId('dimension-hud-mult')).toHaveTextContent('1 Trait · ×1');
    expect(view.getByTestId('dimension-hud-gate')).toHaveTextContent(
      'Light 2 cards on fire (1/2) → 2 Traits · or 28s'
    );
    assertMinFontFloor(view);
    view.unmount();
  });
});

describe('DimensionLadderCard', () => {
  it('formats locked visual look in plain English (including colorblind badges)', () => {
    expect(
      formatLockedLookSummary(
        BLUE_BOLTS_PROFILE.start,
        BLUE_BOLTS_PROFILE.locks,
        BLUE_BOLTS_PROFILE.steps,
        false,
        undefined,
        false
      )
    ).toBe('All Blue Bolts');

    expect(
      formatLockedLookSummary(
        BLUE_BOLTS_PROFILE.start,
        BLUE_BOLTS_PROFILE.locks,
        BLUE_BOLTS_PROFILE.steps,
        false,
        undefined,
        true
      )
    ).toBe('All Blue (B) Bolts');

    expect(
      formatLockedLookSummary(
        SHADING_SURGE_PROFILE.start,
        SHADING_SURGE_PROFILE.locks,
        SHADING_SURGE_PROFILE.steps,
        true,
        SHADING_SURGE_PROFILE.surge?.trait,
        false
      )
    ).toBe('All 1 Orange Circle');
  });

  it('builds all-different 3-card trios per stage with locked traits held constant across every campaign level', () => {
    const level24 = getLevel('2-4').rules.dimensions!;
    const { stages } = buildEvolutionStages(level24.start, level24.steps, level24.locks, false, 'shading');
    expect(stages).toHaveLength(3);

    // Stage 1: 1 Trait · Color — all 2 Solid Bolts across Orange / Blue / Pink
    expect(stages[0].cards).toEqual([
      { color: 'red', shape: 'squiggle', number: 2, shading: 'solid', background: 'white' },
      { color: 'green', shape: 'squiggle', number: 2, shading: 'solid', background: 'white' },
      { color: 'purple', shape: 'squiggle', number: 2, shading: 'solid', background: 'white' },
    ]);
    // Stage 2: 2 Traits · +Number — 1 / 2 / 3 Bolts across Orange / Blue / Pink
    expect(stages[1].cards).toEqual([
      { color: 'red', shape: 'squiggle', number: 1, shading: 'solid', background: 'white' },
      { color: 'green', shape: 'squiggle', number: 2, shading: 'solid', background: 'white' },
      { color: 'purple', shape: 'squiggle', number: 3, shading: 'solid', background: 'white' },
    ]);
    // Stage 3: 3 Traits · +Shape — 1 Orange Circle, 2 Blue Triangles, 3 Pink Bolts
    expect(stages[2].cards).toEqual([
      { color: 'red', shape: 'oval', number: 1, shading: 'solid', background: 'white' },
      { color: 'green', shape: 'diamond', number: 2, shading: 'solid', background: 'white' },
      { color: 'purple', shape: 'squiggle', number: 3, shading: 'solid', background: 'white' },
    ]);

    // Exhaustive invariant across every campaign level: every active trait spans 3 distinct values,
    // every inactive trait stays identical across the 3 preview cards.
    const ALL_ATTRS = ['shape', 'color', 'number', 'shading', 'background'] as const;
    for (const lvl of LEVELS) {
      const prof = lvl.rules.dimensions;
      if (!prof) continue;
      const { stages: lvlStages } = buildEvolutionStages(
        prof.start,
        prof.steps,
        prof.locks,
        Boolean(prof.surge || lvl.rules.shadingSurge),
        prof.surge?.trait ?? 'shading'
      );
      for (const stage of lvlStages) {
        const cards = buildStageSampleCards(stage.activeTraits, prof.locks);
        for (const attr of ALL_ATTRS) {
          const unique = new Set(cards.map(c => c[attr])).size;
          expect(unique).toBe(stage.activeTraits.includes(attr) ? 3 : 1);
        }
      }
    }
  });

  it('renders visual 3-card evolution rows without opaque multipliers or timers, plus visual Trait Surge and colorblind codes', () => {
    const view1 = render(<DimensionLadderCard profile={BLUE_BOLTS_PROFILE} />);
    expect(view1.getByTestId('dimension-ladder-range')).toHaveTextContent('1 → 3 Traits');
    expect(view1.getByTestId('dimension-ladder-start')).toHaveTextContent(/1 Trait/);
    expect(view1.getByTestId('dimension-ladder-start')).toHaveTextContent(/Number/);
    expect(view1.getByTestId('dimension-step-1')).toHaveTextContent(/2 Traits/);
    expect(view1.getByTestId('dimension-step-1')).toHaveTextContent(/\+ Color/);
    expect(view1.getByTestId('dimension-step-2')).toHaveTextContent(/3 Traits/);
    expect(view1.getByTestId('dimension-step-2')).toHaveTextContent(/\+ Shape/);
    // Every stage renders 3 mini cards
    for (let s = 0; s < 3; s++) {
      for (let c = 0; c < 3; c++) {
        expect(view1.getByTestId(`dimension-stage-${s}-card-${c}`)).toBeTruthy();
      }
    }
    assertMinFontFloor(view1);
    const ladderText = collectAllText(view1.toJSON());
    expect(ladderText).not.toMatch(/[⚡✨🔥⚔]/);
    expect(ladderText).not.toMatch(/\bdimensions?\b|\b[1-5]D\b/i);
    // No opaque damage multipliers (×1/×4/×16) or timing triggers (moves / seconds)
    expect(ladderText).not.toMatch(/×\d+/);
    expect(ladderText).not.toMatch(/\b\d+s\b|\bmoves?\b/i);
    expect(ladderText).toContain('BOARD TRAITS');
    view1.unmount();

    // Fast-track gate profiles keep triggers internal and show only visual evolutions
    const viewGate = render(<DimensionLadderCard profile={FIRE_GATE_PROFILE} />);
    const gateText = collectAllText(viewGate.toJSON());
    expect(viewGate.getByTestId('dimension-ladder-range')).toHaveTextContent('1 → 3 Traits');
    expect(viewGate.getByTestId('dimension-step-1')).toHaveTextContent(/\+ Color/);
    expect(viewGate.getByTestId('dimension-step-2')).toHaveTextContent(/\+ Shape/);
    expect(gateText).not.toMatch(/Fast-Track|38s|60s|×\d+/i);
    assertMinFontFloor(viewGate);
    viewGate.unmount();

    // Surge Case A (surge trait is beyond permanent steps): renders visual Surge stage row with 3 mini cards
    const viewSurge = render(<DimensionLadderCard profile={SHADING_SURGE_PROFILE} />);
    expect(viewSurge.getByTestId('dimension-ladder-range')).toHaveTextContent('1 → 4 Traits');
    expect(viewSurge.getByTestId('dimension-ladder-start')).toHaveTextContent(/1 Trait/);
    expect(viewSurge.getByTestId('dimension-ladder-start')).toHaveTextContent(/Shading/);
    expect(viewSurge.getByTestId('preview-shading-surge')).toHaveTextContent(/Surge/);
    expect(viewSurge.getByTestId('preview-shading-surge')).toHaveTextContent(/\+ Number/);
    expect(viewSurge.getByTestId('dimension-stage-3-card-2')).toBeTruthy();
    const surgeText = collectAllText(viewSurge.toJSON());
    expect(surgeText).not.toMatch(/×\d+|\b\d+s\b/);
    assertMinFontFloor(viewSurge);
    viewSurge.unmount();

    // Surge Case B (surge trait is already the final permanent step, e.g. 4-11): compact Surge strip without duplicate row
    const dragonProfile = getLevel('4-11').rules.dimensions!;
    const viewDragon = render(<DimensionLadderCard profile={dragonProfile} hasShadingSurge />);
    expect(viewDragon.getByTestId('dimension-ladder-range')).toHaveTextContent('3 → 4 Traits');
    expect(viewDragon.getByTestId('preview-shading-surge')).toHaveTextContent(
      /Trait Surge: \+Shading bursts in early/
    );
    expect(viewDragon.queryByTestId('dimension-stage-2-card-0')).toBeNull();
    assertMinFontFloor(viewDragon);
    viewDragon.unmount();

    // Colorblind mode displays O / B / P badges cleanly at readable font floor
    const viewCb = render(<DimensionLadderCard profile={BLUE_BOLTS_PROFILE} colorblind />);
    const cbText = collectAllText(viewCb.toJSON());
    expect(cbText).toContain('O');
    expect(cbText).toContain('B');
    expect(cbText).toContain('P');
    assertMinFontFloor(viewCb);
    viewCb.unmount();
  });

  it('renders multi-wave summaries for multi-head bosses', () => {
    const wave1: DimensionProfile = { start: ['shape', 'color', 'number'], steps: [{ addTrait: 'shading', atSec: 25 }] };
    const wave2: DimensionProfile = { start: ['shading', 'color', 'number'], steps: [{ addTrait: 'shape', atSec: 20 }] };
    const view = render(
      <DimensionLadderCard
        profile={wave1}
        waveProfiles={[
          { foeName: 'Hydra Head I', profile: wave1 },
          { foeName: 'Hydra Head II', profile: wave2 },
        ]}
      />
    );
    expect(view.getByTestId('dimension-ladder-waves')).toHaveTextContent(
      'Wave 2 (Hydra Head II): 3 Traits → 4 Traits (+Shape)'
    );
    view.unmount();
  });
});

describe('Adapted ParryIntentBar, Generalized SurgeBar & DamageSourceExplainer', () => {
  it('adapts locked-color ParryIntentBar requirement to ANY MATCH on 1D Blue-Bolt board and restores once Color unlocks', () => {
    const parryState: ParryState = {
      spec: {
        attackName: 'Flame Swipe',
        icon: 'lorc/claw-slashes',
        cooldownMs: 12_000,
        windupMs: 8_000,
        perfectWindowMs: 2_000,
        counter: { kind: 'color', color: 'red' }, // All Orange
        penalty: 'heart',
      },
      phase: 'windup',
      msLeft: 5_000,
      durationMs: 8_000,
      warned: false,
      stallsUsed: 0,
      parries: 0,
      perfectParries: 0,
    };

    const locks = { shape: 'squiggle' as const, color: 'green' as const, shading: 'solid' as const };
    const adapted1D = adaptParryRequirement(parryState.spec.counter, ['number'], locks);
    expect(adapted1D).toEqual({ kind: 'any' });

    const v1d = render(
      <ParryIntentBar
        parry={parryState}
        active
        counterOverride={adapted1D}
        counterAvailable={false}
        effects={false}
      />
    );
    expect(v1d.getByTestId('run-parry-bar')).toHaveTextContent(/ANY MATCH/);
    // Adapted 'any' counter never falsely shows EXTRA TIME +3s stall badge
    expect(v1d.queryByTestId('parry-stall-badge')).toBeNull();
    v1d.unmount();

    const adapted2D = adaptParryRequirement(parryState.spec.counter, ['number', 'color'], locks);
    expect(adapted2D).toEqual({ kind: 'color', color: 'red' });
    const v2d = render(
      <ParryIntentBar
        parry={parryState}
        active
        counterOverride={adapted2D}
        counterAvailable
        effects={false}
      />
    );
    expect(v2d.getByTestId('run-parry-bar')).toHaveTextContent(/ALL ORANGE/);
    v2d.unmount();
  });

  it('renders generalized Trait Surge (+1 Trait · ×4) in SurgeBar for Shading, Number, and Color', () => {
    const vShading = render(
      <SurgeBar
        surge={{ active: true, msLeft: 11_200, count: 1, sets: 0, surgeTrait: 'shading', calmMs: 45_000, surgeMs: 15_000 }}
        active
        effects={false}
      />
    );
    expect(vShading.getByTestId('run-surge-bar')).toHaveTextContent('TRAIT SURGE · +SHADING (+1 TRAIT · ×4) · 12s');
    vShading.unmount();

    const vNumberCompact = render(
      <SurgeBar
        surge={{ active: true, msLeft: 8_400, count: 1, sets: 0, surgeTrait: 'number', calmMs: 45_000, surgeMs: 15_000 }}
        active
        compact
        effects={false}
      />
    );
    expect(vNumberCompact.getByTestId('run-surge-bar')).toHaveTextContent('+Number ×4 · 9s');
    vNumberCompact.unmount();

    const vImminent = render(
      <SurgeBar
        surge={{ active: false, msLeft: 3_500, count: 0, sets: 0, surgeTrait: null, calmMs: 45_000, surgeMs: 15_000 }}
        nextTrait="shape"
        active
        effects={false}
      />
    );
    expect(vImminent.getByTestId('run-surge-bar')).toHaveTextContent('SURGE +SHAPE IN 4s · GET READY');
    vImminent.unmount();
  });

  it('explains bonus:dimension and generalized bonus:surge in DamageSourceExplainer using trait wording (zero dimension jargon)', () => {
    const dimCopy = resolveDamageSourceCopy({ sourceId: 'bonus:dimension' });
    expect(dimCopy.title).toBe('Active Traits Bonus');
    expect(dimCopy.categoryLabel).toBe('TRAITS');
    expect(dimCopy.what).toContain('×4');
    expect(dimCopy.what).toContain('×64');
    expect(dimCopy.what).not.toMatch(/\bdimensions?\b|\b[1-5]D\b/i);

    const surgeCopy = resolveDamageSourceCopy({ sourceId: 'bonus:surge' });
    expect(surgeCopy.title).toBe('Trait Surge');
    expect(surgeCopy.what).toContain('+1 Trait');
    expect(surgeCopy.what).toContain('×4');
    expect(surgeCopy.what).not.toContain('×1.8');
    expect(surgeCopy.what).not.toContain('+12');
    expect(surgeCopy.what).not.toMatch(/\bdimensions?\b|\b[1-5]D\b/i);

    const vDim = render(<DamageSourceExplainer sourceId="bonus:dimension" defaultOpen />);
    expect(vDim.getByTestId('damage-source-what-bonus:dimension')).toHaveTextContent(/×256/);
    expect(collectAllText(vDim.toJSON())).not.toMatch(/\bdimensions?\b|\b[1-5]D\b/i);
    vDim.unmount();
  });
});

describe('AdventureRun, LevelPreview & SpireEncounterPreview integration', () => {
  it('renders DimensionHud and Co-Op Out of Moves banner cleanly in AdventureRun', () => {
    const level = makeProfileLevel(BLUE_BOLTS_PROFILE, { timer: undefined, moves: 8 });
    const save = createMaxedSave();
    const coopSession: CoopCombatSession = {
      state: {
        allyFighter: 'Sly Fox',
        allyName: 'Fox Friend',
        allyHearts: 3,
        allyMaxHearts: 3,
        allyCaged: false,
        allyConnected: true,
        allyCombo: 2,
        localCaged: false,
        localMovesExhausted: true,
        rescueProgress: 0,
        rescueNeeded: 3,
        sharedBossHp: 2500,
        sharedBossMaxHp: 5000,
        inboundEvents: [],
      },
      callbacks: {
        onDealDamage: () => {},
        onParryLanded: () => {},
        onSynergyDelta: () => {},
        onHeartStateChange: () => {},
        onBoardCounterStatus: () => {},
        onSendGift: () => {},
        onSendEmote: () => {},
        onMovesExhausted: () => {},
      },
    };

    const view = render(
      wrap(
        <AdventureRun
          level={level}
          save={save}
          seed={17}
          effects={false}
          coopSession={coopSession}
          onFinish={() => {}}
          onQuit={() => {}}
          onRestart={() => {}}
          onCoachMarkSeen={() => {}}
        />
      )
    );
    expect(view.getByTestId('dimension-hud')).toBeTruthy();
    expect(view.getByTestId('dimension-hud-mult')).toHaveTextContent('1 Trait · ×1');
    expect(view.getByTestId('coop-moves-exhausted-banner')).toHaveTextContent(
      'Out of Moves — Cheering teammates on!'
    );
    // Active locks helper matches level's profile
    const run = createRun(level, save, { seed: 17 });
    expect(activeLocksOf(run)).toEqual(BLUE_BOLTS_PROFILE.locks);
    view.unmount();
  });

  it('renders DimensionLadderCard in LevelPreview and SpireEncounterPreview without duplicating ShadingSurgeNotice', () => {
    const customLevel = makeProfileLevel(FIRE_GATE_PROFILE, { shadingSurge: true });
    const preview = render(
      wrap(
        <LevelPreview
          level={customLevel}
          save={createSaveBefore('3-1')}
          onClose={() => {}}
          onPlay={() => {}}
          onSelectFighter={() => {}}
          onSelectCharm={() => {}}
          onShowMechanic={() => {}}
        />
      )
    );
    fireEvent.press(preview.getByTestId('preview-tab-enemy'));
    expect(preview.getByTestId('preview-dimensions')).toBeTruthy();
    expect(preview.getByTestId('dimension-stage-0-card-0')).toBeTruthy();
    expect(preview.getByTestId('dimension-step-1')).toHaveTextContent(/\+ Color/);
    expect(preview.getAllByTestId('preview-shading-surge')).toHaveLength(1);
    preview.unmount();

    // Level 1-1 keeps preview uncluttered (progressive disclosure)
    const preview11 = render(
      wrap(
        <LevelPreview
          level={getLevel('1-1')}
          save={createSaveBefore('1-1')}
          onClose={() => {}}
          onPlay={() => {}}
          onSelectFighter={() => {}}
          onSelectCharm={() => {}}
          onShowMechanic={() => {}}
        />
      )
    );
    expect(preview11.queryByTestId('preview-dimensions')).toBeNull();
    preview11.unmount();

    // Starfall Summit Encounter Preview renders DimensionLadderCard with surge badge
    const spireRun = createSpireRun('Orange Tabby', 0, 42);
    const encounter: SpireEncounter = {
      id: 'summit-dim-test',
      name: 'Shard Lynx',
      kind: 'elite',
      biome: 'peaks',
      foes: [{ name: 'Shard Lynx', icon: 'lorc/cat', hp: 12_000 }],
      timer: 90,
      boardSize: 15,
      shadingSurge: true,
      dimensions: SHADING_SURGE_PROFILE,
      coinReward: 30,
      difficulty: 3,
      parry: {
        attackName: 'Frost Pounce',
        icon: 'lorc/claw-slashes',
        cooldownMs: 12_000,
        windupMs: 7_500,
        perfectWindowMs: 2_000,
        counter: { kind: 'any' },
        penalty: 'heart',
      },
    };
    const spireView = render(
      wrap(
        <SpireEncounterPreview
          run={spireRun}
          encounter={encounter}
          onFight={() => {}}
          onInspectBuild={() => {}}
        />
      )
    );
    expect(spireView.getByTestId('spire-preview-dimensions')).toBeTruthy();
    expect(spireView.getByTestId('dimension-ladder-start')).toHaveTextContent(/1 Trait/);
    expect(spireView.getByTestId('dimension-ladder-start')).toHaveTextContent(/Shading/);
    expect(spireView.getByTestId('dimension-stage-0-card-2')).toBeTruthy();
    expect(spireView.getAllByTestId('preview-shading-surge')).toHaveLength(1);
    spireView.unmount();
  });

  it('enforces "dimension" as a banned player-facing word across levels, mechanics, weapons, guides, FX, and replay text', () => {
    const BANNED_DIM_RE = /\bdimensions?\b|\bdimensional\b|\/dim\b/i;
    const violations: string[] = [];
    const check = (label: string, text?: string | null) => {
      if (text && BANNED_DIM_RE.test(text)) violations.push(`${label}: ${text}`);
    };

    for (const lvl of LEVELS) check(`level:${lvl.id}.name`, lvl.name);
    for (const [id, mech] of Object.entries(MECHANICS)) {
      check(`mechanic:${id}.title`, mech.title);
      check(`mechanic:${id}.tagline`, mech.tagline);
      for (const b of mech.body ?? []) check(`mechanic:${id}.body`, b);
      for (const tip of mech.fightTips ?? []) {
        check(`mechanic:${id}.tip.title`, tip.title);
        check(`mechanic:${id}.tip.text`, tip.text);
      }
      check(`mechanic:${id}.coachMark`, mech.coachMark?.text);
    }
    for (const wid of ALL_ARMORY_WEAPON_IDS) {
      const w = getArmoryWeapon(wid, { [wid]: { level: 3, tuning: {} } });
      check(`weapon:${wid}.description`, w?.description);
      check(`weapon:${wid}.shortDescription`, w?.shortDescription);
      check(`guide:${wid}.tip`, WEAPON_GUIDE[wid]?.tip);
    }
    check('fx:dimension_up(3)', EVENT_FX.dimension_up?.label?.({ id: 1, type: 'dimension_up', amount: 3, text: 'number' }));
    check('fx:dimension_up(0)', EVENT_FX.dimension_up?.label?.({ id: 1, type: 'dimension_up', text: 'shading' }));
    const replayLines = describeLines([
      { type: 'dimension_up', amount: 3, text: 'number' },
      { type: 'dimension_up', text: 'shading' },
      { type: 'surge_start', text: 'Shading' },
    ]);
    expect(replayLines).toHaveLength(3);
    for (const r of replayLines) {
      check(`replay:${r.label}`, r.label);
    }

    expect(violations).toEqual([]);
  });
});
