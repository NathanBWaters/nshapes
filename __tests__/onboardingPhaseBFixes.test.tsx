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
import UnlockReveal, { groupUnlockSteps } from '@/adventure/components/UnlockReveal';
import FieldGuide from '@/adventure/components/FieldGuide';
import BountyBoard from '@/adventure/components/BountyBoard';
import { WeaponEvolutionChip, WeaponEvolutionRow, ShadingSurgeNotice, HazardNotices } from '@/adventure/components/SharedCards';
import { loadAdventureSave } from '@/adventure/save';
import WeaponDemoClip from '@/adventure/components/WeaponDemoClip';
import StoryIntro from '@/adventure/components/StoryIntro';
import StoryEndingModal from '@/adventure/components/StoryEndingModal';
import { applyLevelResult, COACH_KEYS, createMaxedSave, createNewSave, createSaveBefore, reconcileUnlocks, STARTER_EVOLUTION_ID } from '@/adventure/progress';
import { branchUnlockChallengeId, getFinaleBossLevel, getLevel, isPathHidden } from '@/adventure/data/levels';
import { MECHANICS } from '@/adventure/data/mechanics';
import { WEAPON_EVOLUTIONS } from '@/adventure/data/evolutions';
import { getArmoryWeapon } from '@/adventure/data/armory';
import { WEAPON_GUIDE } from '@/adventure/data/weaponGuide';
import { ADVENTURE_WEAPONS } from '@/adventure/data/adventureWeapons';
import { WEAPON_ROLES } from '@/adventure/data/weaponRoles';
import { SYNERGY_ATTR_META } from '@/adventure/data/synergy';
import { UPGRADES } from '@/adventure/data/upgrades';
import { STORY } from '@/adventure/data/story';
import { weaponStatLines } from '@/adventure/data/weaponStats';
import { companionMapGreeting, computeLiveGuidance, diagnoseResultTip, parryOnboardingCallout } from '@/adventure/coach';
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
import type { AdventureSave, LevelDef, RunState } from '@/adventure/types';

const mockKvStore = new Map<string, string>();
jest.mock('@/utils/storage', () => ({
  storage: {
    getString: (key: string) => mockKvStore.get(key),
    set: (key: string, val: string) => { mockKvStore.set(key, val); },
    remove: (key: string) => { mockKvStore.delete(key); },
  },
  MusicStorage: { hasValue: () => false, get: () => true, set: () => undefined, subscribe: () => () => undefined },
  SoundStorage: { get: () => true, subscribe: () => () => undefined },
  WardrobeStorage: { unlockAssets: jest.fn(() => []), get: jest.fn(() => ({ unlocked: [], equipped: {}, notified: [] })), subscribe: jest.fn(() => () => undefined) },
}));
jest.mock('@/audio', () => {
  const band = new Proxy(
    { inFight: false, gridMs: 62.5 } as Record<string, unknown>,
    { get: (t, k: string) => (k in t ? t[k] : k === 'playCutInEvolve' || k === 'playWeaponPickReelStop' ? undefined : () => undefined) },
  );
  return { sfx: jest.fn(), music: band, band, setMusicEnabled: () => undefined, setSfxOverride: () => undefined, isAudioMuted: () => false, setAudioMuted: () => undefined };
});
jest.mock('@/components/fighters', () => require('./testUtils/mockPresets').mockFighterView());
jest.mock('@/components/enemies', () => require('./testUtils/mockPresets').mockEnemyView());
jest.mock('@/components/weapons', () => require('./testUtils/mockPresets').mockWeaponView());
jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconView());
jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgProxy());

const INSETS = { frame: { x: 0, y: 0, width: 375, height: 667 }, insets: { top: 20, left: 0, right: 0, bottom: 20 } };
const wrap = (node: React.ReactElement) => <SafeAreaProvider initialMetrics={INSETS}>{node}</SafeAreaProvider>;
const collectAllText = (node: unknown): string => {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (!node || typeof node !== 'object') return '';
  return ((node as { children?: unknown[] }).children ?? []).map(collectAllText).join(' ');
};
const previewOf = (level: LevelDef, save: AdventureSave) =>
  render(wrap(<LevelPreview level={level} save={save} onClose={jest.fn()} onPlay={jest.fn()} onSelectFighter={jest.fn()} onSelectCharm={jest.fn()} onShowMechanic={jest.fn()} />));

