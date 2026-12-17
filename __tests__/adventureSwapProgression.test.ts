/**
 * Adventure Mode World 3 Swap Lenses rollout, 12-Lens Boss/Challenge unlock table,
 * Field Guide lesson + hidden-path-safe Collection, UnlockReveal Beat 0 / Lens / Slot 2,
 * 1-4D Training Dummy support, and World 1-1-grade interactive Swap tutorial.
 */
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { LEVELS, PRACTICE_LEVELS, getLevel, isPathHidden } from '@/adventure/data/levels';
import { worldNumber } from '@/adventure/data/biomes';
import { CAMPAIGN_FEATURES, LENS_SLOT_2_UNLOCK_LEVEL_ID } from '@/adventure/data/features';
import { MECHANICS } from '@/adventure/data/mechanics';
import {
  lensSlotMilestoneHint,
  starRewards,
  unlockHint,
  unlockSource,
  unlockablesOf,
} from '@/adventure/data/rewards';
import {
  COACH_KEYS,
  applyLevelResult,
  createNewSave,
  equipSwapLens,
  reconcileUnlocks,
  swapLensSlotsOf,
  type Unlock,
} from '@/adventure/progress';
import { createRun } from '@/adventure/engine/run';
import {
  computeLiveGuidance,
  primedSwappedWeaponIds,
  resolvePracticeFeatures,
  swapLiveTutorialGuidance,
} from '@/adventure/coach';
import { STARTER_SWAP_LENS_ID, SWAP_LENSES, getSwapLens } from '@/adventure/swaps/catalog';
import { appliedSwapFromLens } from '@/adventure/swaps/resolve';
import { describeRewardUnlocks, describeUnlock, describeUnlockable } from '@/adventure/components/rewards';
import FieldGuide, { buildSwapLensGuideEntries } from '@/adventure/components/FieldGuide';
import UnlockReveal, { groupUnlockSteps } from '@/adventure/components/UnlockReveal';
import { AnchorsProvider, GearBelt } from '@/adventure/fx';
import { getArmoryWeapon } from '@/adventure/data/armory';
import { getSpotlightTour } from '@/spotlight/catalog';
import { pickRelevantCombatTour } from '@/spotlight/useCombatSpotlights';
import type { AdventureSave } from '@/adventure/types';

jest.mock('react-native-safe-area-context', () => {
  const ReactActual = require('react');
  const insets = { top: 0, bottom: 0, left: 0, right: 0 };
  return {
    SafeAreaInsetsContext: ReactActual.createContext(insets),
    useSafeAreaInsets: () => insets,
  };
});

jest.mock('@/audio', () => ({
  sfx: jest.fn(),
  band: {
    cue: jest.fn(),
    audition: jest.fn(),
    auditionEvolution: jest.fn(),
    fire: jest.fn(),
  },
}));

jest.mock('@/components/Icon', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  const MockIcon = ({ name }: { name: string }) =>
    ReactActual.createElement(View, { accessibilityLabel: `icon-${name}` });
  return { __esModule: true, default: MockIcon, Icon: MockIcon };
});

jest.mock('@/components/fighters', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  return {
    FighterAvatar: ({ testID, character }: { testID?: string; character: string }) =>
      ReactActual.createElement(View, { testID, accessibilityLabel: `fighter-avatar-${character}` }),
  };
});

jest.mock('@/components/enemies', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  return {
    EnemyAvatar: ({ testID, enemy }: { testID?: string; enemy?: { name?: string } }) =>
      ReactActual.createElement(View, { testID, accessibilityLabel: `enemy-avatar-${enemy?.name ?? 'foe'}` }),
  };
});

jest.mock('@/components/weapons', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  return {
    WeaponAvatar: ({ testID, weapon }: { testID?: string; weapon?: { name?: string } }) =>
      ReactActual.createElement(View, { testID, accessibilityLabel: `weapon-avatar-${weapon?.name ?? 'weapon'}` }),
  };
});

