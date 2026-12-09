/**
 * Phase-B Onboarding, Progression, Spotlights & Copy regression test suite (`#93`).
 * Covers every assigned P0/P1/P2 item across `#82`, `#83`, and `#86`.
 */
import React from 'react';
import fs from 'fs';
import path from 'path';
import { act, fireEvent, render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import AdventureMode from '@/adventure/AdventureMode';
import AdventureMap from '@/adventure/components/AdventureMap';
import Camp from '@/adventure/components/Camp';
import DefeatOverlay from '@/adventure/components/DefeatOverlay';
import LevelPreview from '@/adventure/components/LevelPreview';
import SkillTree from '@/adventure/components/SkillTree';
import UnlockReveal, { groupUnlockSteps } from '@/adventure/components/UnlockReveal';
import FieldGuide from '@/adventure/components/FieldGuide';
import BountyBoard from '@/adventure/components/BountyBoard';
import { WeaponEvolutionChip, WeaponEvolutionRow, ShadingSurgeNotice, HazardNotices } from '@/adventure/components/SharedCards';
import { loadAdventureSave } from '@/adventure/save';
import WeaponDemoClip from '@/adventure/components/WeaponDemoClip';
import StoryIntro from '@/adventure/components/StoryIntro';
import StoryEndingModal from '@/adventure/components/StoryEndingModal';
import {
  applyLevelResult,
  buyNode,
  canBuyNode,
  COACH_KEYS,
  createMaxedSave,
  createNewSave,
  createSaveBefore,
  hasUnspentStars,
  isSkillTreeKnown,
  reconcileUnlocks,
  STARTER_EVOLUTION_ID,
} from '@/adventure/progress';
import { getLevel, isPathHidden } from '@/adventure/data/levels';
import { MECHANICS } from '@/adventure/data/mechanics';
import { ACTIVE_TREE_CAP, skillTreeOf } from '@/adventure/data/skillTrees';
import { WEAPON_EVOLUTIONS } from '@/adventure/data/evolutions';
import { getArmoryWeapon } from '@/adventure/data/armory';
import { WEAPON_GUIDE } from '@/adventure/data/weaponGuide';
import { ADVENTURE_WEAPONS } from '@/adventure/data/adventureWeapons';
import { WEAPON_ROLES } from '@/adventure/data/weaponRoles';
import { SYNERGY_ATTR_META } from '@/adventure/data/synergy';
import { UPGRADES } from '@/adventure/data/upgrades';
import { STORY } from '@/adventure/data/story';
import { weaponStatLines } from '@/adventure/data/weaponStats';
import {
  companionMapGreeting,
  computeLiveGuidance,
  diagnoseResultTip,
  parryOnboardingCallout,
} from '@/adventure/coach';
import { buildAdaptiveEvolutionMechanic, lessonsDueBefore } from '@/adventure/lessons';
import { createRun } from '@/adventure/engine/run';
import { resolveParrySpec } from '@/adventure/data/parry';
import { SPOTLIGHT_CATALOG } from '@/spotlight/catalog';
import * as SpotlightContextModule from '@/spotlight/SpotlightContext';
import type { SpotlightContextValue } from '@/spotlight/SpotlightContext';
import { specialBonusKindOfCard, specialBonusTourIdForKind } from '@/spotlight/useCombatSpotlights';
import { createSunnyGecko } from '@/utils/enemies/tier1/sunnyGecko';
import { createGoldenMole } from '@/utils/enemies/tier1/goldenMole';
import { createNightOwl } from '@/utils/enemies/tier1/nightOwl';
import { createWildGoose } from '@/utils/enemies/tier1/wildGoose';
import { createOneEyedTerror } from '@/utils/enemies/tier3/oneEyedTerror';
import { createAncientDragon } from '@/utils/enemies/tier4/ancientDragon';
import type { AdventureSave, RunState } from '@/adventure/types';

const mockKvStore = new Map<string, string>();
jest.mock('@/utils/storage', () => ({
  storage: {
    getString: (key: string) => mockKvStore.get(key),
    set: (key: string, val: string) => { mockKvStore.set(key, val); },
    remove: (key: string) => { mockKvStore.delete(key); },
  },
  MusicStorage: { hasValue: () => false, get: () => true, set: () => undefined, subscribe: () => () => undefined },
  SoundStorage: { get: () => true, subscribe: () => () => undefined },
  WardrobeStorage: {
    unlockAssets: jest.fn(() => []),
    get: jest.fn(() => ({ unlocked: [], equipped: {}, notified: [] })),
    subscribe: jest.fn(() => () => undefined),
  },
}));

jest.mock('@/audio', () => {
  const band = new Proxy(
    { inFight: false, gridMs: 62.5 } as Record<string, unknown>,
    {
      get(target, key: string) {
        if (key in target) return target[key];
        if (key === 'playCutInEvolve' || key === 'playWeaponPickReelStop') return undefined;
        return () => undefined;
      },
    }
  );
  return {
    sfx: jest.fn(),
    music: band,
    band,
    setMusicEnabled: () => undefined,
    setSfxOverride: () => undefined,
    isAudioMuted: () => false,
    setAudioMuted: () => undefined,
  };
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

jest.mock('@/components/Icon', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  const MockIcon = ({ name }: { name: string }) =>
    ReactActual.createElement(View, { accessibilityLabel: `icon-${name}` });
  return { __esModule: true, default: MockIcon, Icon: MockIcon };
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
  frame: { x: 0, y: 0, width: 375, height: 667 },
  insets: { top: 20, left: 0, right: 0, bottom: 20 },
};
const wrap = (node: React.ReactElement) => <SafeAreaProvider initialMetrics={INSETS}>{node}</SafeAreaProvider>;

const collectAllText = (node: unknown): string => {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (!node || typeof node !== 'object') return '';
  const n = node as { children?: unknown[] };
  return (n.children ?? []).map(collectAllText).join(' ');
};

describe('Phase-B Onboarding: DefeatOverlay pre-1-3 gates & conditional copy', () => {
  it('hides Camp, Map, quick-action, and hidden purse coins pre-1-3, renames Out of Matches, and builds conditional Tailwind copy', () => {
    const lvl12 = getLevel('1-2');
    const savePre13: AdventureSave = {
      ...createSaveBefore('1-2'),
      coinsUnlocked: false,
      consecutiveLosses: { '1-2': 2 },
    };
    const run12: RunState = {
      ...createRun(lvl12, savePre13, { seed: 12 }),
      status: 'lost',
      endReason: null,
      movesLeft: 0,
      hearts: 2,
      foeHp: 12,
      foeMaxHp: 42,
      matches: 6,
    };
    const res = applyLevelResult(savePre13, lvl12, 0, 0, run12);
    const onMap = jest.fn();

    const view = render(
      wrap(
        <DefeatOverlay
          level={lvl12}
          run={run12}
          result={res}
          onRetry={jest.fn()}
          onFullBreakdown={jest.fn()}
          onCamp={jest.fn()}
          onMap={onMap}
          onToggleTailwind={jest.fn()}
        />
      )
    );

    const text = collectAllText(view.toJSON());
    expect(text).toContain('OUT OF MATCHES');
    expect(text).not.toContain('OUT OF MOVES');
    expect(view.queryByTestId('defeat-camp')).toBeNull();
    expect(view.queryByTestId('defeat-map')).toBeNull();
    expect(view.queryByTestId('defeat-quick-action')).toBeNull();
    expect(view.queryByTestId('defeat-hidden-purse')).toBeNull();
    // 1-2 has moves & hearts, NO timer and NO parry -> Tailwind copy must omit extra time & slower enemy attacks
    expect(text).toContain('+2 Hearts');
    expect(text).toContain('+20% extra matches');
    expect(text).not.toMatch(/extra time/i);
    expect(text).not.toMatch(/slower enemy attacks/i);
    view.unmount();

    // Post-1-3 (map & camp open) exposes Camp and Map buttons cleanly
    const post13Save: AdventureSave = {
      ...createSaveBefore('1-6'),
      coinsUnlocked: true,
      consecutiveLosses: { '1-6': 2 },
    };
    const lvl16 = getLevel('1-6');
    const run16: RunState = {
      ...createRun(lvl16, post13Save, { seed: 16 }),
      status: 'lost',
      endReason: 'hearts',
      hearts: 0,
      foeHp: 40,
      foeMaxHp: 160,
    };
    const res16 = applyLevelResult(post13Save, lvl16, 0, 0, run16);
    const view16 = render(
      wrap(
        <DefeatOverlay
          level={lvl16}
          run={run16}
          result={res16}
          onRetry={jest.fn()}
          onFullBreakdown={jest.fn()}
          onCamp={jest.fn()}
          onMap={onMap}
          onToggleTailwind={jest.fn()}
        />
      )
    );
    expect(view16.getByTestId('defeat-camp')).toBeTruthy();
    expect(view16.getByTestId('defeat-map')).toBeTruthy();
    // 1-6 has Parry -> Tailwind copy includes slower enemy attacks
    expect(collectAllText(view16.toJSON())).toMatch(/slower enemy attacks/i);
    view16.unmount();
  });
});

describe('Phase-B Onboarding: LevelPreview 1-4 callout, Golden Key pill, Loadout tab & Practice gate', () => {
  it('defers Weapon Belt lesson on 1-4 (<4 weapons), shows Gecko Face-Down callout + Golden Key pill, and exposes Loadout tab when an unequipped weapon fits a free slot', () => {
    const lvl14 = getLevel('1-4');
    const save14: AdventureSave = {
      ...createSaveBefore('1-4'),
      armory: ['blast-powder', 'pinata', 'snowball'],
      charms: ['blast-powder', 'pinata'], // 1 unequipped weapon with a free 3rd slot!
    };
    const view = render(
      wrap(
        <LevelPreview
          level={lvl14}
          save={save14}
          onClose={jest.fn()}
          onPlay={jest.fn()}
          onSelectFighter={jest.fn()}
          onSelectCharm={jest.fn()}
          onShowMechanic={jest.fn()}
        />
      )
    );
    expect(view.getByTestId('preview-lesson')).toBeTruthy();
    expect(view.getByTestId('preview-gecko-callout')).toBeTruthy();
    expect(view.getByTestId('preview-key-reward-pill')).toBeTruthy();
    // Weapon Belt NEW RULE is deferred when armory.length < 4
    expect(view.queryByText('NEW RULE')).toBeNull();
    // Loadout tab IS visible because armory.length (3) > charms.length (2) && charms.length < slots (3)
    expect(view.getByTestId('preview-tab-loadout')).toBeTruthy();
    view.unmount();
  });

  it('gates Practice (1-4D) in AdventureMode on clearing 1-4 (both LevelPreview and Camp)', () => {
    mockKvStore.clear();
    const savePre14: AdventureSave = {
      ...createSaveBefore('1-4'),
    };
    const viewPre = render(wrap(<AdventureMode initialSave={savePre14} coldOpen={false} onExit={jest.fn()} />));
    fireEvent.press(viewPre.getByTestId('map-node-1-4'));
    expect(viewPre.queryByTestId('preview-test-loadout')).toBeNull();
    fireEvent.press(viewPre.getByTestId('preview-close'));
    fireEvent.press(viewPre.getByTestId('map-dock-camp'));
    expect(viewPre.queryByTestId('camp-test-loadout')).toBeNull();
    viewPre.unmount();

    const savePost14: AdventureSave = {
      ...createSaveBefore('1-5'),
    };
    const viewPost = render(wrap(<AdventureMode initialSave={savePost14} coldOpen={false} onExit={jest.fn()} />));
    fireEvent.press(viewPost.getByTestId('map-node-1-5'));
    expect(viewPost.getByTestId('preview-test-loadout')).toBeTruthy();
    viewPost.unmount();
  });
});

describe('Phase-B Onboarding: UnlockReveal & SharedCards fixes', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });
  afterEach(() => {
    act(() => {
      jest.clearAllTimers();
    });
    jest.useRealTimers();
  });

  it('hides Claim All & Armory tease on 1-1, avoids nested button once revealed, routes 1-3 Workshop to Explore the Map, and matches groupUnlockSteps count', () => {
    const save11 = createNewSave();
    const unlocks11 = [
      { kind: 'weapon' as const, id: 'blast-powder', star: 1, firstWeapon: true },
      { kind: 'weapon' as const, id: 'pinata', star: 1, firstWeapon: false },
    ];
    expect(groupUnlockSteps(unlocks11)).toHaveLength(2);

    const view11 = render(
      wrap(
        <UnlockReveal
          unlocks={unlocks11}
          save={save11}
          onUseFighter={jest.fn()}
          onEquipCharm={jest.fn()}
          onDone={jest.fn()}
        />
      )
    );
    expect(view11.queryByTestId('unlock-claim-all')).toBeNull();
    expect(collectAllText(view11.toJSON())).not.toMatch(/Armory/i);

    // Reveal the card and confirm no nested accessibilityRole="button" inside another button
    fireEvent.press(view11.getByTestId('unlock-reveal'));
    act(() => {
      jest.advanceTimersByTime(400);
    });
    const hasNestedButtons = (node: unknown, insideButton = false): boolean => {
      if (!node || typeof node !== 'object') return false;
      const el = node as { props?: { accessibilityRole?: string }; children?: unknown[] };
      const isBtn = el.props?.accessibilityRole === 'button';
      if (insideButton && isBtn) return true;
      return (el.children ?? []).some(child => hasNestedButtons(child, insideButton || isBtn));
    };
    expect(hasNestedButtons(view11.toJSON())).toBe(false);
    view11.unmount();

    // 1-3 Workshop unlock CTA says "Explore the Map"
    const onOpenFeature = jest.fn();
    const view13 = render(
      wrap(
        <UnlockReveal
          unlocks={[{ kind: 'feature', feature: 'workshop', star: 1 }]}
          save={createSaveBefore('1-4')}
          onUseFighter={jest.fn()}
          onEquipCharm={jest.fn()}
          onOpenFeature={onOpenFeature}
          onDone={jest.fn()}
        />
      )
    );
    fireEvent.press(view13.getByTestId('unlock-reveal'));
    act(() => {
      jest.advanceTimersByTime(400);
    });
    expect(view13.getByText('Explore the Map')).toBeTruthy();
    fireEvent.press(view13.getByTestId('unlock-primary'));
    act(() => {
      jest.advanceTimersByTime(400);
    });
    expect(onOpenFeature).toHaveBeenCalledWith('workshop');
    view13.unmount();
  });

  it('shows ∞ Permanent / One-Shot lifecycle pills (zero stale 18s) on SharedCards', () => {
    const permanentEvo = WEAPON_EVOLUTIONS.find(e => !e.oneShot)!;
    const oneShotEvo = WEAPON_EVOLUTIONS.find(e => e.oneShot)!;
    const permWeapon = getArmoryWeapon(permanentEvo.weaponId)!;
    const oneShotWeapon = getArmoryWeapon(oneShotEvo.weaponId)!;

    const chipPerm = render(<WeaponEvolutionChip weapon={permWeapon} evolution={permanentEvo} />);
    expect(collectAllText(chipPerm.toJSON())).toContain('∞ Permanent');
    expect(collectAllText(chipPerm.toJSON())).not.toMatch(/\b\d+s\b/);
    chipPerm.unmount();

    const rowOneShot = render(<WeaponEvolutionRow weapon={oneShotWeapon} evolution={oneShotEvo} />);
    expect(collectAllText(rowOneShot.toJSON())).toContain('One-Shot');
    expect(collectAllText(rowOneShot.toJSON())).not.toMatch(/\b\d+s\b/);
    rowOneShot.unmount();

    const surge = render(<ShadingSurgeNotice />);
    // Compact 1-line collapsed row by default; tapping expands plain-English details using "every Match"
    const collapsedText = collectAllText(surge.toJSON());
    expect(collapsedText).toContain('Shading Surge');
    expect(collapsedText).toContain('+12 · ×1.8');
    fireEvent.press(surge.getByTestId('preview-shading-surge'));
    const surgeText = collectAllText(surge.toJSON());
    expect(surgeText).toContain('every Match');
    expect(surgeText).not.toMatch(/\bSet\b/);
    surge.unmount();

    // HazardNotices collapses Time Bombs & Snares to 1-line rows and reveals details on tap
    const haz = render(<HazardNotices hazards={{ timeBombs: { every: 7, seconds: 20 }, snares: { every: 5 } }} />);
    expect(haz.queryByText(/Match ticking cards before 0s/)).toBeNull();
    expect(haz.queryByText(/Avoid snared cards/)).toBeNull();
    fireEvent.press(haz.getByText('Time Bombs'));
    expect(haz.getByText(/Match ticking cards before 0s/)).toBeTruthy();
    fireEvent.press(haz.getByText('Snares'));
    expect(haz.getByText(/Avoid snared cards/)).toBeTruthy();
    haz.unmount();
  });

  it('Pre-battle Briefing overhaul: eliminates duplicate threat/surge boxes, fixes stuck NEW parry on W4-5, and renders progressive LessonCard', () => {
    const noop = jest.fn();
    const baseProps = {
      onClose: noop,
      onPlay: noop,
      onSelectFighter: noop,
      onSelectCharm: noop,
      onShowMechanic: noop,
    };

    // 1. World 4 Boss (4-11 Ancient Dragon) on veteran save WITHOUT counter_parry in seenMechanics:
    //    - NEW Ancient Dragon renders inline icon chips (not duplicated Foe Passive box!)
    //    - Prismatic Inferno does NOT get stuck with a NEW badge and stays collapsed by default
    //    - Shading Surge renders collapsed 1-line row; noisy "Higher stars earn all rewards" is gone
    const save411 = createSaveBefore('4-11');
    expect(save411.seenMechanics).not.toContain('counter_parry');
    const view411 = render(wrap(<LevelPreview {...baseProps} level={getLevel('4-11')} save={save411} />));
    expect(view411.getByTestId('preview-lesson-new-tag')).toHaveTextContent('NEW');
    expect(view411.getByText('2 Armored (3 hits)')).toBeTruthy();
    expect(view411.getByText('+35% clock')).toBeTruthy();
    expect(view411.getByText('×2 damage')).toBeTruthy();
    expect(view411.queryByText(/Foe Passive:/i)).toBeNull();
    expect(view411.queryByTestId('parry-new-badge')).toBeNull();
    expect(view411.queryByText(/Higher stars earn all rewards/i)).toBeNull();
    expect(view411.getByTestId('preview-shading-surge')).toBeTruthy();
    expect(view411.queryByText(/Card shading \(solid, striped, or open\)/i)).toBeNull();
    view411.unmount();

    // 2. Revisiting 4-11 (dragon seen) collapses LessonCard to whisper-quiet "Guide ›" strip
    const save411Revisit: AdventureSave = {
      ...save411,
      seenMechanics: [...save411.seenMechanics, 'dragon', 'counter_parry'],
    };
    const view411Revisit = render(wrap(<LevelPreview {...baseProps} level={getLevel('4-11')} save={save411Revisit} />));
    expect(view411Revisit.queryByTestId('preview-lesson-new-tag')).toBeNull();
    expect(view411Revisit.getByText('Guide ›')).toBeTruthy();
    view411Revisit.unmount();

    // 3. 3-1 debuts Shading Surge in LessonCard ("See example ›") and suppresses duplicate ShadingSurgeNotice
    const view31 = render(wrap(<LevelPreview {...baseProps} level={getLevel('3-1')} save={createSaveBefore('3-1')} />));
    expect(view31.getByText('See example ›')).toBeTruthy();
    expect(view31.queryByTestId('preview-shading-surge')).toBeNull();
    expect(view31.queryByTestId('parry-new-badge')).toBeNull();
    view31.unmount();

    // 4. 5-5 The Hydra suppresses all 3 duplicate Hydra Foe Passive boxes
    const view55 = render(wrap(<LevelPreview {...baseProps} level={getLevel('5-5')} save={createSaveBefore('5-5')} />));
    expect(view55.getByText('Trait Shifts')).toBeTruthy();
    expect(view55.getByText('12s Bombs')).toBeTruthy();
    expect(view55.getByText('Heavy Slam')).toBeTruthy();
    expect(view55.queryByText(/Head I —/)).toBeNull();
    expect(view55.queryByText(/Head II —/)).toBeNull();
    expect(view55.queryByText(/Head III —/)).toBeNull();
    expect(view55.queryByTestId('parry-new-badge')).toBeNull();
    view55.unmount();

    // 5. 2-4 debuts Counter-Parry with NEW badge (clean non-doubled "Make an All Orange Match" copy)
    //    + starting 2-4 in AdventureMode marks set_parry & counter_parry seen
    mockKvStore.clear();
    const save24 = createSaveBefore('2-4');
    const view24 = render(wrap(<AdventureMode initialSave={save24} coldOpen={false} onExit={jest.fn()} />));
    fireEvent.press(view24.getByTestId('map-node-2-4'));
    expect(view24.getByTestId('parry-new-badge')).toBeTruthy();
    expect(view24.getByText(/Make an All Orange Match during wind-up to Parry/i)).toBeTruthy();
    expect(view24.queryByText(/Match All Orange Match/i)).toBeNull();
    fireEvent.press(view24.getByTestId('preview-play'));
    const savedAfterPlay = loadAdventureSave();
    expect(savedAfterPlay.seenMechanics).toContain('set_parry');
    expect(savedAfterPlay.seenMechanics).toContain('counter_parry');
    view24.unmount();
  });
});