describe('Phase-B Onboarding: DefeatOverlay pre-1-3 gates & conditional copy', () => {
  it('hides Camp, Map, and quick-action pre-1-3, shows hidden purse deposit notice, renames Out of Matches, and builds conditional Tailwind copy', () => {
    const lvl12 = getLevel('1-2'), savePre13: AdventureSave = { ...createSaveBefore('1-2'), coinsUnlocked: false, consecutiveLosses: { '1-2': 2 } };
    const run12: RunState = { ...createRun(lvl12, savePre13, { seed: 12 }), status: 'lost', endReason: null, movesLeft: 0, hearts: 2, foeHp: 12, foeMaxHp: 42, matches: 6 };
    const onMap = jest.fn();
    const view = render(wrap(<DefeatOverlay level={lvl12} run={run12} result={applyLevelResult(savePre13, lvl12, 0, 0, run12)} onRetry={jest.fn()} onFullBreakdown={jest.fn()} onCamp={jest.fn()} onMap={onMap} onToggleTailwind={jest.fn()} />));
    const text = collectAllText(view.toJSON());
    expect(text).toContain('OUT OF MATCHES');
    expect(text).not.toContain('OUT OF MOVES');
    for (const id of ['defeat-camp', 'defeat-map', 'defeat-quick-action']) expect(view.queryByTestId(id)).toBeNull();
    expect(view.getByTestId('defeat-hidden-purse')).toBeTruthy();
    expect(text).toContain('+2 Hearts');
    expect(text).toContain('+35% extra matches');
    expect(text).not.toMatch(/extra time|slower enemy attacks/i);
    view.unmount();

    const post13Save: AdventureSave = { ...createSaveBefore('1-8'), coinsUnlocked: true, consecutiveLosses: { '1-8': 2 } };
    const lvl18 = getLevel('1-8');
    const run18: RunState = { ...createRun(lvl18, post13Save, { seed: 18 }), status: 'lost', endReason: 'hearts', hearts: 0, foeHp: 40, foeMaxHp: 160 };
    const view18 = render(wrap(<DefeatOverlay level={lvl18} run={run18} result={applyLevelResult(post13Save, lvl18, 0, 0, run18)} onRetry={jest.fn()} onFullBreakdown={jest.fn()} onCamp={jest.fn()} onMap={onMap} onToggleTailwind={jest.fn()} />));
    expect(view18.getByTestId('defeat-camp')).toBeTruthy();
    expect(view18.getByTestId('defeat-map')).toBeTruthy();
    expect(collectAllText(view18.toJSON())).toMatch(/slower enemy attacks/i);
    view18.unmount();
  });
});

describe('Phase-B Onboarding: LevelPreview 1-4 callout, Golden Key pill, Loadout tab & Practice gate', () => {
  it('defers Weapon Belt lesson on 1-4 (<4 weapons), shows Gecko Face-Down callout + Golden Key pill, and exposes Loadout tab when an unequipped weapon fits a free slot', () => {
    const view = previewOf(getLevel('1-4'), { ...createSaveBefore('1-4'), armory: ['blast-powder', 'pinata', 'snowball'], charms: ['blast-powder', 'pinata'] });
    expect(view.getByTestId('preview-lesson')).toBeTruthy();
    expect(view.getByTestId('preview-key-stakes')).toBeTruthy();
    expect(view.queryByText('NEW RULE')).toBeNull();
    fireEvent.press(view.getByTestId('preview-tab-objectives'));
    expect(view.getByTestId('preview-key-reward-pill')).toBeTruthy();
    fireEvent.press(view.getByTestId('preview-tab-enemy'));
    expect(view.getByTestId('preview-gecko-callout')).toBeTruthy();
    expect(view.getByTestId('preview-tab-loadout')).toBeTruthy();
    view.unmount();
  });

  it('gates Practice (1-4D) in AdventureMode on clearing 1-4 (both LevelPreview and Camp)', () => {
    mockKvStore.clear();
    const viewPre = render(wrap(<AdventureMode initialSave={createSaveBefore('1-4')} coldOpen={false} onExit={jest.fn()} />));
    fireEvent.press(viewPre.getByTestId('map-node-1-4'));
    expect(viewPre.queryByTestId('preview-test-loadout')).toBeNull();
    fireEvent.press(viewPre.getByTestId('preview-close'));
    fireEvent.press(viewPre.getByTestId('map-dock-camp'));
    expect(viewPre.queryByTestId('camp-test-loadout')).toBeNull();
    viewPre.unmount();

    const viewPost = render(wrap(<AdventureMode initialSave={createSaveBefore('1-5')} coldOpen={false} onExit={jest.fn()} />));
    fireEvent.press(viewPost.getByTestId('map-node-1-5'));
    expect(viewPost.getByTestId('preview-test-loadout')).toBeTruthy();
    viewPost.unmount();
  });
});