const EXPECTED_LENS_TABLE: readonly { levelId: string; star: 1 | 2 | 3; lensId: string }[] = [
  { levelId: '3-1', star: 1, lensId: 'lens:cadence-3rd' },
  { levelId: '3-2', star: 3, lensId: 'lens:evo-quicken' },
  { levelId: '3-3E', star: 2, lensId: 'lens:marked-trigger' },
  { levelId: '3-5', star: 3, lensId: 'lens:trait-orange' },
  { levelId: '3-8E', star: 3, lensId: 'lens:bolt-trigger' },
  { levelId: '3-10', star: 1, lensId: 'lens:parry-trigger' },
  { levelId: '4-2E', star: 3, lensId: 'lens:hurt-trigger' },
  { levelId: '4-3', star: 3, lensId: 'lens:evo-parry-bridge' },
  { levelId: '4-5E', star: 3, lensId: 'lens:heal-trigger' },
  { levelId: '4-7E', star: 3, lensId: 'lens:trait-bolt' },
  { levelId: '4-11', star: 1, lensId: 'lens:evo-one-rainbow' },
  { levelId: '5-1', star: 3, lensId: 'lens:trait-123' },
];

describe('12-Singleton Swap Lens Unlock Table (Worlds 3–5)', () => {
  it('assigns all 12 Swap Lenses to exact World 3–5 Boss & Challenge stars with zero duplicates', () => {
    const found: { levelId: string; star: number; lensId: string }[] = [];
    for (const level of LEVELS) {
      starRewards(level).forEach((reward, idx) => {
        if (reward.swapLens) {
          found.push({ levelId: level.id, star: idx + 1, lensId: reward.swapLens });
        }
      });
    }

    expect(found).toHaveLength(12);
    expect(new Set(found.map(f => f.lensId)).size).toBe(12);
    expect(new Set(found.map(f => f.lensId))).toEqual(new Set(SWAP_LENSES.map(l => l.id)));

    for (const entry of EXPECTED_LENS_TABLE) {
      const level = getLevel(entry.levelId);
      expect(worldNumber(level.biome)).toBeGreaterThanOrEqual(3);
      const rewards = starRewards(level);
      const bucketIdx = entry.star <= 2 ? 0 : 1;
      expect(rewards[bucketIdx]?.swapLens).toBe(entry.lensId);
      expect(unlockablesOf(rewards[bucketIdx])).toContainEqual({
        kind: 'swap_lens',
        id: entry.lensId,
      });
      expect(unlockSource({ kind: 'swap_lens', id: entry.lensId })).toEqual({
        via: entry.star <= 2 ? 'clear' : 'challenge',
        level,
      });
      const lens = getSwapLens(entry.lensId)!;
      expect(lens.unlockSourceLabel).toContain(entry.levelId);
      expect(lens.unlockSourceLabel).toContain(level.name);
    }
  });

  it('preserves 3-1 attr_shading and 3-2 charm_slots while unlocking Swaps + Cadence Lens on 3-1 and 2nd Lens Slot on 3-10', () => {
    expect(getLevel('3-1').introduces).toBe('attr_shading');
    expect(getLevel('3-2').introduces).toBe('charm_slots');
    expect(CAMPAIGN_FEATURES.swaps.clearLevel).toBe('3-1');
    expect(LENS_SLOT_2_UNLOCK_LEVEL_ID).toBe('3-10');

    const fresh = createNewSave();
    const after31 = applyLevelResult(fresh, getLevel('3-1'), 1, 0);
    expect(after31.save.swapsUnlocked).toBe(true);
    expect(after31.save.unlockedSwapLenses).toEqual([STARTER_SWAP_LENS_ID]);
    expect(swapLensSlotsOf(after31.save)).toBe(1);
    expect(after31.unlocks).toContainEqual({ kind: 'feature', feature: 'swaps', star: 1 });
    expect(after31.unlocks).toContainEqual({
      kind: 'swap_lens',
      id: STARTER_SWAP_LENS_ID,
      star: 1,
      firstLens: true,
    });

    const after310 = applyLevelResult(after31.save, getLevel('3-10'), 1, 0);
    expect(after310.save.unlockedSwapLenses).toContain('lens:parry-trigger');
    expect(swapLensSlotsOf(after310.save)).toBe(2);
    expect(after310.unlocks).toContainEqual({
      kind: 'swap_lens',
      id: 'lens:parry-trigger',
      star: 1,
      firstLens: false,
    });
    expect(after310.unlocks).toContainEqual({
      kind: 'lens_slot',
      slotNumber: 2,
      levelId: '3-10',
      star: 1,
    });
  });

  it('reconcileUnlocks backfills all earned World 3–5 Swap Lenses with zero double coins', () => {
    const legacySave: AdventureSave = {
      ...createNewSave(),
      coins: 250,
      lifetimeCoins: 1000,
      stars: {
        '3-1': 1,
        '3-2': 3,
        '3-3E': 2,
        '3-10': 1,
        '4-11': 1,
        '5-1': 3,
      },
      swapsUnlocked: false,
      unlockedSwapLenses: [],
    };
    const reconciled = reconcileUnlocks(legacySave);
    expect(reconciled.coins).toBe(250);
    expect(reconciled.swapsUnlocked).toBe(true);
    expect(swapLensSlotsOf(reconciled)).toBe(2);
    expect(reconciled.unlockedSwapLenses).toEqual(
      expect.arrayContaining([
        'lens:cadence-3rd',
        'lens:evo-quicken',
        'lens:marked-trigger',
        'lens:parry-trigger',
        'lens:evo-one-rainbow',
        'lens:trait-123',
      ])
    );

    // Existing save that already earned 3-2 ★★★, 3-5 ★★★, 4-3 ★★★ under the previous table
    // backfills the new main-path Lenses without dropping previously unlocked Lenses or double-paying coins!
    const existingRebalancedSave: AdventureSave = {
      ...createNewSave(),
      coins: 420,
      lifetimeCoins: 1500,
      stars: {
        '3-1': 1,
        '3-2': 3,
        '3-5': 3,
        '4-3': 3,
      },
      swapsUnlocked: true,
      unlockedSwapLenses: [
        'lens:cadence-3rd',
        'lens:marked-trigger',
        'lens:bolt-trigger',
        'lens:heal-trigger',
      ],
    };
    const backfilled = reconcileUnlocks(existingRebalancedSave);
    expect(backfilled.coins).toBe(420);
    expect(backfilled.lifetimeCoins).toBe(1500);
    expect(backfilled.unlockedSwapLenses).toEqual(
      expect.arrayContaining([
        'lens:cadence-3rd',
        'lens:marked-trigger',
        'lens:bolt-trigger',
        'lens:heal-trigger',
        'lens:evo-quicken',
        'lens:trait-orange',
        'lens:evo-parry-bridge',
      ])
    );
  });

  it('describes swap_lens and lens_slot rewards cleanly for previews, results, and reveals', () => {
    const star31 = starRewards(getLevel('3-1'))[0];
    const preview31 = describeRewardUnlocks(star31, createNewSave());
    const lensChip = preview31.find(d => d.kind === 'swap_lens');
    expect(lensChip).toBeDefined();
    expect(lensChip?.name).toBe('Cadence Lens');
    expect(lensChip?.secret).toBe('A Swap Lens');
    expect(lensChip?.icon).toBe('delapouite/metronome');
    expect(lensChip?.swapLens?.id).toBe('lens:cadence-3rd');

    const lensDesc = describeUnlockable({ kind: 'swap_lens', id: 'lens:parry-trigger' });
    expect(lensDesc.badge).toBe('TRIGGER SWAP LENS');
    expect(lensDesc.name).toBe('Riposte Lens');

    const slotDesc = describeUnlock({ kind: 'lens_slot', slotNumber: 2, levelId: '3-10', star: 1 });
    expect(slotDesc.headline).toBe('2nd Swap Lens Slot Unlocked!');
    expect(slotDesc.lensSlotNumber).toBe(2);
    expect(lensSlotMilestoneHint(1)).toContain('3-1');
    expect(lensSlotMilestoneHint(2)).toContain('3-10');
  });
});