describe('Phase-B Onboarding: progress.ts fixes (#83)', () => {
  it('reconcileUnlocks auto-equips pinata on legacy 1-1 saves (both missing and pre-reconciled unequipped)', () => {
    const legacyMissing: AdventureSave = {
      ...createNewSave(),
      stars: { '1-1': 1 },
      armory: ['blast-powder'],
      charms: ['blast-powder'],
    };
    const rec1 = reconcileUnlocks(legacyMissing);
    expect(rec1.armory).toContain('pinata');
    expect(rec1.charms).toContain('pinata');

    const legacyAlreadyInArmory: AdventureSave = {
      ...createNewSave(),
      stars: { '1-1': 1 },
      armory: ['blast-powder', 'pinata'],
      charms: ['blast-powder'],
    };
    const rec2 = reconcileUnlocks(legacyAlreadyInArmory);
    expect(rec2.charms).toContain('pinata');
  });

  it('hasUnspentStars respects ACTIVE_TREE_CAP even when unspent stars remain', () => {
    const nodes = skillTreeOf('Orange Tabby');
    let cappedSave: AdventureSave = {
      ...createMaxedSave(),
      unlockedFighters: ['Orange Tabby'],
    };
    let spent = 0;
    let guard = 0;
    while (guard++ < 100) {
      const next = nodes.find(n => canBuyNode(cappedSave, n.id) && spent + n.cost <= ACTIVE_TREE_CAP);
      if (!next) break;
      cappedSave = buyNode(cappedSave, next.id);
      spent += next.cost;
    }
    expect(spent).toBeGreaterThan(0);
    expect(spent).toBeLessThanOrEqual(ACTIVE_TREE_CAP);
    // Even though createMaxedSave has huge leftover stars, cap is reached so badge MUST be false!
    expect(hasUnspentStars(cappedSave)).toBe(false);
  });

  it('recordRunBountyStats counts fightMetrics.rainbows and 1-star KOs, and COACH_KEYS registers parryFirstStagger', () => {
    expect(COACH_KEYS.parryFirstStagger).toBe('parry:first_stagger');
    expect(createMaxedSave().seenCoachMarks).toContain('parry:first_stagger');

    const save = createSaveBefore('1-2');
    const lvl12 = getLevel('1-2');
    const baseRun = createRun(lvl12, save, { seed: 42 });
    const run: RunState = {
      ...baseRun,
      status: 'won',
      endReason: 'defeated',
      roundStats: { ...baseRun.roundStats, allDifferentMatches: 1 },
      fightMetrics: {
        ...baseRun.fightMetrics,
        rainbows: 4,
      },
    };
    const updated = applyLevelResult(save, lvl12, 1, 0, run).save;
    expect(updated.bountyStats.fighterWins['Orange Tabby']).toBe((save.bountyStats.fighterWins['Orange Tabby'] ?? 0) + 1);
    expect(updated.bountyStats.rainbowSets).toBe((save.bountyStats.rainbowSets ?? 0) + 4);
  });
});