describe('Phase-B Onboarding: UnlockReveal & SharedCards fixes', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => { act(() => { jest.clearAllTimers(); }); jest.useRealTimers(); });

  it('hides Claim All & Armory tease on 1-1, avoids nested button once revealed, routes 1-3 Workshop to Explore the Map, and matches groupUnlockSteps count', () => {
    const unlocks11 = [
      { kind: 'weapon' as const, id: 'blast-powder', star: 1, firstWeapon: true },
      { kind: 'weapon' as const, id: 'pinata', star: 1, firstWeapon: false },
    ];
    expect(groupUnlockSteps(unlocks11)).toHaveLength(2);
    const view11 = render(wrap(<UnlockReveal unlocks={unlocks11} save={createNewSave()} onUseFighter={jest.fn()} onEquipCharm={jest.fn()} onDone={jest.fn()} />));
    expect(view11.queryByTestId('unlock-claim-all')).toBeNull();
    expect(collectAllText(view11.toJSON())).not.toMatch(/Armory/i);
    fireEvent.press(view11.getByTestId('unlock-reveal'));
    act(() => { jest.advanceTimersByTime(400); });
    const hasNestedButtons = (node: unknown, insideButton = false): boolean => {
      if (!node || typeof node !== 'object') return false;
      const el = node as { props?: { accessibilityRole?: string }; children?: unknown[] };
      const isBtn = el.props?.accessibilityRole === 'button';
      return (insideButton && isBtn) || (el.children ?? []).some(child => hasNestedButtons(child, insideButton || isBtn));
    };
    expect(hasNestedButtons(view11.toJSON())).toBe(false);
    view11.unmount();

    const onOpenFeature = jest.fn();
    const view13 = render(wrap(<UnlockReveal unlocks={[{ kind: 'feature', feature: 'workshop', star: 1 }]} save={createSaveBefore('1-4')} onUseFighter={jest.fn()} onEquipCharm={jest.fn()} onOpenFeature={onOpenFeature} onDone={jest.fn()} />));
    fireEvent.press(view13.getByTestId('unlock-reveal'));
    act(() => { jest.advanceTimersByTime(400); });
    expect(view13.getByText('Explore the Map')).toBeTruthy();
    fireEvent.press(view13.getByTestId('unlock-primary'));
    act(() => { jest.advanceTimersByTime(400); });
    expect(onOpenFeature).toHaveBeenCalledWith('workshop');
    view13.unmount();
  });

  it('shows ∞ Permanent / One-Shot lifecycle pills (zero stale 18s) on SharedCards', () => {
    const permanentEvo = WEAPON_EVOLUTIONS.find(e => !e.oneShot)!, oneShotEvo = WEAPON_EVOLUTIONS.find(e => e.oneShot)!;
    const chipPerm = render(<WeaponEvolutionChip weapon={getArmoryWeapon(permanentEvo.weaponId)!} evolution={permanentEvo} />);
    expect(collectAllText(chipPerm.toJSON())).toContain('∞ Permanent');
    expect(collectAllText(chipPerm.toJSON())).not.toMatch(/\b\d+s\b/);
    chipPerm.unmount();

    const rowOneShot = render(<WeaponEvolutionRow weapon={getArmoryWeapon(oneShotEvo.weaponId)!} evolution={oneShotEvo} />);
    expect(collectAllText(rowOneShot.toJSON())).toContain('One-Shot');
    expect(collectAllText(rowOneShot.toJSON())).not.toMatch(/\b\d+s\b/);
    rowOneShot.unmount();

    const surge = render(<ShadingSurgeNotice />);
    const collapsedText = collectAllText(surge.toJSON());
    expect(collapsedText).toContain('Trait Surge');
    expect(collapsedText).toContain('+1 Trait · up to ×5');
    fireEvent.press(surge.getByTestId('preview-shading-surge'));
    const surgeText = collectAllText(surge.toJSON());
    expect(surgeText).toContain('every Match');
    expect(surgeText).not.toMatch(/\bSet\b/);
    surge.unmount();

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
    const save411 = createSaveBefore('4-11');
    expect(save411.seenMechanics).not.toContain('counter_parry');
    const view411 = previewOf(getLevel('4-11'), save411);
    expect(view411.getByTestId('preview-lesson-new-tag')).toHaveTextContent('NEW');
    expect(view411.getByTestId('preview-brief-visual-card')).toBeTruthy();
    expect(view411.getByTestId('preview-lesson-more')).toBeTruthy();
    expect(view411.queryByText(/Foe Passive:/i)).toBeNull();
    expect(view411.queryByTestId('parry-new-badge')).toBeNull();
    expect(view411.queryByText(/Higher stars earn all rewards/i)).toBeNull();
    fireEvent.press(view411.getByTestId('preview-tab-enemy'));
    expect(view411.getByTestId('preview-shading-surge')).toBeTruthy();
    expect(view411.queryByText(/Card shading \(solid, striped, or open\)/i)).toBeNull();
    view411.unmount();

    const view411Revisit = previewOf(getLevel('4-11'), { ...save411, seenMechanics: [...save411.seenMechanics, 'dragon', 'counter_parry'] });
    expect(view411Revisit.queryByTestId('preview-lesson-new-tag')).toBeNull();
    expect(view411Revisit.getByTestId('preview-lesson-more')).toBeTruthy();
    view411Revisit.unmount();

    const view31 = previewOf(getLevel('3-1'), createSaveBefore('3-1'));
    expect(view31.getByTestId('preview-lesson-more')).toBeTruthy();
    expect(view31.queryByTestId('preview-shading-surge')).toBeNull();
    expect(view31.queryByTestId('parry-new-badge')).toBeNull();
    view31.unmount();

    const view55 = previewOf(getFinaleBossLevel('nebula-tri-hydra'), createSaveBefore('5-5'));
    expect(view55.queryByTestId('finale-boss-selector')).toBeNull();
    fireEvent.press(view55.getByTestId('preview-tab-enemy'));
    expect(view55.getByTestId('finale-overlord-banner')).toBeTruthy();
    expect(view55.getByTestId('finale-overlords-progress')).toBeTruthy();
    for (const re of [/Head I —/, /Head II —/, /Head III —/]) expect(view55.queryByText(re)).toBeNull();
    expect(view55.queryByTestId('parry-new-badge')).toBeNull();
    view55.unmount();

    mockKvStore.clear();
    const view26 = render(wrap(<AdventureMode initialSave={createSaveBefore('2-6')} coldOpen={false} onExit={jest.fn()} />));
    fireEvent.press(view26.getByTestId('map-node-2-6'));
    fireEvent.press(view26.getByTestId('preview-tab-enemy'));
    expect(view26.getByTestId('parry-new-badge')).toBeTruthy();
    expect(view26.getByText(/Make an All Circles Match during wind-up to Counter/i)).toBeTruthy();
    expect(view26.queryByText(/Match All Circles Match/i)).toBeNull();
    fireEvent.press(view26.getByTestId('preview-play'));
    const savedAfterPlay = loadAdventureSave();
    expect(savedAfterPlay.seenMechanics).toEqual(expect.arrayContaining(['set_parry', 'counter_parry']));
    view26.unmount();
  });
});