describe('1-4D Training Dummy Swaps Support', () => {
  const dummy = PRACTICE_LEVELS.find(l => l.id === '1-4D')!;

  it('keeps swaps off before 3-1 and enables swaps on 1-4D once unlocked', () => {
    const earlySave = createNewSave();
    const earlyFlags = resolvePracticeFeatures(dummy, earlySave)!;
    expect(earlyFlags.has('swaps')).toBe(false);

    const w3Save = applyLevelResult(earlySave, getLevel('3-1'), 1, 0).save;
    const w3Flags = resolvePracticeFeatures(dummy, w3Save)!;
    expect(w3Flags.has('swaps')).toBe(true);
  });
});

describe('Field Guide Lesson & isPathHidden-Safe Swap Lens Collection', () => {
  it('defines a Mom-readable MECHANICS.weapon_swaps entry with zero banned jargon', () => {
    const mech = MECHANICS.weapon_swaps;
    expect(mech).toBeDefined();
    expect(mech.enables).toBe('swaps');
    expect(mech.icon).toBe('lorc/spectacle-lenses');
    expect(mech.lessons).toHaveLength(2);

    const fullCopy = [
      mech.title,
      mech.tagline,
      mech.coach ?? '',
      ...mech.body,
      ...(mech.lessons ?? []).flatMap(l => [l.title, ...l.body]),
    ].join(' ');
    expect(fullCopy).toContain('20% chance per match');
    expect(fullCopy).toContain('Every 3rd match');
    expect(fullCopy).toContain('2× Power');
    expect(fullCopy).toContain('Trophy Blueprint');
    expect(fullCopy).not.toMatch(/\b(compound|compounding|diffCount|perm|mult|dmg|evo)\b/i);
  });

  it('hides secret Elite Lens names until their branch opens and reveals them once discovered', () => {
    // Cleared 3-1 only: all W3/W4 Elite branches (3-3E, 3-8E, 4-2E, 4-5E, 4-7E) are still hidden!
    const w3StartSave: AdventureSave = {
      ...createNewSave(),
      stars: { '3-1': 1 },
      swapsUnlocked: true,
      unlockedSwapLenses: ['lens:cadence-3rd'],
    };

    const entries = buildSwapLensGuideEntries(w3StartSave);
    expect(entries).toHaveLength(12);

    const cadence = entries.find(e => e.lens.id === 'lens:cadence-3rd')!;
    expect(cadence.owned).toBe(true);
    expect(cadence.unlockHintText).toBeNull();

    // Main-path locked lens names its level openly (3-2 now unlocks Quicken Lens!)
    const quicken = entries.find(e => e.lens.id === 'lens:evo-quicken')!;
    expect(quicken.owned).toBe(false);
    expect(quicken.unlockHintText).toContain('3-2 Sabotage!');

    const emberHue = entries.find(e => e.lens.id === 'lens:trait-orange')!;
    expect(emberHue.owned).toBe(false);
    expect(emberHue.unlockHintText).toContain('3-5 Dam Breaker');

    const duelist = entries.find(e => e.lens.id === 'lens:evo-parry-bridge')!;
    expect(duelist.owned).toBe(false);
    expect(duelist.unlockHintText).toContain('4-3 Circling');

    // Secret Elite-path lenses MUST NOT leak hidden Elite names
    const secretElites = [
      { lensId: 'lens:marked-trigger', levelId: '3-3E', secretName: 'Detonator Bay', world: 3 },
      { lensId: 'lens:bolt-trigger', levelId: '3-8E', secretName: 'The Deep', world: 3 },
      { lensId: 'lens:hurt-trigger', levelId: '4-2E', secretName: 'Slam Arena', world: 4 },
      { lensId: 'lens:heal-trigger', levelId: '4-5E', secretName: 'Sentinel Ruins', world: 4 },
      { lensId: 'lens:trait-bolt', levelId: '4-7E', secretName: "Hoarder's Vault", world: 4 },
    ];
    for (const s of secretElites) {
      expect(isPathHidden(getLevel(s.levelId), w3StartSave)).toBe(true);
      const hint = unlockHint({ kind: 'swap_lens', id: s.lensId }, w3StartSave);
      expect(hint).toBe(`Hidden on a secret path in World ${s.world}`);
      expect(hint).not.toContain(s.secretName);
    }

    // Rendered FieldGuide displays owned Cadence Lens and hides locked Elite names
    const { getByTestId, queryByText } = render(
      React.createElement(FieldGuide, { save: w3StartSave, onClose: jest.fn() })
    );
    expect(getByTestId('guide-swap-lenses')).toBeTruthy();
    expect(getByTestId('guide-lens-lens:cadence-3rd')).toBeTruthy();
    expect(queryByText(/Detonator Bay/i)).toBeNull();
    expect(queryByText(/Slam Arena/i)).toBeNull();
    expect(getByTestId('guide-lens-hint-lens:marked-trigger').props.children).toBe(
      'Hidden on a secret path in World 3'
    );

    // Once 3-3 is cleared and its branch challenge is completed, 3-3E is revealed and its hint names Detonator Bay
    const level33E = getLevel('3-3E');
    const opened33ESave: AdventureSave = {
      ...w3StartSave,
      stars: { ...w3StartSave.stars, '3-3': 2 },
      clearedLevels: [...(w3StartSave.clearedLevels ?? []), '3-3'],
      completedChallenges: {
        ...(w3StartSave.completedChallenges ?? {}),
        ...(level33E.unlockChallengeId ? { '3-3': [level33E.unlockChallengeId] } : {}),
      },
    };
    expect(isPathHidden(level33E, opened33ESave)).toBe(false);
    expect(unlockHint({ kind: 'swap_lens', id: 'lens:marked-trigger' }, opened33ESave)).toContain(
      `3-3E ${level33E.name}`
    );
  });
});