describe('Phase-B Onboarding: Spotlights, BountyBoard & Map banner', () => {
  it('splits bonus card spotlights cleanly, fixes Armory/Map/Dud/SkillTree/Spire copy, and fixes 1-4 map banner', () => {
    const byId = Object.fromEntries(SPOTLIGHT_CATALOG.map(t => [t.id, t]));
    const goldCopy = byId.combat_gold_card.steps.map(s => `${s.title} ${s.body}`).join(' ');
    expect(goldCopy).toMatch(/gold/i);
    expect(goldCopy).not.toMatch(/Holo|Power|Wild/i);

    const pinataCopy = byId.combat_pinata_card.steps.map(s => `${s.title} ${s.body}`).join(' ');
    expect(pinataCopy).toMatch(/Piñata/i);
    expect(pinataCopy).not.toMatch(/Magnet/i);

    const markedCopy = byId.combat_marked_cards.steps.map(s => `${s.title} ${s.body}`).join(' ');
    expect(markedCopy).not.toMatch(/Magnet/i);

    const armoryCopy = byId.adv_armory_and_evolutions.steps.map(s => `${s.title} ${s.body}`).join(' ');
    expect(armoryCopy).not.toMatch(/\bBurn\b|manage its Evolutions|timed Evolutions/i);

    const mapSteps = byId.adv_map_intro.steps;
    expect(mapSteps[mapSteps.length - 1].ctaLabel).toBe('Got it!');
    expect(mapSteps.map(s => s.body).join(' ')).not.toMatch(/Skill Tree/i);

    const dudCopy = byId.combat_hazard_dud.steps.map(s => s.body).join(' ');
    expect(dudCopy).toContain('SWAP 1♥');
    expect(dudCopy).not.toMatch(/Emergency Redraw/i);

    const skillCopy = byId.adv_skill_tree_walkthrough.steps.map(s => s.body).join(' ');
    expect(skillCopy).not.toMatch(/two main powers/i);

    const spireCopy = byId.spire_setup_intro.steps.map(s => `${s.title} ${s.body}`).join(' ');
    expect(spireCopy).not.toMatch(/3-Act|across 3 Acts/i);

    // 1-4 map banner never says "Weapon Belt" when player only has 3 weapons
    const save14 = createSaveBefore('1-4');
    const banner14 = companionMapGreeting(save14, getLevel('1-4'), 9, false);
    expect(banner14).not.toMatch(/Weapon Belt/i);

    // Bonus card classification routes Gold, Power/Holo, and Wild to non-spoiling dedicated tours
    const baseCard = {
      id: 'c1',
      shape: 'oval' as const,
      color: 'red' as const,
      number: 1 as const,
      shading: 'solid' as const,
      selected: false,
    };
    expect(specialBonusTourIdForKind(specialBonusKindOfCard({ ...baseCard, bonusMoney: 3 })!)).toBe('combat_gold_card');
    expect(specialBonusTourIdForKind(specialBonusKindOfCard({ ...baseCard, bonusPoints: 5 })!)).toBe('combat_power_holo_card');
    expect(specialBonusTourIdForKind(specialBonusKindOfCard({ ...baseCard, holo: true })!)).toBe('combat_power_holo_card');
    expect(specialBonusTourIdForKind(specialBonusKindOfCard({ ...baseCard, isWild: true })!)).toBe('combat_wild_card');
  });

  it('keeps bounty:tabs mounted in BountyBoard even when fewer than 8 bounties are unlocked', () => {
    const earlySave: AdventureSave = {
      ...createSaveBefore('1-4'),
      bountiesUnlocked: true,
      armory: ['blast-powder'],
    };
    const view = render(wrap(<BountyBoard save={earlySave} onClose={jest.fn()} />));
    expect(view.getByTestId('bounty-filter-open')).toBeTruthy();
    expect(view.getByTestId('bounty-filter-equipped')).toBeTruthy();
    expect(view.getByTestId('bounty-filter-done')).toBeTruthy();
    view.unmount();
  });

  it('gates Skill Tree star badges on AdventureMap until Skill Tree unlocks (1-6 / skill_tree)', () => {
    const savePre16: AdventureSave = {
      ...createSaveBefore('1-4'),
      seenMechanics: ['all_same', 'hearts', 'all_different'],
    };
    const viewPre = render(
      wrap(
        <AdventureMap
          save={savePre16}
          onSelectLevel={jest.fn()}
          onOpenCamp={jest.fn()}
          onOpenGuide={jest.fn()}
          onExit={jest.fn()}
        />
      )
    );
    expect(collectAllText(viewPre.toJSON())).not.toMatch(/Skill Tree/i);
    viewPre.unmount();
  });
});