describe('Phase-B Onboarding: progress.ts fixes (#83)', () => {
  it('reconcileUnlocks auto-equips snowball on legacy 1-1 saves (both missing and pre-reconciled unequipped)', () => {
    const rec1 = reconcileUnlocks({ ...createNewSave(), stars: { '1-1': 1 }, armory: ['blast-powder'], charms: ['blast-powder'] });
    expect(rec1.armory).toContain('snowball');
    expect(rec1.charms).toContain('snowball');
    expect(reconcileUnlocks({ ...createNewSave(), stars: { '1-1': 1 }, armory: ['blast-powder', 'snowball'], charms: ['blast-powder'] }).charms).toContain('snowball');
  });

  it('recordRunBountyStats counts fightMetrics.rainbows and 1-star KOs, and COACH_KEYS registers parryFirstPerfect', () => {
    expect(COACH_KEYS.parryFirstPerfect).toBe('parry_first_perfect');
    expect(createMaxedSave().seenCoachMarks).toContain('parry_first_perfect');
    const save = createSaveBefore('1-2'), lvl12 = getLevel('1-2'), baseRun = createRun(lvl12, save, { seed: 42 });
    const run: RunState = {
      ...baseRun, status: 'won', endReason: 'defeated',
      roundStats: { ...baseRun.roundStats, allDifferentMatches: 1 }, fightMetrics: { ...baseRun.fightMetrics, rainbows: 4 },
    };
    const updated = applyLevelResult(save, lvl12, 1, 0, run).save;
    expect(updated.bountyStats.fighterWins['Orange Tabby']).toBe((save.bountyStats.fighterWins['Orange Tabby'] ?? 0) + 1);
    expect(updated.bountyStats.rainbowSets).toBe((save.bountyStats.rainbowSets ?? 0) + 4);
  });
});