describe('UnlockReveal Dramatic Swap Flows (Beat 0, Individual Lens, 2nd Lens Slot)', () => {
  it('merges 3-1 swaps feature + starter Cadence Lens into Beat 0 with Try Swaps Now! CTA', () => {
    const unlocks: Unlock[] = [
      { kind: 'swap_lens', id: STARTER_SWAP_LENS_ID, star: 1, firstLens: true },
      { kind: 'feature', feature: 'swaps', star: 1 },
    ];
    const grouped = groupUnlockSteps(unlocks);
    expect(grouped).toHaveLength(1);
    expect(grouped[0]).toEqual({ kind: 'single', unlock: { kind: 'feature', feature: 'swaps', star: 1 } });

    const onOpenFeature = jest.fn();
    const onDone = jest.fn();
    const save: AdventureSave = {
      ...createNewSave(),
      stars: { '3-1': 1 },
      swapsUnlocked: true,
      unlockedSwapLenses: [STARTER_SWAP_LENS_ID],
    };

    const { getByTestId, getByText } = render(
      React.createElement(UnlockReveal, {
        unlocks,
        save,
        onUseFighter: jest.fn(),
        onEquipCharm: jest.fn(),
        onOpenFeature,
        onDone,
      })
    );
    // Double-tap Reveal to snap past animation immediately
    fireEvent.press(getByTestId('unlock-reveal'));
    fireEvent.press(getByTestId('unlock-reveal'));

    expect(getByTestId('unlock-swaps-beat0')).toBeTruthy();
    expect(getByTestId('unlock-starter-lens')).toBeTruthy();
    expect(getByText('20% chance per match')).toBeTruthy();
    expect(getByText('Every 3rd match')).toBeTruthy();
    expect(getByText('Try Swaps Now!')).toBeTruthy();

    fireEvent.press(getByTestId('unlock-primary'));
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(onOpenFeature).toHaveBeenCalledWith('swaps');
  });

  it('renders individual swap_lens reveal with Before -> After diff and compatible hint', () => {
    const onOpenArmory = jest.fn();
    const onDone = jest.fn();
    const unlocks: Unlock[] = [
      { kind: 'swap_lens', id: 'lens:marked-trigger', star: 3, firstLens: false },
    ];
    const save: AdventureSave = {
      ...createNewSave(),
      stars: { '3-1': 1, '3-2': 3 },
      swapsUnlocked: true,
      unlockedSwapLenses: ['lens:cadence-3rd', 'lens:marked-trigger'],
    };

    const { getByTestId, getByText } = render(
      React.createElement(UnlockReveal, {
        unlocks,
        save,
        onUseFighter: jest.fn(),
        onEquipCharm: jest.fn(),
        onOpenArmory,
        onDone,
      })
    );
    fireEvent.press(getByTestId('unlock-reveal'));
    fireEvent.press(getByTestId('unlock-reveal'));

    const lens = getSwapLens('lens:marked-trigger')!;
    expect(getByTestId('unlock-swap-lens-card')).toBeTruthy();
    expect(getByTestId('unlock-swap-lens-diff')).toBeTruthy();
    expect(getByText(lens.exampleBefore)).toBeTruthy();
    expect(getByText(lens.exampleAfter)).toBeTruthy();
    expect(getByText('Try Lens in Armory')).toBeTruthy();

    fireEvent.press(getByTestId('unlock-primary'));
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(onOpenArmory).toHaveBeenCalledTimes(1);
  });

  it('renders 2nd Swap Lens Slot expansion reveal after 3-10 Boss clear', () => {
    const onOpenArmory = jest.fn();
    const onDone = jest.fn();
    const unlocks: Unlock[] = [{ kind: 'lens_slot', slotNumber: 2, levelId: '3-10', star: 1 }];
    const save: AdventureSave = {
      ...createNewSave(),
      stars: { '3-1': 1, '3-10': 1 },
      swapsUnlocked: true,
      unlockedSwapLenses: ['lens:cadence-3rd', 'lens:parry-trigger'],
    };

    const { getByTestId, getByText } = render(
      React.createElement(UnlockReveal, {
        unlocks,
        save,
        onUseFighter: jest.fn(),
        onEquipCharm: jest.fn(),
        onOpenArmory,
        onDone,
      })
    );
    fireEvent.press(getByTestId('unlock-reveal'));
    fireEvent.press(getByTestId('unlock-reveal'));

    expect(getByTestId('unlock-lens-slot-card')).toBeTruthy();
    expect(getByTestId('unlock-lens-slot-strip-2')).toBeTruthy();
    expect(getByText('2nd Swap Lens Slot Unlocked!')).toBeTruthy();
    expect(getByText('Equip a 2nd Lens')).toBeTruthy();

    fireEvent.press(getByTestId('unlock-primary'));
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(onOpenArmory).toHaveBeenCalledTimes(1);
  });
});