describe('Phase-B Onboarding: Campaign, Lessons, Coach, Mechanics, FieldGuide & Copy', () => {
  it('moves 1-5F to branch off 1-6 and gates all 5 Fighter Trials on fighter ownership', () => {
    expect(getLevel('1-5F').branchOf).toBe('1-6');
    const trials: [string, AdventureSave['selectedFighter']][] = [
      ['1-5F', 'Sly Fox'],
      ['2-5C', 'Corgi'],
      ['2-8B', 'Panda'],
      ['2-9P', 'Emperor Penguin'],
      ['3-5P', 'Axolotl'],
    ];
    const maxed = createMaxedSave();
    for (const [id, owner] of trials) {
      const lvl = getLevel(id);
      const withoutOwner: AdventureSave = {
        ...maxed,
        unlockedFighters: maxed.unlockedFighters.filter(f => f !== owner),
      };
      expect(isPathHidden(lvl, withoutOwner)).toBe(true);
      expect(isPathHidden(lvl, maxed)).toBe(false);
    }
  });

  it('fixes coach 1-3 All Unique tip, parryOnboardingCallout isInPerfectWindow, Evolution Lab loss tip gating, and 2-1/2-2 lessons', () => {
    const save13 = createSaveBefore('1-3');
    const run13 = createRun(getLevel('1-3'), save13, { seed: 13 });
    const guidance13 = computeLiveGuidance(run13, { seenIntro: false });
    expect(guidance13?.message).toBe('All Unique Match: 3 different shapes AND 3 different colors!');

    const spec16 = resolveParrySpec(getLevel('1-6'))!;
    // Inside the gold zone [0.40, 0.65] (msLeft = 7000 of 15500 -> ~55% progress) fires perfect callout
    const inZone = parryOnboardingCallout(
      {
        spec: spec16,
        phase: 'windup',
        msLeft: 7000,
        durationMs: 15500,
        perfectStartPct: 0.40,
        perfectEndPct: 0.65,
        warned: true,
        stallsUsed: 0,
        parries: 0,
        perfectParries: 0,
      },
      { seenWindup: true, seenPerfect: false, seenCounter: false }
    );
    expect(inZone?.key).toBe(COACH_KEYS.parryFirstPerfect);
    // AFTER the gold zone has already ended (msLeft = 300ms -> 98% progress > 0.65) MUST return null!
    const pastZone = parryOnboardingCallout(
      {
        spec: spec16,
        phase: 'windup',
        msLeft: 300,
        durationMs: 15500,
        perfectStartPct: 0.40,
        perfectEndPct: 0.65,
        warned: true,
        stallsUsed: 0,
        parries: 0,
        perfectParries: 0,
      },
      { seenWindup: true, seenPerfect: false, seenCounter: false }
    );
    expect(pastZone).toBeNull();

    // Loss tip never mentions Evolution Lab when no evolutions are unlocked
    const save16 = { ...createSaveBefore('1-7'), unlockedWeaponEvolutions: [] };
    const run16 = { ...createRun(getLevel('1-6'), save16, { seed: 6 }), mistakes: 0 };
    const tip16 = diagnoseResultTip(getLevel('1-6'), run16, 0, save16);
    expect(tip16?.text ?? '').not.toMatch(/Evolution Lab/i);

    // 2-1 does not pop evolutions lesson even when starter evo is unlocked; adaptive evo copy uses Marked Column & zero 18s
    const save21: AdventureSave = {
      ...createSaveBefore('2-1'),
      unlockedWeaponEvolutions: [STARTER_EVOLUTION_ID],
      equippedEvolutions: { 'blast-powder': STARTER_EVOLUTION_ID },
    };
    const plans21 = lessonsDueBefore(getLevel('2-1'), save21);
    expect(plans21.some(p => p.mechanic.id === 'evolutions')).toBe(false);
    const adaptive = buildAdaptiveEvolutionMechanic(save21);
    expect(adaptive.tagline).toContain('Marked Column');
    expect(adaptive.body.join(' ')).not.toMatch(/18s|Cluster Charge/i);
  });

  it('syncs mechanics.ts fighter numbers to passives.ts and sweeps workshop/evolutions/guide/copy', () => {
    // Verify synced fighter passive values across all 9 fighters + Sleepy Sloth
    expect(MECHANICS.fighter_fire.body.join(' ')).toContain('within 6 seconds');
    expect(MECHANICS.fighter_fire.body.join(' ')).toContain('+3 base damage each, up to +9');
    expect(MECHANICS.fighter_fire.body.join(' ')).toContain('+10 base damage and ×1.35');
    expect(MECHANICS.fighter_growth.body.join(' ')).toContain('every 5th manual match');
    expect(MECHANICS.fighter_growth.body.join(' ')).toContain('1 Shield');
    expect(MECHANICS.fighter_cairn.body.join(' ')).toContain('×0.80');
    expect(MECHANICS.fighter_drake.body.join(' ')).toContain('8.5s');
    expect(MECHANICS.fighter_drake.body.join(' ')).toContain('+14 White-Hot');
    expect(MECHANICS.fighter_drake.body.join(' ')).toContain('×1.08');
    expect(MECHANICS.fighter_prism.body.join(' ')).toContain('+3/×1.12 → +6/×1.22');
    expect(MECHANICS.fighter_prism.body.join(' ')).toContain('+12/×1.40');
    expect(MECHANICS.fighter_raccoon.body.join(' ')).toContain('every 4 honest matches');
    expect(MECHANICS.fighter_raccoon.body.join(' ')).toContain('+6 & ×1.15');
    expect(MECHANICS.fighter_octopus.body.join(' ')).toContain('2.5s');
    expect(MECHANICS.fighter_octopus.body.join(' ')).toContain('×1.30');
    expect(MECHANICS.fighter_octopus.body.join(' ')).toContain('+30%');
    expect(MECHANICS.fighter_monkey.body.join(' ')).toContain('0.5×');
    expect(MECHANICS.fighter_monkey.body.join(' ')).toContain('3×');
    expect(MECHANICS.fighter_storm.body.join(' ')).toContain('+7 & ×1.35');
    expect(MECHANICS.fighter_storm.body.join(' ')).toContain('+14 & ×1.70');
    expect(MECHANICS.fighter_hare.body.join(' ')).toContain('2.2s–4.4s');
    expect(MECHANICS.fighter_hare.body.join(' ')).toContain('+10 & ×1.25');
    expect(MECHANICS.fighter_viper.title).toContain('Slow Stretch');

    // Workshop, all_different, attr_number, evolutions
    expect(MECHANICS.all_different.body.join(' ')).not.toMatch(/Rainbow Charm/i);
    expect(MECHANICS.attr_number.body.join(' ')).toMatch(/12/);
    expect(MECHANICS.workshop.body.join(' ')).not.toMatch(/Evo Time|Evolution|6th/i);
    expect(MECHANICS.evolutions.body.join(' ')).not.toMatch(/18s|Cluster Charge|timed/i);

    // Weapon guide, adventureWeapons, Blast Powder stat pill, upgrades, story, weaponRoles, synergy
    expect(WEAPON_GUIDE['rainbow-charm'].tip).not.toMatch(/Clarity Lens/i);
    expect(WEAPON_GUIDE.pinata.tip.toLowerCase()).not.toContain('armored');
    expect(ADVENTURE_WEAPONS.find(w => w.id === 'pinata')!.description.toLowerCase()).not.toContain('armored');
    const bpStats = weaponStatLines(getArmoryWeapon('blast-powder')!);
    expect(bpStats.some(r => /Extra blast damage \(\+2 base\)/i.test(r.label))).toBe(true);
    expect(UPGRADES.find(u => u.id === 'charm_belt')?.name).toBe('Weapon Belt');
    expect(STORY.welcome[0].body).not.toMatch(/5 friends/i);
    expect(STORY.welcome[1].body).not.toMatch(/on the road/i);
    for (const role of WEAPON_ROLES) {
      expect(`${role.label} ${role.blurb}`).not.toMatch(/\bSets?\b/);
    }
    expect(SYNERGY_ATTR_META.prism.description).not.toMatch(/Rainbow Strike|\bSets?\b/);

    // Enemy defeatConditionText sweep
    for (const enemy of [
      createSunnyGecko(),
      createGoldenMole(),
      createNightOwl(),
      createWildGoose(),
      createOneEyedTerror(),
      createAncientDragon(),
    ]) {
      expect(enemy.defeatConditionText).not.toMatch(/\bSets?\b|Rainbow Strike/);
    }

    // WeaponDemoClip zero Trio/Trios & StoryEndingModal zero Set/Sets
    const demoClip = render(<WeaponDemoClip weaponId="rainbow-charm" compact />);
    expect(collectAllText(demoClip.toJSON())).not.toMatch(/\bTrios?\b/i);
    demoClip.unmount();

    const ending = render(
      wrap(<StoryEndingModal visible save={createMaxedSave()} onDone={jest.fn()} />)
    );
    expect(collectAllText(ending.toJSON())).not.toMatch(/\bSets?\b/);
    ending.unmount();

    // FieldGuide gates late-game tips on fresh save and uses +2 ♥ / Match
    const guide = render(wrap(<FieldGuide save={createNewSave()} onClose={jest.fn()} />));
    const guideText = collectAllText(guide.toJSON());
    expect(guideText).not.toMatch(/Understudy|Starfall Cauldron|Burn|Holo|Echoes|\+1 ♥|\bSets?\b|two passives/);
    guide.unmount();

    const guideMax = render(wrap(<FieldGuide save={createMaxedSave()} onClose={jest.fn()} />));
    const guideMaxText = collectAllText(guideMax.toJSON());
    expect(guideMaxText).toContain('+2 ♥');
    expect(guideMaxText).not.toMatch(/\+1 ♥|\bSets?\b|two passives/);
    guideMax.unmount();

    // StoryIntro uses plain-English 2-beat hero handoff ("Let’s go!", never "FIRST SET") and MainMenu uses Summit Roguelike
    const intro = render(wrap(<StoryIntro fighter="Orange Tabby" onDone={jest.fn()} />));
    fireEvent.press(intro.getByTestId('story-next'));
    const introText = collectAllText(intro.toJSON());
    expect(introText).toContain('Let’s go!');
    expect(introText).not.toContain('FIRST SET');
    expect(introText).not.toMatch(/\bSets?\b/);
    intro.unmount();

    const mainMenuSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/MainMenu.tsx'), 'utf8');
    expect(mainMenuSrc).toContain('Summit Roguelike');
    expect(mainMenuSrc).not.toMatch(/3-Act Roguelike/i);
  });
});