describe('Phase-B Onboarding: Spotlights, BountyBoard & Map banner', () => {
  it('splits bonus card spotlights cleanly, fixes Armory/Map/Dud/SkillTree/Spire copy, and fixes 1-4 map banner', () => {
    const byId = Object.fromEntries(SPOTLIGHT_CATALOG.map(t => [t.id, t]));
    const copyOf = (id: string) => byId[id].steps.map(s => `${s.title} ${s.body}`).join(' ');
    expect(copyOf('combat_gold_card')).toMatch(/gold/i);
    expect(copyOf('combat_gold_card')).not.toMatch(/Holo|Power|Wild/i);
    expect(copyOf('combat_pinata_card')).toMatch(/Piñata/i);
    expect(copyOf('combat_pinata_card')).not.toMatch(/Magnet/i);
    expect(copyOf('combat_marked_cards')).not.toMatch(/Magnet/i);
    expect(copyOf('adv_armory_and_evolutions')).not.toMatch(/\bBurn\b|manage its Evolutions|timed Evolutions/i);
    expect(byId.adv_map_intro.steps.at(-1)!.ctaLabel).toBe('Got it!');
    expect(byId.adv_map_intro.steps.map(s => s.body).join(' ')).not.toMatch(/Skill Tree/i);
    expect(byId.combat_hazard_dud.steps.map(s => s.body).join(' ')).toContain('SWAP 1♥');
    expect(byId.combat_hazard_dud.steps.map(s => s.body).join(' ')).not.toMatch(/Emergency Redraw/i);
    expect(copyOf('spire_setup_intro')).not.toMatch(/3-Act|across 3 Acts/i);
    expect(companionMapGreeting(createSaveBefore('1-4'), getLevel('1-4'), 9)).not.toMatch(/Weapon Belt/i);

    const baseCard = { id: 'c1', shape: 'oval' as const, color: 'red' as const, number: 1 as const, shading: 'solid' as const, selected: false };
    expect(specialBonusTourIdForKind(specialBonusKindOfCard({ ...baseCard, bonusMoney: 3 })!)).toBe('combat_gold_card');
    expect(specialBonusTourIdForKind(specialBonusKindOfCard({ ...baseCard, bonusPoints: 5 })!)).toBe('combat_power_holo_card');
    expect(specialBonusTourIdForKind(specialBonusKindOfCard({ ...baseCard, holo: true })!)).toBe('combat_power_holo_card');
    expect(specialBonusTourIdForKind(specialBonusKindOfCard({ ...baseCard, isWild: true })!)).toBe('combat_wild_card');
  });

  it('keeps bounty:tabs mounted in BountyBoard even when fewer than 8 bounties are unlocked', () => {
    const view = render(wrap(<BountyBoard save={{ ...createSaveBefore('1-4'), bountiesUnlocked: true, armory: ['blast-powder'] }} onClose={jest.fn()} />));
    for (const id of ['bounty-filter-open', 'bounty-filter-equipped', 'bounty-filter-done']) expect(view.getByTestId(id)).toBeTruthy();
    view.unmount();
  });

  it('gates Skill Tree star badges on AdventureMap until Skill Tree unlocks (1-6 / skill_tree)', () => {
    const viewPre = render(wrap(<AdventureMap save={{ ...createSaveBefore('1-4'), seenMechanics: ['all_same', 'hearts', 'all_different'] }} onSelectLevel={jest.fn()} onOpenCamp={jest.fn()} onOpenGuide={jest.fn()} onExit={jest.fn()} />));
    expect(collectAllText(viewPre.toJSON())).not.toMatch(/Skill Tree/i);
    viewPre.unmount();
  });
});