describe('World 3 Interactive Swap Tutorial — Phase A Spotlights & Phase B Live Combat Beats', () => {
  it('registers adv_swap_lenses_intro and combat_swap_triggered with coordinated targets', () => {
    const intro = getSpotlightTour('adv_swap_lenses_intro');
    expect(intro).toBeDefined();
    expect(intro?.speakerPosition).toBe('menu-bottom-right');
    expect(intro?.modes).toContain('adventure');
    const targets = intro!.steps.map(s => s.targetId);
    expect(targets).toEqual([
      'armory:lens-tray',
      'preview:lens-tray',
      'lens-card:cadence-3rd',
      'belt-slot:first-swap-eligible',
      'weapon-swap-diff',
    ]);
    expect(intro!.steps.find(s => s.targetId === 'lens-card:cadence-3rd')?.interaction).toBe('tap-target');
    expect(intro!.steps.find(s => s.targetId === 'belt-slot:first-swap-eligible')?.interaction).toBe('tap-target');
    expect(intro!.steps.find(s => s.targetId === 'weapon-swap-diff')?.body).toContain('3-2 Sabotage!');

    const combat = getSpotlightTour('combat_swap_triggered');
    expect(combat).toBeDefined();
    expect(combat?.speakerPosition).toBe('combat-top-left');
    expect(combat?.priority).toBe(94);
    expect(combat?.steps[0].targetId).toBe('combat:weapon-swapped');
    expect(combat?.steps[0].title).toBe('Swap Trigger Fired!');
    expect(combat?.steps[0].body).toContain('12 Swap Lenses');
    expect(pickRelevantCombatTour({ hasSwappedWeapon: true })).toBe('combat_swap_triggered');
    expect(COACH_KEYS.swapFirstTrigger).toBe('swap_first_trigger');
  });

  it('delivers dynamic Beat 1 (Match 0) and Beat 2 (1 Step Away) guidance in coach.ts and goes silent once mastered', () => {
    let save: AdventureSave = {
      ...createNewSave(),
      armory: ['blast-powder'],
      charms: ['blast-powder'],
      stars: { '3-1': 1 },
      swapsUnlocked: true,
      unlockedSwapLenses: ['lens:cadence-3rd', 'lens:parry-trigger'],
    };
    save = equipSwapLens(save, 'lens:cadence-3rd', 'blast-powder');

    // Match 0 on 3-2: Beat 1 names Cadence Lens & Blast Powder dynamically
    const run32 = createRun(getLevel('3-2'), save, { seed: 302 });
    const beat1 = computeLiveGuidance(run32, { seenIntro: false, seenSwapFirstTrigger: false });
    expect(beat1).not.toBeNull();
    expect(beat1?.kind).toBe('opening');
    expect(beat1?.message).toContain('Cadence Lens');
    expect(beat1?.message).toContain('Blast Powder');
    expect(beat1?.message).toContain('3 matches');

    // Match 1 of 3: not primed yet
    const match1Run = { ...run32, matches: 1, manualMatches: 1 };
    expect(primedSwappedWeaponIds(match1Run).size).toBe(0);
    expect(swapLiveTutorialGuidance(match1Run, { seenSwapFirstTrigger: false })).toBeNull();

    // Match 2 of 3: Beat 2 fires with anticipation mood AND primes Blast Powder badge!
    const match2Run = { ...run32, matches: 2, manualMatches: 2 };
    expect(primedSwappedWeaponIds(match2Run).has('blast-powder')).toBe(true);
    const beat2 = computeLiveGuidance(match2Run, { seenIntro: true, seenSwapFirstTrigger: false });
    expect(beat2).not.toBeNull();
    expect(beat2?.mood).toBe('anticipation');
    expect(beat2?.message).toContain('1 more match');
    expect(beat2?.message).toContain('Blast Powder');

    // After COACH_KEYS.swapFirstTrigger is seen, tutorial guidance stays silent
    expect(swapLiveTutorialGuidance(run32, { seenSwapFirstTrigger: true })).toBeNull();
    expect(swapLiveTutorialGuidance(match2Run, { seenSwapFirstTrigger: true })).toBeNull();

    // Adapts dynamically to another Lens (Riposte Lens on Blast Powder during Parry windup)
    const riposteSwap = appliedSwapFromLens(getSwapLens('lens:parry-trigger')!, 'blast-powder');
    const riposteRun = { ...run32, weaponSwaps: [riposteSwap] };
    const riposteBeat1 = swapLiveTutorialGuidance(riposteRun, { seenSwapFirstTrigger: false });
    expect(riposteBeat1?.message).toContain('Riposte Lens');
    expect(riposteBeat1?.message).toContain('Parry');

    const riposteWindup = {
      ...riposteRun,
      matches: 1,
      parry: riposteRun.parry ? { ...riposteRun.parry, phase: 'windup' as const } : null,
    };
    if (riposteWindup.parry) {
      expect(primedSwappedWeaponIds(riposteWindup).has('blast-powder')).toBe(true);
      const riposteBeat2 = swapLiveTutorialGuidance(riposteWindup, { seenSwapFirstTrigger: false });
      expect(riposteBeat2?.mood).toBe('anticipation');
      expect(riposteBeat2?.message).toContain('Parry now');
    }

    // Also works on 1-4D Training Dummy so players practicing their first Lens get live beats!
    const dummy = PRACTICE_LEVELS.find(l => l.id === '1-4D')!;
    const dummyRun = createRun(dummy, save, {
      seed: 14,
      features: resolvePracticeFeatures(dummy, save),
    });
    const dummyBeat1 = computeLiveGuidance(dummyRun, { seenIntro: false, seenSwapFirstTrigger: false });
    expect(dummyBeat1?.message).toContain('Cadence Lens');
    expect(dummyBeat1?.message).toContain('Blast Powder');
  });

  it('renders subtle teal Lens and gold Blueprint swap pips on GearBelt weapon slots', () => {
    const blast = getArmoryWeapon('blast-powder')!;
    const flint = getArmoryWeapon('flint-spark')!;
    const swapBadges = new Map([
      ['blast-powder', { source: 'lens' as const, primed: true }],
      ['flint-spark', { source: 'blueprint' as const, primed: false }],
    ]);
    const { getByTestId, queryByTestId } = render(
      React.createElement(
        AnchorsProvider,
        null,
        React.createElement(GearBelt, {
          weapons: [blast, flint],
          swapBadges,
          width: 360,
          effects: false,
          reduced: true,
          onInspect: jest.fn(),
        })
      )
    );
    expect(getByTestId('belt-swap-pip-blast-powder')).toBeTruthy();
    expect(getByTestId('belt-swap-pip-flint-spark')).toBeTruthy();
    expect(queryByTestId('belt-swap-pip-pinata')).toBeNull();
  });
});