describe('Adventure UI Tips & Onboarding Gating Overhaul', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    mockKvStore.clear();
  });

  afterEach(() => {
    act(() => {
      jest.clearAllTimers();
    });
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  const makeMockSpotlight = (opts?: { seenIds?: string[]; disabledAll?: boolean }) => {
    const seen = new Set<string>(opts?.seenIds ?? []);
    const registered = new Set<string>();
    const triggered: string[] = [];
    const ctx: SpotlightContextValue = {
      persisted: {
        version: 1,
        seenIds: [...seen],
        disabledAll: Boolean(opts?.disabledAll),
      },
      isActive: false,
      session: null,
      speaker: 'Orange Tabby',
      setSpeaker: jest.fn(),
      autoEnabled: true,
      setAutoEnabled: jest.fn(),
      triggerTour: jest.fn((tourId: string, triggerOpts?: { force?: boolean }) => {
        if (!triggerOpts?.force && (opts?.disabledAll || seen.has(tourId))) {
          return false;
        }
        triggered.push(tourId);
        seen.add(tourId);
        return true;
      }),
      next: jest.fn(),
      back: jest.fn(),
      skip: jest.fn(),
      exitAllTutorials: jest.fn(),
      dismissTransient: jest.fn(),
      setGuidesDisabled: jest.fn(),
      resetAllGuides: jest.fn(),
      markSeen: jest.fn((id: string) => { seen.add(id); }),
      registerTarget: jest.fn(entry => { registered.add(entry.id); }),
      unregisterTarget: jest.fn((id: string) => { registered.delete(id); }),
      hasTarget: (id: string) => registered.has(id),
      notifyTargetActivated: jest.fn(),
      remeasure: jest.fn(),
      registerPortalHost: jest.fn(),
      unregisterPortalHost: jest.fn(),
      activePortalHostId: null,
      tourState: { status: 'idle' } as unknown as SpotlightContextValue['tourState'],
    };
    jest.spyOn(SpotlightContextModule, 'useSpotlightOptional').mockReturnValue(ctx);
    return { ctx, registered, triggered };
  };

  it('disables premature camp:tab-fighters, camp:tab-bounties, and camp:tab-armory targets after 1-3 (1 fighter, 3 weapons) and never fires adv_camp_fighters', () => {
    const { registered, triggered } = makeMockSpotlight();
    const saveAfter13: AdventureSave = {
      ...createSaveBefore('1-4'),
      unlockedFighters: ['Orange Tabby'],
      armory: ['blast-powder', 'pinata', 'prismatic-ray'],
      charms: ['blast-powder', 'pinata', 'prismatic-ray'],
      workshopUnlocked: true,
      bountiesUnlocked: false,
    };

    const view = render(wrap(<Camp save={saveAfter13} onChange={jest.fn()} onClose={jest.fn()} />));
    act(() => {
      jest.advanceTimersByTime(400);
    });

    expect(registered.has('camp:tab-workshop')).toBe(true);
    expect(registered.has('camp:tab-fighters')).toBe(false);
    expect(registered.has('camp:tab-armory')).toBe(false);
    expect(registered.has('camp:tab-bounties')).toBe(false);
    expect(triggered).toEqual(['adv_camp_hub']);
    expect(triggered).not.toContain('adv_camp_fighters');
    view.unmount();
  });

  it('enables camp:tab-fighters and triggers adv_camp_fighters once a 2nd fighter is rescued (1-4), and keeps Camp Help (?) visible even after seen', () => {
    const { registered, triggered } = makeMockSpotlight({ seenIds: ['adv_camp_hub'] });
    const saveAfter14: AdventureSave = {
      ...createSaveBefore('1-5'),
      unlockedFighters: ['Orange Tabby', 'Sly Fox'],
      workshopUnlocked: true,
    };

    const view = render(wrap(<Camp save={saveAfter14} onChange={jest.fn()} onClose={jest.fn()} />));
    act(() => {
      jest.advanceTimersByTime(400);
    });

    expect(registered.has('camp:tab-fighters')).toBe(true);
    expect(triggered).toContain('adv_camp_fighters');
    // Help button remains visible even though adv_camp_hub is already seen
    expect(view.getByTestId('camp-help-btn')).toBeTruthy();
    view.unmount();
  });

  it('triggers adv_armory_evolutions when focusing a weapon with unlocked evolutions after adv_armory_and_evolutions is seen', () => {
    const { registered, triggered } = makeMockSpotlight({ seenIds: ['adv_armory_and_evolutions'] });
    const saveWithEvo: AdventureSave = {
      ...createSaveBefore('2-1'),
      unlockedWeaponEvolutions: [STARTER_EVOLUTION_ID],
      equippedEvolutions: { 'blast-powder': STARTER_EVOLUTION_ID },
    };

    const view = render(wrap(<Camp save={saveWithEvo} initialTab="armory" onChange={jest.fn()} onClose={jest.fn()} />));
    act(() => {
      jest.advanceTimersByTime(400);
    });
    expect(triggered).not.toContain('adv_armory_evolutions');

    fireEvent.press(view.getByTestId('camp-armory-blast-powder'));
    act(() => {
      jest.advanceTimersByTime(400);
    });
    expect(registered.has('armory:evolutions')).toBe(true);
    expect(triggered).toContain('adv_armory_evolutions');
    view.unmount();
  });

  it('mounts skill-tree-help-btn inside Camp SkillTree and prevents SkillTree walkthrough from burning before 1-6 or with 0 stars', () => {
    // 1. Pre-1-6 save: SkillTree does NOT auto-trigger walkthrough even with unspent stars
    const pre = makeMockSpotlight();
    const savePre16: AdventureSave = {
      ...createSaveBefore('1-4'),
      seenMechanics: ['all_same', 'hearts', 'all_different'],
    };
    const vPre = render(wrap(<SkillTree save={savePre16} fighter="Orange Tabby" onChange={jest.fn()} onBack={jest.fn()} />));
    act(() => {
      jest.advanceTimersByTime(400);
    });
    expect(pre.triggered).toEqual([]);
    vPre.unmount();
    jest.restoreAllMocks();

    // 2. Post-1-6 save with 0 unspent stars (all spent / 0 stars): does NOT burn walkthrough
    const zeroStars = makeMockSpotlight();
    const saveZeroStars: AdventureSave = {
      ...createNewSave(),
      stars: {},
      seenMechanics: ['skill_tree'],
    };
    const vZero = render(wrap(<SkillTree save={saveZeroStars} fighter="Orange Tabby" onChange={jest.fn()} onBack={jest.fn()} />));
    act(() => {
      jest.advanceTimersByTime(400);
    });
    expect(zeroStars.triggered).toEqual([]);
    vZero.unmount();
    jest.restoreAllMocks();

    // 3. Post-1-6 save with unspent stars inside Camp: mounts skill-tree-help-btn and triggers walkthrough
    const ready = makeMockSpotlight({ seenIds: ['adv_camp_hub', 'adv_camp_fighters'] });
    const saveReady = createSaveBefore('1-7');
    const vCamp = render(wrap(<Camp save={saveReady} initialTab="fighters" onChange={jest.fn()} onClose={jest.fn()} />));
    fireEvent.press(vCamp.getByTestId('camp-open-tree-Orange Tabby'));
    act(() => {
      jest.advanceTimersByTime(400);
    });
    expect(vCamp.getByTestId('skill-tree-help-btn')).toBeTruthy();
    expect(ready.triggered).toContain('adv_skill_tree_walkthrough');
    vCamp.unmount();
  });

  it('does not auto-chain adv_camp_nudge on AdventureMap and keeps map-help-btn visible on returning campaigns', () => {
    const { triggered } = makeMockSpotlight({ seenIds: ['adv_map_intro'] });
    const saveReturning = createSaveBefore('1-7');

    const view = render(
      wrap(
        <AdventureMap
          save={saveReturning}
          onSelectLevel={jest.fn()}
          onOpenCamp={jest.fn()}
          onOpenGuide={jest.fn()}
          onExit={jest.fn()}
        />
      )
    );
    act(() => {
      jest.advanceTimersByTime(500);
    });

    expect(triggered).not.toContain('adv_camp_nudge');
    expect(view.getByTestId('map-help-btn')).toBeTruthy();
    view.unmount();
  });

  it('gates adv_cauldron_wager on coins >= 50 and skips adv_level_preview on 1-4 deferCharmLesson', () => {
    // 1. 1-4 with <4 weapons (deferCharmLesson): preview:lesson disabled and adv_level_preview suppressed
    const p14 = makeMockSpotlight();
    const save14: AdventureSave = {
      ...createSaveBefore('1-4'),
      armory: ['blast-powder', 'pinata', 'snowball'],
      charms: ['blast-powder', 'pinata', 'snowball'],
    };
    const v14 = render(
      wrap(
        <LevelPreview
          level={getLevel('1-4')}
          save={save14}
          onClose={jest.fn()}
          onPlay={jest.fn()}
          onSelectFighter={jest.fn()}
          onSelectCharm={jest.fn()}
          onShowMechanic={jest.fn()}
        />
      )
    );
    act(() => {
      jest.advanceTimersByTime(450);
    });
    expect(p14.registered.has('preview:lesson')).toBe(false);
    expect(p14.triggered).not.toContain('adv_level_preview');
    v14.unmount();
    jest.restoreAllMocks();

    // 2. 2-1 with <50 coins: adv_cauldron_wager does NOT trigger
    const pPoor = makeMockSpotlight({ seenIds: ['adv_level_preview'] });
    const savePoor21: AdventureSave = {
      ...createSaveBefore('2-1'),
      coins: 20,
      coinsUnlocked: true,
    };
    const vPoor = render(
      wrap(
        <LevelPreview
          level={getLevel('2-1')}
          save={savePoor21}
          onClose={jest.fn()}
          onPlay={jest.fn()}
          onSelectFighter={jest.fn()}
          onSelectCharm={jest.fn()}
          onShowMechanic={jest.fn()}
        />
      )
    );
    act(() => {
      jest.advanceTimersByTime(450);
    });
    expect(pPoor.triggered).not.toContain('adv_cauldron_wager');
    vPoor.unmount();
    jest.restoreAllMocks();

    // 3. 2-1 with >=50 coins: adv_cauldron_wager DOES trigger
    const pRich = makeMockSpotlight({ seenIds: ['adv_level_preview'] });
    const saveRich21: AdventureSave = {
      ...createSaveBefore('2-1'),
      coins: 60,
      coinsUnlocked: true,
    };
    const vRich = render(
      wrap(
        <LevelPreview
          level={getLevel('2-1')}
          save={saveRich21}
          onClose={jest.fn()}
          onPlay={jest.fn()}
          onSelectFighter={jest.fn()}
          onSelectCharm={jest.fn()}
          onShowMechanic={jest.fn()}
        />
      )
    );
    act(() => {
      jest.advanceTimersByTime(450);
    });
    expect(pRich.triggered).toContain('adv_cauldron_wager');
    vRich.unmount();
  });

  it('registers bounty:first-card on focusedBounty when deep-linked and keeps bounty-help-btn visible after seen', () => {
    const { registered } = makeMockSpotlight({ seenIds: ['adv_bounty_board'] });
    const save: AdventureSave = {
      ...createSaveBefore('2-1'),
      bountiesUnlocked: true,
      armory: ['blast-powder'],
    };
    const view = render(
      wrap(<BountyBoard save={save} highlightBountyId="bounty_blast_powder_1" onClose={jest.fn()} />)
    );
    expect(view.getByTestId('bounty-focused-rail')).toBeTruthy();
    expect(registered.has('bounty:first-card')).toBe(true);
    expect(view.getByTestId('bounty-help-btn')).toBeTruthy();
    view.unmount();
  });

  it('unifies isSkillTreeKnown across 1-6/1-7/skill_tree/skillNodes and removes hardcoded Sly Fox assumption in mechanics.ts', () => {
    const fresh = createNewSave();
    expect(isSkillTreeKnown(fresh)).toBe(false);
    expect(isSkillTreeKnown({ ...fresh, stars: { '1-3': 3 } })).toBe(false);
    expect(isSkillTreeKnown({ ...fresh, stars: { '1-6': 1 } })).toBe(true);
    expect(isSkillTreeKnown({ ...fresh, stars: { '1-7': 1 } })).toBe(true);
    expect(isSkillTreeKnown({ ...fresh, seenMechanics: ['skill_tree'] })).toBe(true);
    expect(isSkillTreeKnown({ ...fresh, skillNodes: { 'Orange Tabby': ['node-1'] } })).toBe(true);
    expect(MECHANICS.skill_tree.lessons?.[0].body.join(' ')).not.toMatch(/Sly Fox/i);
  });
});
