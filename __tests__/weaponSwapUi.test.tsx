/**
 * UI & integration tests for Weapon Swaps components:
 * - `WeaponSwapDiff` & `WeaponSwapCelebration` (all 5 slots, sentence/compact, CVD colorblind)
 * - `WeaponExplainer` (inline diff replacement with zero duplicate descriptions, merged synergies,
 *   evo_condition & evo_rule inline diffs, Swap Lens drawer equip/move/remove/slots-full,
 *   Summit Blueprint ON/OFF mutual exclusion)
 * - `SwapLensTray` (1/1 -> 2/2 slot caps, singleton chip selection, live previews, socket/move/remove)
 * - `Camp` & `LevelPreview` (Armory Lens Tray, belt Lens/Blueprint pips, Blueprints filter chip,
 *   3-2 warm companion nudge selecting starter Cadence Lens)
 */
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { WeaponSwapCelebration, WeaponSwapDiff } from '@/adventure/components/WeaponSwapDiff';
import WeaponExplainer from '@/adventure/components/WeaponExplainer';
import SwapLensTray from '@/adventure/components/SwapLensTray';
import Camp from '@/adventure/components/Camp';
import LevelPreview from '@/adventure/components/LevelPreview';
import { getArmoryWeapon } from '@/adventure/data/armory';
import { evolutionsForWeapon } from '@/adventure/data/evolutions';
import { getLevel } from '@/adventure/data/levels';
import {
  createNewSave,
  equipSwapLens,
  toggleActiveBlueprint,
  unequipSwapLens,
} from '@/adventure/progress';
import {
  SLOT_D_EVO_RULE_SWAPS,
  STARTER_SWAP_LENS_ID,
  appliedSwapFromDef,
  appliedSwapFromLens,
  buildWeaponSwapDiff,
  getSwapLens,
  listEligibleCrossWeaponSwaps,
} from '@/adventure/swaps';
import type { AdventureSave, SummitBlueprint } from '@/adventure/types';

let mockColorblindEnabled = false;
const mockSfx = jest.fn();
const mockBandCue = jest.fn();

jest.mock('@/utils/cardColors', () => {
  const actual = jest.requireActual('@/utils/cardColors');
  return {
    ...actual,
    useColorblind: () => mockColorblindEnabled,
  };
});

jest.mock('@/audio', () => ({
  sfx: (...args: unknown[]) => mockSfx(...args),
  band: {
    inFight: false,
    cue: (...args: unknown[]) => mockBandCue(...args),
    audition: jest.fn(),
    auditionEvolution: jest.fn(),
    playScreenMusic: jest.fn(),
    releaseScreenMusic: jest.fn(),
    setLoadoutPreview: jest.fn(),
    cushion: jest.fn(),
  },
  music: { play: jest.fn(), stop: jest.fn() },
  setMusicEnabled: jest.fn(),
  setSfxOverride: jest.fn(),
}));

jest.mock('@/hooks/useReducedMotion', () => ({
  useReducedMotion: () => true,
}));

jest.mock('@/components/Icon', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  return function MockIcon({ name }: { name: string }) {
    return ReactActual.createElement(View, { accessibilityLabel: `icon-${name}` });
  };
});

jest.mock('@/components/weapons', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  return {
    WeaponAvatar: ({ weapon }: { weapon: { id: string; name: string } }) =>
      ReactActual.createElement(View, {
        testID: `weapon-avatar-${weapon.id}`,
        accessibilityLabel: weapon.name,
      }),
  };
});

jest.mock('@/components/fighters', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  return {
    FighterAvatar: ({ character }: { character: string }) =>
      ReactActual.createElement(View, { accessibilityLabel: `fighter-${character}` }),
  };
});

jest.mock('@/components/enemies', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  return {
    EnemyAvatar: ({ foe, name }: { foe?: { name?: string }; name?: string }) =>
      ReactActual.createElement(View, { accessibilityLabel: `enemy-${foe?.name ?? name ?? 'foe'}` }),
  };
});

jest.mock('@/adventure/components/WeaponDemoClip', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  return function MockWeaponDemoClip({ weaponId }: { weaponId: string }) {
    return ReactActual.createElement(View, { testID: `mock-demo-${weaponId}` });
  };
});