describe('Phase-B Onboarding: Campaign, Lessons, Coach, Mechanics, FieldGuide & Copy', () => {
  it('moves 1-5F to branch off 1-6 and gates all 5 bonus trials on their parent level’s designated objective (not fighter ownership)', () => {
    expect(getLevel('1-5F').branchOf).toBe('1-6');
    const maxed = createMaxedSave();
    for (const [id, owner] of [['1-5F', 'Sly Fox'], ['2-5C', 'Corgi'], ['2-8B', 'Panda'], ['2-9P', 'Emperor Penguin'], ['3-5P', 'Axolotl']] as [string, AdventureSave['selectedFighter']][]) {
      const lvl = getLevel(id);
      const reqId = branchUnlockChallengeId(lvl)!;
      const parentId = lvl.branchOf!;
      // Without completing the parent's designated challenge, the branch stays hidden even with all fighters unlocked
      expect(isPathHidden(lvl, { ...maxed, completedChallenges: { ...maxed.completedChallenges, [parentId]: (maxed.completedChallenges?.[parentId] ?? []).filter(c => c !== reqId) } })).toBe(true);
      // With the parent's designated challenge completed, it opens even without owning the themed fighter
      expect(isPathHidden(lvl, { ...maxed, unlockedFighters: maxed.unlockedFighters.filter(f => f !== owner) })).toBe(false);
    }
  });

  it('fixes coach 1-3 All Unique tip, parryOnboardingCallout isInPerfectWindow, Evolution Lab loss tip gating, and 2-1/2-2 lessons', () => {
    expect(computeLiveGuidance(createRun(getLevel('1-3'), createSaveBefore('1-3'), { seed: 13 }), { seenIntro: false })?.message)
      .toBe('All Unique Match: 3 different shapes AND 3 different colors!');

    const spec18 = resolveParrySpec(getLevel('1-8'))!;
    const parryBase = { spec: spec18, phase: 'windup' as const, durationMs: 18500, perfectStartPct: 0.40, perfectEndPct: 0.65, warned: true, stallsUsed: 0, parries: 0, perfectParries: 0 };
    const seen = { seenWindup: true, seenPerfect: false, seenCounter: false };
    expect(parryOnboardingCallout({ ...parryBase, msLeft: 8500 }, seen)?.key).toBe(COACH_KEYS.parryFirstPerfect);
    expect(parryOnboardingCallout({ ...parryBase, msLeft: 300 }, seen)).toBeNull();

    const save16 = { ...createSaveBefore('1-7'), unlockedWeaponEvolutions: [] };
    expect(diagnoseResultTip(getLevel('1-6'), { ...createRun(getLevel('1-6'), save16, { seed: 6 }), mistakes: 0 }, 0, save16)?.text ?? '').not.toMatch(/Evolution Lab/i);

    const save21: AdventureSave = { ...createSaveBefore('2-1'), unlockedWeaponEvolutions: [STARTER_EVOLUTION_ID], equippedEvolutions: { 'blast-powder': STARTER_EVOLUTION_ID } };
    expect(lessonsDueBefore(getLevel('2-1'), save21).some(p => p.mechanic.id === 'evolutions')).toBe(false);
    const adaptive = buildAdaptiveEvolutionMechanic(save21);
    expect(adaptive.tagline).toContain('Marked Column');
    expect(adaptive.body.join(' ')).not.toMatch(/18s|Cluster Charge/i);
  });

  it('syncs mechanics.ts fighter numbers to passives.ts and sweeps workshop/evolutions/guide/copy', () => {
    const bodyChecks: [keyof typeof MECHANICS, string[]][] = [
      ['fighter_fire', ['within 6.5 seconds', '+5 base damage each, up to +15', '+15 base damage and ×1.50']],
      ['fighter_growth', ['every 5th manual match', '1 Shield']],
      ['fighter_cairn', ['15% less damage', 'Double']],
      ['fighter_drake', ['8s', '+15 damage', '20% less damage', '×0.80']],
      ['fighter_prism', ['more differing features in a row', '15% less damage']],
      ['fighter_raccoon', ['every 2 honest manual matches', '+12 & ×1.35']],
      ['fighter_octopus', ['2.5s', '×1.30', '+30%']],
      ['fighter_monkey', ['half', 'Triple Damage']],
      ['fighter_storm', ['9s Storm', 'up to ×5 damage', 'up to ×30 damage', '15% less']],
      ['fighter_hare', ['1.8s–5.2s', '+20 & ×1.50']],
    ];
    for (const [k, needles] of bodyChecks) {
      const joined = MECHANICS[k].body.join(' ');
      for (const n of needles) expect(joined).toContain(n);
    }
    expect(MECHANICS.fighter_viper.title).toContain('Slow Stretch');
    expect(MECHANICS.all_different.body.join(' ')).not.toMatch(/Rainbow Charm/i);
    expect(MECHANICS.attr_number.body.join(' ')).toMatch(/12/);
    expect(MECHANICS.workshop.body.join(' ')).not.toMatch(/Evo Time|Evolution|6th/i);
    expect(MECHANICS.evolutions.body.join(' ')).not.toMatch(/18s|Cluster Charge|timed/i);

    expect(WEAPON_GUIDE['rainbow-charm'].tip).not.toMatch(/Clarity Lens/i);
    expect(WEAPON_GUIDE.pinata.tip.toLowerCase()).not.toContain('armored');
    expect(ADVENTURE_WEAPONS.find(w => w.id === 'pinata')!.description.toLowerCase()).not.toContain('armored');
    expect(weaponStatLines(getArmoryWeapon('blast-powder')!).some(r => /Extra blast damage \(\+2 base\)/i.test(r.label))).toBe(true);
    expect(UPGRADES.find(u => u.id === 'charm_belt')?.name).toBe('Weapon Belt');
    expect(STORY.welcome[0].body).not.toMatch(/5 friends/i);
    expect(STORY.welcome[1].body).not.toMatch(/on the road/i);
    for (const role of WEAPON_ROLES) expect(`${role.label} ${role.blurb}`).not.toMatch(/\bSets?\b/);
    expect(SYNERGY_ATTR_META.prism.description).not.toMatch(/Rainbow Strike|\bSets?\b/);

    for (const enemy of [createSunnyGecko(), createGoldenMole(), createNightOwl(), createWildGoose(), createOneEyedTerror(), createAncientDragon()]) {
      expect(enemy.defeatConditionText).not.toMatch(/\bSets?\b|Rainbow Strike/);
    }

    const demoClip = render(<WeaponDemoClip weaponId="rainbow-charm" compact />);
    expect(collectAllText(demoClip.toJSON())).not.toMatch(/\bTrios?\b/i);
    demoClip.unmount();

    const ending = render(wrap(<StoryEndingModal visible save={createMaxedSave()} onDone={jest.fn()} />));
    expect(collectAllText(ending.toJSON())).not.toMatch(/\bSets?\b/);
    ending.unmount();

    const guide = render(wrap(<FieldGuide save={createNewSave()} onClose={jest.fn()} />));
    expect(collectAllText(guide.toJSON())).not.toMatch(/Understudy|Starfall Cauldron|Burn|Holo|Echoes|\+1 ♥|\bSets?\b|two passives/);
    guide.unmount();

    const guideMax = render(wrap(<FieldGuide save={createMaxedSave()} onClose={jest.fn()} />));
    const guideMaxText = collectAllText(guideMax.toJSON());
    expect(guideMaxText).toContain('+2 Hearts');
    expect(guideMaxText).not.toMatch(/♥|\bSets?\b|two passives/);
    guideMax.unmount();

    const intro = render(wrap(<StoryIntro fighter="Orange Tabby" onDone={jest.fn()} />));
    fireEvent.press(intro.getByTestId('story-next'));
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
  beforeEach(() => { jest.useFakeTimers(); mockKvStore.clear(); });
  afterEach(() => { act(() => { jest.clearAllTimers(); }); jest.useRealTimers(); jest.restoreAllMocks(); });

  const makeMockSpotlight = (opts?: { seenIds?: string[]; disabledAll?: boolean }) => {
    const seen = new Set<string>(opts?.seenIds ?? []), registered = new Set<string>(), triggered: string[] = [];
    const ctx: SpotlightContextValue = {
      persisted: { version: 1, seenIds: [...seen], disabledAll: Boolean(opts?.disabledAll) },
      isActive: false, isBlockingActive: false, session: null, speaker: 'Orange Tabby', setSpeaker: jest.fn(), autoEnabled: true, setAutoEnabled: jest.fn(),
      triggerTour: jest.fn((tourId: string, triggerOpts?: { force?: boolean }) => {
        if (!triggerOpts?.force && (opts?.disabledAll || seen.has(tourId))) return false;
        triggered.push(tourId); seen.add(tourId); return true;
      }),
      next: jest.fn(), back: jest.fn(), skip: jest.fn(), exitAllTutorials: jest.fn(), dismissTransient: jest.fn(),
      setGuidesDisabled: jest.fn(), resetAllGuides: jest.fn(), markSeen: jest.fn((id: string) => { seen.add(id); }),
      registerTarget: jest.fn(entry => { registered.add(entry.id); }), unregisterTarget: jest.fn((id: string) => { registered.delete(id); }),
      hasTarget: (id: string) => registered.has(id), notifyTargetActivated: jest.fn(), remeasure: jest.fn(),
      registerPortalHost: jest.fn(), unregisterPortalHost: jest.fn(), activePortalHostId: null,
      tourState: { status: 'idle' } as unknown as SpotlightContextValue['tourState'],
    };
    jest.spyOn(SpotlightContextModule, 'useSpotlightOptional').mockReturnValue(ctx);
    return { ctx, registered, triggered };
  };

  it('disables premature camp:tab-fighters, camp:tab-bounties, and camp:tab-armory targets after 1-3 (1 fighter, 3 weapons) and never fires adv_camp_fighters', () => {
    const { registered, triggered } = makeMockSpotlight();
    const saveAfter13: AdventureSave = {
      ...createSaveBefore('1-4'), unlockedFighters: ['Orange Tabby'],
      armory: ['blast-powder', 'pinata', 'prismatic-ray'], charms: ['blast-powder', 'pinata', 'prismatic-ray'],
      workshopUnlocked: true, bountiesUnlocked: false,
    };
    const view = render(wrap(<Camp save={saveAfter13} onChange={jest.fn()} onClose={jest.fn()} />));
    act(() => { jest.advanceTimersByTime(400); });
    expect(registered.has('camp:tab-workshop')).toBe(true);
    for (const k of ['camp:tab-fighters', 'camp:tab-armory', 'camp:tab-bounties']) expect(registered.has(k)).toBe(false);
    expect(triggered).toEqual(['adv_camp_hub']);
    expect(triggered).not.toContain('adv_camp_fighters');
    view.unmount();
  });

  it('enables camp:tab-fighters and triggers adv_camp_fighters once a 2nd fighter is rescued (1-4), and keeps Camp Help (?) visible even after seen', () => {
    const { registered, triggered } = makeMockSpotlight({ seenIds: ['adv_camp_hub'] });
    const view = render(wrap(<Camp save={{ ...createSaveBefore('1-5'), unlockedFighters: ['Orange Tabby', 'Sly Fox'], workshopUnlocked: true }} onChange={jest.fn()} onClose={jest.fn()} />));
    act(() => { jest.advanceTimersByTime(400); });
    expect(registered.has('camp:tab-fighters')).toBe(true);
    expect(triggered).toContain('adv_camp_fighters');
    expect(view.getByTestId('camp-help-btn')).toBeTruthy();
    view.unmount();
  });

  it('triggers adv_armory_evolutions when focusing a weapon with unlocked evolutions after adv_armory_and_evolutions is seen', () => {
    const { registered, triggered } = makeMockSpotlight({ seenIds: ['adv_armory_and_evolutions'] });
    const view = render(wrap(<Camp save={{ ...createSaveBefore('2-1'), unlockedWeaponEvolutions: [STARTER_EVOLUTION_ID], equippedEvolutions: { 'blast-powder': STARTER_EVOLUTION_ID } }} initialTab="armory" onChange={jest.fn()} onClose={jest.fn()} />));
    act(() => { jest.advanceTimersByTime(400); });
    expect(triggered).not.toContain('adv_armory_evolutions');
    fireEvent.press(view.getByTestId('camp-armory-blast-powder'));
    act(() => { jest.advanceTimersByTime(400); });
    expect(registered.has('armory:evolutions')).toBe(true);
    expect(triggered).toContain('adv_armory_evolutions');
    view.unmount();
  });

  it('does not auto-chain adv_camp_nudge on AdventureMap and keeps map-help-btn visible on returning campaigns', () => {
    const { triggered } = makeMockSpotlight({ seenIds: ['adv_map_intro'] });
    const view = render(wrap(<AdventureMap save={createSaveBefore('1-7')} onSelectLevel={jest.fn()} onOpenCamp={jest.fn()} onOpenGuide={jest.fn()} onExit={jest.fn()} />));
    act(() => { jest.advanceTimersByTime(500); });
    expect(triggered).not.toContain('adv_camp_nudge');
    expect(view.getByTestId('map-help-btn')).toBeTruthy();
    view.unmount();
  });

  it('skips adv_level_preview on 1-4 deferCharmLesson and never triggers retired cauldron spotlight on World 2+', () => {
    const p14 = makeMockSpotlight();
    const v14 = previewOf(getLevel('1-4'), { ...createSaveBefore('1-4'), armory: ['blast-powder', 'pinata', 'snowball'], charms: ['blast-powder', 'pinata', 'snowball'] });
    act(() => { jest.advanceTimersByTime(450); });
    expect(p14.registered.has('preview:lesson')).toBe(false);
    expect(p14.triggered).not.toContain('adv_level_preview');
    v14.unmount(); jest.restoreAllMocks();

    const pRich = makeMockSpotlight({ seenIds: ['adv_level_preview'] });
    const vRich = previewOf(getLevel('2-1'), { ...createSaveBefore('2-1'), coins: 200, coinsUnlocked: true });
    act(() => { jest.advanceTimersByTime(450); });
    expect(pRich.triggered).toEqual([]);
    expect(vRich.queryByTestId('preview-cauldron')).toBeNull();
    vRich.unmount();
  });

  it('registers bounty:first-card on focusedBounty when deep-linked and keeps bounty-help-btn visible after seen', () => {
    const { registered } = makeMockSpotlight({ seenIds: ['adv_bounty_board'] });
    const view = render(wrap(<BountyBoard save={{ ...createSaveBefore('2-1'), bountiesUnlocked: true, armory: ['blast-powder'] }} highlightBountyId="bounty_blast_powder_1" onClose={jest.fn()} />));
    expect(view.getByTestId('bounty-focused-rail')).toBeTruthy();
    expect(registered.has('bounty:first-card')).toBe(true);
    expect(view.getByTestId('bounty-help-btn')).toBeTruthy();
    view.unmount();
  });
});