const SAFE_METRICS = {
  frame: { x: 0, y: 0, width: 375, height: 812 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

const wrap = (node: React.ReactElement) => (
  <SafeAreaProvider initialMetrics={SAFE_METRICS}>{node}</SafeAreaProvider>
);

function collectAllText(node: unknown, out: string[] = []): string[] {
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
    const obj = node as { children?: unknown[] };
    if (obj.children) collectAllText(obj.children, out);
  }
  return out;
}

const makeBlueprint = (weaponId: string, name: string, lensId = STARTER_SWAP_LENS_ID): SummitBlueprint => {
  const lens = getSwapLens(lensId)!;
  const swap = { ...appliedSwapFromLens(lens, weaponId), source: 'blueprint' as const };
  return {
    id: `bp:${weaponId}:1`,
    weaponId,
    name,
    swaps: [swap],
    provenance: {
      fighter: 'Orange Tabby',
      ascension: 0,
      actCleared: 1,
      wonClimb: true,
      seed: 42,
      savedAt: 1700000000000,
    },
  };
};

const makeSwapSave = (overrides?: Partial<AdventureSave>): AdventureSave => {
  const base = createNewSave();
  return {
    ...base,
    armory: ['blast-powder', 'flint-spark', 'prismatic-ray', 'rally-horn', 'mending-charm', 'field-stone'],
    charms: ['blast-powder', 'flint-spark', 'prismatic-ray'],
    stars: { '1-1': 3, '1-10': 3, '2-10': 3, '3-1': 2 },
    swapsUnlocked: true,
    unlockedSwapLenses: [STARTER_SWAP_LENS_ID, 'lens:parry-trigger'],
    equippedSwapLenses: {},
    unlockedWeaponEvolutions: [
      'blast-powder:cluster-charge',
      'flint-spark:hellfire-corona',
      'prismatic-ray:sweep-beam',
    ],
    equippedEvolutions: {
      'blast-powder': 'blast-powder:cluster-charge',
      'flint-spark': 'flint-spark:hellfire-corona',
      'prismatic-ray': 'prismatic-ray:sweep-beam',
    },
    ...overrides,
  };
};

describe('WeaponSwapDiff & WeaponSwapCelebration', () => {
  beforeEach(() => {
    mockColorblindEnabled = false;
    mockSfx.mockClear();
    mockBandCue.mockClear();
  });

  it('renders plain-English slot eyebrows (zero Slot A/B jargon) across all 5 swap slots in sentence and compact variants', () => {
    const blastEvo = evolutionsForWeapon('blast-powder')[0]!;
    const cadenceLens = getSwapLens('lens:cadence-3rd')!;
    const parryLens = getSwapLens('lens:parry-trigger')!;
    const quickenLens = getSwapLens('lens:evo-quicken')!;
    const orangeLens = getSwapLens('lens:trait-orange')!;
    const slotDDef = SLOT_D_EVO_RULE_SWAPS.find(d => d.id === 'swap:evo-rule:blast-powder:cluster-charge')!;
    const crossPairs = listEligibleCrossWeaponSwaps(['blast-powder', 'rally-horn'], {
      'blast-powder': blastEvo.id,
    });
    expect(crossPairs.length).toBeGreaterThan(0);

    const cases = [
      {
        diff: buildWeaponSwapDiff('blast-powder', appliedSwapFromLens(parryLens, 'blast-powder')),
        eyebrow: 'TRIGGER SWAP',
        powerBadge: '2× Power',
      },
      {
        diff: buildWeaponSwapDiff(
          'blast-powder',
          appliedSwapFromLens(quickenLens, 'blast-powder', blastEvo.id),
          { evoId: blastEvo.id }
        ),
        eyebrow: 'EVOLUTION UNLOCK SWAP',
      },
      {
        diff: buildWeaponSwapDiff(
          'flint-spark',
          appliedSwapFromLens(orangeLens, 'flint-spark', 'flint-spark:smelting-forge'),
          { evoId: 'flint-spark:smelting-forge' }
        ),
        eyebrow: 'TRAIT SWAP',
      },
      {
        diff: buildWeaponSwapDiff('blast-powder', appliedSwapFromDef(slotDDef, 'blast-powder', blastEvo.id), {
          evoId: blastEvo.id,
        }),
        eyebrow: 'EVOLUTION RULE SWAP',
      },
      {
        diff: buildWeaponSwapDiff('blast-powder', crossPairs[0]!.swapA),
        eyebrow: 'CROSS-WEAPON SWAP',
      },
    ];

    for (const c of cases) {
      const sentenceView = render(
        <WeaponSwapDiff diff={c.diff} variant="sentence" showEyebrow showPowerBadge showSynergyChips />
      );
      const sText = collectAllText(sentenceView.toJSON()).join(' ');
      expect(sText).toContain(c.eyebrow);
      expect(sText).not.toMatch(/\bSlot\s+[A-D]\b/i);
      expect(sText).toContain('→');
      if (c.powerBadge) expect(sText).toContain(c.powerBadge);

      const compactView = render(
        <WeaponSwapDiff diff={c.diff} variant="compact" showEyebrow showPowerBadge />
      );
      const cText = collectAllText(compactView.toJSON()).join(' ');
      expect(cText).toContain(c.eyebrow);
      expect(cText).toContain('BEFORE');
      expect(cText).toContain('AFTER');
      expect(cText).not.toMatch(/\bSlot\s+[A-D]\b/i);
    }

    // Celebratory banner supports both single-weapon and paired Cross-Weapon swaps
    const blast = getArmoryWeapon('blast-powder')!;
    const rally = getArmoryWeapon('rally-horn')!;
    const singleDiff = buildWeaponSwapDiff('blast-powder', appliedSwapFromLens(cadenceLens, 'blast-powder'));
    const singleCeleb = render(
      <WeaponSwapCelebration weapon={blast} diff={singleDiff} testID="swap-celeb-single" />
    );
    expect(collectAllText(singleCeleb.toJSON()).join(' ')).toContain('WEAPON SWAP FORGED!');
    expect(collectAllText(singleCeleb.toJSON()).join(' ')).toContain('Guaranteed');

    const crossA = buildWeaponSwapDiff('blast-powder', crossPairs[0]!.swapA);
    const crossB = buildWeaponSwapDiff('rally-horn', crossPairs[0]!.swapB);
    const crossCeleb = render(
      <WeaponSwapCelebration
        weapon={blast}
        diff={crossA}
        partnerWeapon={rally}
        partnerDiff={crossB}
        testID="swap-celeb-cross"
      />
    );
    const crossText = collectAllText(crossCeleb.toJSON()).join(' ');
    expect(crossText).toContain('CROSS-WEAPON SWAP FORGED!');
    expect(crossText).toContain(blast.name);
    expect(crossText).toContain(rally.name);
  });

  it('adds CVD colorblind codes and non-color +/- markers when useColorblind() is enabled', () => {
    mockColorblindEnabled = true;
    const orangeLens = getSwapLens('lens:trait-orange')!;
    const diff = buildWeaponSwapDiff(
      'flint-spark',
      appliedSwapFromLens(orangeLens, 'flint-spark', 'flint-spark:smelting-forge'),
      { evoId: 'flint-spark:smelting-forge', colorblind: false }
    );
    const view = render(<WeaponSwapDiff diff={diff} variant="sentence" testID="cvd-diff" />);
    const text = collectAllText(view.toJSON()).join(' ');
    expect(text).toContain('Orange (O)');
    expect(text).toContain('− ');
    expect(text).toContain('+ ');
  });
});

describe('WeaponExplainer — Swaps, Lens Drawer & Summit Blueprints', () => {
  beforeEach(() => {
    mockColorblindEnabled = false;
    mockSfx.mockClear();
    mockBandCue.mockClear();
  });

  it('replaces plain description with WeaponSwapDiff (zero duplicates) and merges addedSynergies', () => {
    const blast = getArmoryWeapon('blast-powder')!;
    const parryLens = getSwapLens('lens:parry-trigger')!;
    const swap = appliedSwapFromLens(parryLens, 'blast-powder');

    const view = render(
      <WeaponExplainer
        weapon={blast}
        activeSwap={swap}
        beltSynergyIds={new Set(['parries'])}
        evolutionMode="none"
      />
    );

    expect(view.getByTestId('weapon-swap-diff')).toBeTruthy();
    // Plain unswapped description is replaced, never duplicated
    expect(view.queryByTestId('weapon-explainer-what-blast-powder')).toBeNull();
    // Merged synergy chip from Parry trigger swap appears in the Synergy strip
    expect(view.getByTestId('weapon-synergy-chip-blast-powder-parries')).toBeTruthy();
    const allText = collectAllText(view.toJSON()).join(' ');
    expect(allText).toContain('TRIGGER SWAP');
    expect(allText).toContain('2× Power');
  });

  it('renders evo_condition and evo_rule swaps inline inside EvoOptionCard without duplicating tagline', () => {
    const blast = getArmoryWeapon('blast-powder')!;
    const evoId = 'blast-powder:cluster-charge';
    const slotDDef = SLOT_D_EVO_RULE_SWAPS.find(d => d.id === `swap:evo-rule:${evoId}`)!;
    const evoRuleSwap = appliedSwapFromDef(slotDDef, 'blast-powder', evoId);

    const ruleView = render(
      <WeaponExplainer
        weapon={blast}
        activeSwap={evoRuleSwap}
        evolutionMode="select"
        showEvolutionsWhenClosed
        equippedEvolutionId={evoId}
        unlockedEvolutionIds={[evoId]}
      />
    );
    expect(ruleView.getByTestId('weapon-swap-diff')).toBeTruthy();
    // Base weapon description stays plain when only an evolution rule is swapped
    expect(ruleView.getByTestId('weapon-explainer-what-blast-powder')).toBeTruthy();
    const ruleText = collectAllText(ruleView.toJSON()).join(' ');
    expect(ruleText).toContain('BEFORE');
    expect(ruleText).toContain('AFTER');
    expect(ruleText).toContain('Every Parry');

    const quickenLens = getSwapLens('lens:evo-quicken')!;
    const evoCondSwap = appliedSwapFromLens(quickenLens, 'blast-powder', evoId);
    const condView = render(
      <WeaponExplainer
        weapon={blast}
        activeSwap={evoCondSwap}
        evolutionMode="select"
        showEvolutionsWhenClosed
        equippedEvolutionId={evoId}
        unlockedEvolutionIds={[evoId]}
      />
    );
    expect(condView.getByTestId('weapon-swap-diff')).toBeTruthy();
    expect(collectAllText(condView.toJSON()).join(' ')).toContain('BEFORE');
  });

  it('supports inline Swap Lens drawer equip, move, remove, slot cap, and Blueprint mutual-exclusion toggle', () => {
    const blast = getArmoryWeapon('blast-powder')!;
    const onEquipLens = jest.fn();
    const onUnequipLens = jest.fn();
    const onToggleBlueprint = jest.fn();
    const bp = makeBlueprint('blast-powder', 'Parry Blast Blueprint', 'lens:parry-trigger');

    const view = render(
      <WeaponExplainer
        weapon={blast}
        evolutionMode="none"
        swapLensConfig={{
          unlockedLensIds: ['lens:cadence-3rd', 'lens:parry-trigger'],
          equippedLensId: null,
          usedSlots: 1,
          maxSlots: 1,
          lensOwners: { 'lens:cadence-3rd': 'flint-spark' },
          onEquipLens,
          onUnequipLens,
        }}
        summitBlueprintConfig={{
          blueprint: bp,
          isActive: false,
          otherActiveWeaponName: 'Flint Spark',
          onToggleBlueprint,
        }}
      />
    );

    // Open inline compatible-Lens drawer
    fireEvent.press(view.getByTestId('weapon-swap-lens-bar-blast-powder'));
    expect(view.getByTestId('weapon-swap-lens-drawer-blast-powder')).toBeTruthy();

    // lens:cadence-3rd is owned by flint-spark -> can "Move Here" even at 1/1 slots!
    const moveBtn = view.getByTestId('weapon-lens-action-blast-powder-lens:cadence-3rd');
    expect(collectAllText(moveBtn).join(' ')).toContain('Move Here');
    fireEvent.press(moveBtn);
    expect(onEquipLens).toHaveBeenCalledWith('lens:cadence-3rd', 'blast-powder');
    expect(mockSfx).toHaveBeenCalledWith('confirm');
    expect(mockBandCue).toHaveBeenCalledWith('charged');

    // Re-open drawer: lens:parry-trigger is unequipped while 1/1 slot is full -> disabled "Slots Full"
    fireEvent.press(view.getByTestId('weapon-swap-lens-bar-blast-powder'));
    const fullBtn = view.getByTestId('weapon-lens-action-blast-powder-lens:parry-trigger');
    expect(collectAllText(fullBtn).join(' ')).toContain('Slots Full');
    expect(fullBtn.props.accessibilityState?.disabled).toBe(true);

    // Blueprint toggle shows mutual-exclusion warning and fires toggle callback
    const bpToggle = view.getByTestId('weapon-blueprint-toggle-blast-powder');
    expect(collectAllText(bpToggle).join(' ')).toContain('Switches off Blueprint on Flint Spark');
    fireEvent.press(bpToggle);
    expect(onToggleBlueprint).toHaveBeenCalledWith(bp.id);

    // When a Lens is equipped here, quick Remove fires onUnequipLens + back sfx
    const equippedView = render(
      <WeaponExplainer
        weapon={blast}
        evolutionMode="none"
        swapLensConfig={{
          unlockedLensIds: ['lens:cadence-3rd'],
          equippedLensId: 'lens:cadence-3rd',
          usedSlots: 1,
          maxSlots: 1,
          lensOwners: { 'lens:cadence-3rd': 'blast-powder' },
          onEquipLens,
          onUnequipLens,
        }}
      />
    );
    fireEvent.press(equippedView.getByTestId('weapon-swap-lens-remove-blast-powder'));
    expect(onUnequipLens).toHaveBeenCalledWith('lens:cadence-3rd');
    expect(mockSfx).toHaveBeenCalledWith('back');
  });
});

describe('SwapLensTray, Camp & LevelPreview Integration', () => {
  beforeEach(() => {
    mockColorblindEnabled = false;
    mockSfx.mockClear();
    mockBandCue.mockClear();
  });

  it('enforces 1/1 (W3) and 2/2 (post 3-10) Belt Lens slot caps in SwapLensTray', () => {
    // World 3 (1/1 cap): cadence-3rd socketed on blast-powder; parry-trigger free
    const w3Save = equipSwapLens(makeSwapSave(), STARTER_SWAP_LENS_ID, 'blast-powder');
    const onSelectLens = jest.fn();
    const onEquipLens = jest.fn();
    const onUnequipLens = jest.fn();

    const w3View = render(
      <SwapLensTray
        save={w3Save}
        beltWeaponIds={w3Save.charms}
        selectedLensId="lens:parry-trigger"
        onSelectLens={onSelectLens}
        onEquipLens={onEquipLens}
        onUnequipLens={onUnequipLens}
        context="armory"
      />
    );
    expect(collectAllText(w3View.getByTestId('armory-lens-slot-counter')).join(' ')).toContain('1/1');
    expect(w3View.getByTestId('lens-card:cadence-3rd')).toBeTruthy();
    expect(w3View.getByTestId('lens-card:parry-trigger')).toBeTruthy();

    // flint-spark has no lens while 1/1 slot is full -> Slots Full (disabled)
    const flintBtn = w3View.getByTestId('lens-tray-apply-parry-trigger-flint-spark');
    expect(collectAllText(flintBtn).join(' ')).toContain('Slots Full');
    expect(flintBtn.props.accessibilityState?.disabled).toBe(true);

    // blast-powder already holds a lens -> Replace (enabled!)
    const blastBtn = w3View.getByTestId('lens-tray-apply-parry-trigger-blast-powder');
    expect(collectAllText(blastBtn).join(' ')).toContain('Replace');
    expect(blastBtn.props.accessibilityState?.disabled).toBe(false);

    // Post 3-10 Boss clear (2/2 cap): parry-trigger can socket onto flint-spark!
    const post310Save = makeSwapSave({
      stars: { '1-1': 3, '1-10': 3, '2-10': 3, '3-1': 2, '3-10': 1 },
      equippedSwapLenses: { [STARTER_SWAP_LENS_ID]: { weaponId: 'blast-powder' } },
    });
    const post310View = render(
      <SwapLensTray
        save={post310Save}
        beltWeaponIds={post310Save.charms}
        selectedLensId="lens:parry-trigger"
        onSelectLens={onSelectLens}
        onEquipLens={onEquipLens}
        onUnequipLens={onUnequipLens}
        context="armory"
      />
    );
    expect(collectAllText(post310View.getByTestId('armory-lens-slot-counter')).join(' ')).toContain('1/2');
    const flintSocketBtn = post310View.getByTestId('lens-tray-apply-parry-trigger-flint-spark');
    expect(collectAllText(flintSocketBtn).join(' ')).toContain('Socket');
    fireEvent.press(flintSocketBtn);
    expect(onEquipLens).toHaveBeenCalledWith('lens:parry-trigger', 'flint-spark');
  });

  it('renders Camp Armory SwapLensTray, belt Lens/Blueprint pips, Blueprints filter chip, and 1-tap belt socketing', () => {
    const bp = makeBlueprint('flint-spark', 'Parry Flint Blueprint', 'lens:parry-trigger');
    let currentSave = makeSwapSave({
      summitBlueprints: [bp],
      activeBlueprintId: bp.id,
      equippedSwapLenses: { [STARTER_SWAP_LENS_ID]: { weaponId: 'blast-powder' } },
    });

    const CampHarness = () => {
      const [save, setSave] = React.useState(currentSave);
      currentSave = save;
      return wrap(
        <Camp
          save={save}
          initialTab="armory"
          onChange={setSave}
          onEquipSwapLens={(lId, wId) => setSave(s => equipSwapLens(s, lId, wId))}
          onUnequipSwapLens={lId => setSave(s => unequipSwapLens(s, lId))}
          onToggleBlueprint={bId => setSave(s => toggleActiveBlueprint(s, bId))}
          onClose={jest.fn()}
        />
      );
    };

    const view = render(<CampHarness />);
    // SwapLensTray & both belt pips (slot 0 = blast-powder Lens pip, slot 1 = flint-spark Blueprint pip)
    expect(view.getByTestId('armory-swap-lens-tray')).toBeTruthy();
    expect(view.getByTestId('camp-slot-swap-pip-0')).toBeTruthy();
    expect(view.getByTestId('camp-slot-bp-pip-1')).toBeTruthy();

    // Blueprints filter chip appears when summitBlueprints > 0 and filters Armory down to Blueprint weapons
    fireEvent.press(view.getByTestId('camp-armory-filter-toggle'));
    const bpChip = view.getByTestId('camp-filter-blueprints');
    expect(bpChip).toBeTruthy();
    fireEvent.press(bpChip);
    expect(view.getByTestId('camp-armory-flint-spark')).toBeTruthy();
    expect(view.queryByTestId('camp-armory-blast-powder')).toBeNull();

    // Tap lens-card:cadence-3rd then tap compatible belt slot 2 (prismatic-ray) -> moves lens & opens WeaponExplainer with weapon-swap-diff!
    fireEvent.press(view.getByTestId('lens-card:cadence-3rd'));
    fireEvent.press(view.getByTestId('camp-slot-2'));
    expect(currentSave.equippedSwapLenses?.[STARTER_SWAP_LENS_ID]?.weaponId).toBe('prismatic-ray');
    expect(view.getByTestId('weapon-swap-diff')).toBeTruthy();
  });

  it('renders LevelPreview 3-2 starter Cadence Lens companion nudge and SwapLensTray', () => {
    const level32 = getLevel('3-2');
    const save32 = makeSwapSave({
      equippedSwapLenses: {},
    });

    const view = render(
      wrap(
        <LevelPreview
          level={level32}
          save={save32}
          initialTab="loadout"
          onClose={jest.fn()}
          onPlay={jest.fn()}
          onSelectFighter={jest.fn()}
          onSelectCharm={jest.fn()}
          onShowMechanic={jest.fn()}
        />
      )
    );

    expect(view.getByTestId('preview-swap-lens-tray')).toBeTruthy();
    const nudge = view.getByTestId('preview-swap-nudge');
    expect(nudge).toBeTruthy();

    // 1-tap on nudge selects lens:cadence-3rd and reveals live compatible weapon preview
    fireEvent.press(nudge);
    expect(view.getByTestId('lens-preview:cadence-3rd')).toBeTruthy();
  });

  it('shows count/scope summary, inline warm compatibility reason on dimmed belt weapon tap (Camp & LevelPreview), and capitalized Piñata diff', () => {
    const save = makeSwapSave({
      armory: ['blast-powder', 'pinata', 'field-stone', 'magnet', 'rally-horn'],
      charms: ['blast-powder', 'pinata', 'field-stone', 'magnet', 'rally-horn'],
      unlockedSwapLenses: ['lens:cadence-3rd', 'lens:parry-trigger'],
      equippedSwapLenses: {},
    });

    // 1) Camp: select Riposte Lens -> fits 3 of 5 belt weapons (blast-powder, pinata, rally-horn; not field-stone or magnet!)
    const CampHarness = () => {
      const [s, setS] = React.useState(save);
      return wrap(
        <Camp
          save={s}
          initialTab="armory"
          onChange={setS}
          onEquipSwapLens={(lId, wId) => setS(prev => equipSwapLens(prev, lId, wId))}
          onUnequipSwapLens={lId => setS(prev => unequipSwapLens(prev, lId))}
          onClose={jest.fn()}
        />
      );
    };
    const campView = render(<CampHarness />);
    fireEvent.press(campView.getByTestId('lens-card:parry-trigger'));
    const fitText = collectAllText(campView.getByTestId('lens-fit-summary')).join(' ');
    expect(fitText).toContain('Trigger on every Parry (2× power)');
    expect(fitText).toContain('Fits 3 of 5 belt weapons');

    // Piñata BEFORE diff starts with capital "Each match has a 25% chance..."
    const pinataCardText = collectAllText(campView.getByTestId('lens-target-parry-trigger-pinata')).join(' ');
    expect(pinataCardText).toContain('Each match has a 25% chance to hang a Sticky Piñata card on the board.');

    // Tapping dimmed passive weapon (slot 2 = field-stone) displays warm 1-sentence reason inline!
    fireEvent.press(campView.getByTestId('camp-slot-2'));
    const fieldNote = collectAllText(campView.getByTestId('lens-ineligible-note')).join(' ');
    expect(fieldNote).toContain('Field Stone is a passive bonus with no match trigger to swap');

    // Tapping dimmed trick weapon (slot 3 = magnet) updates the reason inline!
    fireEvent.press(campView.getByTestId('camp-slot-3'));
    const magnetNote = collectAllText(campView.getByTestId('lens-ineligible-note')).join(' ');
    expect(magnetNote).toContain('Marker uses its own board trick instead of a random trigger');

    // Dismissing clears the note
    fireEvent.press(campView.getByTestId('lens-ineligible-dismiss'));
    expect(campView.queryByTestId('lens-ineligible-note')).toBeNull();

    // 2) LevelPreview: tapping dimmed belt slot 2 (field-stone) shows the same inline compatibility note!
    const previewView = render(
      wrap(
        <LevelPreview
          level={getLevel('3-2')}
          save={save}
          initialTab="loadout"
          onClose={jest.fn()}
          onPlay={jest.fn()}
          onSelectFighter={jest.fn()}
          onSelectCharm={jest.fn()}
          onShowMechanic={jest.fn()}
        />
      )
    );
    fireEvent.press(previewView.getByTestId('lens-card:parry-trigger'));
    expect(collectAllText(previewView.getByTestId('lens-fit-summary')).join(' ')).toContain(
      'Fits 3 of 5 belt weapons'
    );
    fireEvent.press(previewView.getByTestId('preview-slot-2'));
    expect(collectAllText(previewView.getByTestId('lens-ineligible-note')).join(' ')).toContain(
      'Field Stone is a passive bonus with no match trigger to swap'
    );
  });
});
