import React from 'react';
import { act, fireEvent, render, renderHook } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import AdventureMode from '@/adventure/AdventureMode';
import StoryIntro from '@/adventure/components/StoryIntro';
import StoryEndingModal from '@/adventure/components/StoryEndingModal';
import UnlockReveal from '@/adventure/components/UnlockReveal';
import MechanicIntro from '@/adventure/components/MechanicIntro';
import DefeatOverlay from '@/adventure/components/DefeatOverlay';
import ParryPreviewCard from '@/adventure/components/ParryPreviewCard';
import LevelResults from '@/adventure/components/LevelResults';
import AdventureRun from '@/adventure/components/AdventureRun';
import { EvolutionCutIn, scriptFor, useAnchors, useFightFx } from '@/adventure/fx';
import { starsLandedMs } from '@/adventure/components/ui';
import { STORY, STORY_BOSS_CALLBACKS, STORY_CAPTIVE_FRIENDS, STORY_RAIDER_TAUNTS, getStoryIntroBackdrop, registerStoryIntroBackdrop } from '@/adventure/data/story';
import { MECHANICS } from '@/adventure/data/mechanics';
import { WEAPON_EVOLUTIONS, getWeaponEvolution } from '@/adventure/data/evolutions';
import { BOUNTIES } from '@/adventure/data/bounties';
import { getArmoryWeapon } from '@/adventure/data/armory';
import { getLevel, LEVELS, PRACTICE_LEVELS } from '@/adventure/data/levels';
import { getParryArchetype, resolveParrySpec } from '@/adventure/data/parry';
import { SURGE_RULES } from '@/adventure/data/rules';
import { buildAdaptiveEvolutionMechanic, lessonsDueBefore, taughtOnPreview } from '@/adventure/lessons';
import { bossUnlockedCharmSlots, charmSlotsOf } from '@/adventure/loadout';
import { applyLevelResult, COACH_KEYS, createMaxedSave, createNewSave, createSaveBefore, markEndingSeen, STARTER_EVOLUTION_ID } from '@/adventure/progress';
import { createRun, runReducer } from '@/adventure/engine/run';
import {
  assistStepsFor, companionVoice, computeLiveGuidance, diagnoseResultTip, EVO_ALMOST_COACH_KEY, evoAlmostOnboardingCallout,
  fightRemarks, foeMidFightBark, parryOnboardingCallout, resolvePracticeFeatures, resolvePracticeLevel,
  shouldShowDamageNumbers, WEAPON_SLOT_UNLOCK_COACH_KEY, weaponSlotUnlockCoachLine,
} from '@/adventure/coach';
import type { RunEvent, RunState } from '@/adventure/types';

const mockKvStore = new Map<string, string>();
const mockSfx = jest.fn();
const mockBandCue = jest.fn();
const mockBandEvolve = jest.fn();
const mockBandFinale = jest.fn();

jest.mock('@/utils/storage', () => ({
  storage: { getString: (k: string) => mockKvStore.get(k), set: (k: string, v: string) => { mockKvStore.set(k, v); }, remove: (k: string) => { mockKvStore.delete(k); } },
  MusicStorage: { hasValue: () => false, get: () => true, set: () => undefined, subscribe: () => () => undefined },
  SoundStorage: { get: () => true, subscribe: () => () => undefined },
}));

jest.mock('@/audio', () => {
  const band = new Proxy(
    { inFight: false, gridMs: 62.5, cue: (...a: unknown[]) => mockBandCue(...a), evolve: (...a: unknown[]) => mockBandEvolve(...a), finale: (...a: unknown[]) => mockBandFinale(...a) } as Record<string, unknown>,
    { get: (t, k: string) => (k in t ? t[k] : k === 'playCutInEvolve' || k === 'playWeaponPickReelStop' ? undefined : () => undefined) }
  );
  return { sfx: (...a: unknown[]) => mockSfx(...a), music: band, band, setMusicEnabled: () => undefined, setSfxOverride: () => undefined };
});

jest.mock('@/components/fighters', () => require('./testUtils/mockPresets').mockFighterView());
jest.mock('@/components/enemies', () => require('./testUtils/mockPresets').mockEnemyView());
jest.mock('@/components/weapons', () => require('./testUtils/mockPresets').mockWeaponView());
jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconView());
jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgProxy());

const noop = () => {};
const INSETS = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
const wrap = (node: React.ReactElement) => <SafeAreaProvider initialMetrics={INSETS}>{node}</SafeAreaProvider>;

describe('Wave 3B: [OB-05] & [OB-19] StoryIntro interactive Beat-3, snap-to-settled, Pause & 5 caged friends', () => {
  const PLATE_KEYS = ['intro-abduction', 'intro-keys', 'intro-hero'] as const;
  const shippedPlates = PLATE_KEYS.map(k => getStoryIntroBackdrop(k));
  beforeAll(() => { for (const k of PLATE_KEYS) registerStoryIntroBackdrop(k, null); });
  afterAll(() => { PLATE_KEYS.forEach((k, i) => registerStoryIntroBackdrop(k, shippedPlates[i])); });
  beforeEach(() => { jest.useFakeTimers(); mockSfx.mockClear(); mockBandCue.mockClear(); });
  afterEach(() => { act(() => { jest.clearAllTimers(); }); jest.useRealTimers(); });

  it('reconciles Alien Invasion Claw Pods + 5 caged friends + Golden Keys and snaps on early body tap before advancing', () => {
    expect(STORY_CAPTIVE_FRIENDS).toHaveLength(5);
    expect(STORY.welcome).toHaveLength(3);
    expect(STORY.welcome[0].body).toMatch(/aliens/i);
    expect(STORY.welcome[0].body).toMatch(/Claw Pods/i);
    expect(STORY.welcome[0].body).toMatch(/your friends/i);
    expect(STORY.welcome[0].body).not.toMatch(/5 friends/i);
    expect(STORY.welcome[0].body).toMatch(/Golden Keys/i);

    const screen = render(wrap(<StoryIntro fighter="Orange Tabby" onDone={jest.fn()} />));
    for (const friend of STORY_CAPTIVE_FRIENDS) expect(screen.getByTestId(`story-captive-${friend}`)).toBeTruthy();

    fireEvent.press(screen.getByTestId('story-body'));
    expect(screen.getByText(STORY.welcome[0].title)).toBeTruthy();
    fireEvent.press(screen.getByTestId('story-body'));
    expect(screen.getByText(STORY.welcome[1].title)).toBeTruthy();

    fireEvent.press(screen.getByTestId('story-pause'));
    expect(screen.getByTestId('story-paused-pill')).toBeTruthy();
    fireEvent.press(screen.getByTestId('story-paused-pill'));
    expect(screen.queryByTestId('story-paused-pill')).toBeNull();
  });

  it('launches straight into 1-1 from Beat 3 Let’s go! without premature 2-trait cards and keeps Skip visible', () => {
    const onDone = jest.fn();
    const screen = render(wrap(<StoryIntro fighter="Orange Tabby" onDone={onDone} />));
    fireEvent.press(screen.getByTestId('story-next'));
    fireEvent.press(screen.getByTestId('story-next'));

    expect(screen.getByTestId('story-skip')).toBeTruthy();
    expect(screen.queryByTestId('story-hero-card-0')).toBeNull();
    expect(screen.getByText(`“${STORY.welcome[2].title}”`)).toBeTruthy();
    expect(screen.getByText('Let’s go!')).toBeTruthy();
    expect(onDone).not.toHaveBeenCalled();

    fireEvent.press(screen.getByTestId('story-next'));
    expect(onDone).toHaveBeenCalledTimes(1);
  });
});

describe('Wave 3B: [OB-06] UnlockReveal immediate CTA responsiveness & Claim All', () => {
  beforeEach(() => { jest.useFakeTimers(); });
  afterEach(() => { act(() => { jest.clearAllTimers(); }); jest.useRealTimers(); });

  it('unlocks primary CTA right at SWAP_MS (~256ms, zero 340-420ms dead lock) and trims starsLandedMs', () => {
    expect(starsLandedMs(3)).toBe(1320);
    const onDone = jest.fn();
    const screen = render(wrap(
      <UnlockReveal unlocks={[{ kind: 'weapon', id: 'rainbow-charm', star: 2, firstWeapon: false }]} save={createSaveBefore('1-2')} onUseFighter={noop} onEquipCharm={noop} onDone={onDone} />
    ));
    fireEvent.press(screen.getByTestId('unlock-reveal'));
    act(() => { jest.advanceTimersByTime(300); });
    expect(screen.getByTestId('unlock-primary')).toBeTruthy();
    fireEvent.press(screen.getByTestId('unlock-primary'));
    act(() => { jest.advanceTimersByTime(500); });
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('renders Claim All on multi-unlock queues (including per-weapon evolution & boss weapon slot) and finishes immediately on tap', () => {
    const onDone = jest.fn();
    const screen = render(wrap(
      <UnlockReveal
        unlocks={[
          { kind: 'evolution', id: STARTER_EVOLUTION_ID, weaponId: 'blast-powder', star: 1, firstEvolution: true },
          { kind: 'weapon_slot', slotNumber: 4, levelId: '1-10', star: 1 },
          { kind: 'weapon', id: 'war-drum', star: 2, firstWeapon: false },
        ]}
        save={createSaveBefore('1-10')}
        onUseFighter={noop}
        onEquipCharm={noop}
        onDone={onDone}
      />
    ));
    const claimAll = screen.getByTestId('unlock-claim-all');
    expect(screen.getByText('Claim All (3)')).toBeTruthy();
    fireEvent.press(claimAll);
    expect(onDone).toHaveBeenCalledTimes(1);
  });
});

describe('Wave 3B: [OB-08] + [AU-13] Repeat EvolutionBanner, 200ms guard & mount audio', () => {
  beforeEach(() => { jest.useFakeTimers(); mockBandCue.mockClear(); mockBandEvolve.mockClear(); });
  afterEach(() => { act(() => { jest.clearAllTimers(); }); jest.useRealTimers(); });

  it('emits non-blocking banner segment for repeat per-weapon evolutions while keeping first-time cutIn blocking', () => {
    const evo = WEAPON_EVOLUTIONS[0];
    const ev: RunEvent = { id: 1, type: 'evolution_start', text: evo.id, source: `weapon:${evo.weaponId}` };

    expect(scriptFor([ev], { weapons: [] }).segments.some(s => s.kind === 'cutIn')).toBe(true);
    const repeatScript = scriptFor([ev], { weapons: [], bannerOnlyRecipes: new Set([evo.id]) });
    expect(repeatScript.segments.some(s => s.kind === 'banner')).toBe(true);
    expect(repeatScript.segments.some(s => s.kind === 'cutIn')).toBe(false);

    const { result } = renderHook(() => useFightFx({ anchors: useAnchors() }));
    act(() => result.current.play(repeatScript));
    expect(result.current.banner?.recipes).toEqual([evo.id]);
    expect(result.current.cutIn).toBeNull();
    expect(result.current.busy).toBe(false);
  });

  it('tightens single-weapon EvolutionCutIn guard to 200ms and fires mount audio fanfare', () => {
    const evo = WEAPON_EVOLUTIONS[0];
    const weapon = getArmoryWeapon(evo.weaponId);
    const onDone = jest.fn();
    const view = render(<EvolutionCutIn evolutions={[{ evolution: evo, weapon, durationSec: Math.round(evo.durationMs / 1000) }]} weapons={weapon ? [weapon] : []} size={{ w: 375, h: 700 }} onDone={onDone} />);
    expect(mockBandEvolve).toHaveBeenCalledWith(evo.id);

    fireEvent.press(view.getByTestId('evolution-cutin'));
    act(() => { jest.advanceTimersByTime(150); });
    expect(onDone).not.toHaveBeenCalled();

    act(() => { jest.advanceTimersByTime(70); });
    fireEvent.press(view.getByTestId('evolution-cutin'));
    act(() => { jest.advanceTimersByTime(120); });
    expect(onDone).toHaveBeenCalledTimes(1);
  });
});

describe('Wave 3B: [OB-09] & [OB-12] 2-2 taughtOnPreview, MechanicIntro Skip & updated per-weapon evolution/slot/bounty copy', () => {
  it('unifies 2-2 evolutions into taughtOnPreview and builds adaptive evolution lesson for player weapon', () => {
    const save22 = createSaveBefore('2-2');
    const lvl22 = getLevel('2-2');
    const due = lessonsDueBefore(lvl22, save22);
    expect(due.length).toBeGreaterThanOrEqual(1);
    expect(due.every(p => taughtOnPreview(p, lvl22))).toBe(true);

    const adaptive = buildAdaptiveEvolutionMechanic({ ...save22, charms: ['blast-powder'], unlockedWeaponEvolutions: [STARTER_EVOLUTION_ID], equippedEvolutions: { 'blast-powder': STARTER_EVOLUTION_ID } });
    const starterEvoName = getWeaponEvolution(STARTER_EVOLUTION_ID)!.name;
    expect(starterEvoName).toBe('Marked Column');
    expect(adaptive.tagline).toContain(starterEvoName);
    expect(adaptive.tagline).toContain('Blast Powder');
  });

  it('always renders Skip on MechanicIntro and Skip check on quiz steps', () => {
    const onClose = jest.fn();
    const mechWithQuiz = Object.values(MECHANICS).find(m => (m.quiz?.length ?? 0) > 0)!;
    const view = render(<MechanicIntro mechanic={mechWithQuiz} onClose={onClose} />);
    expect(view.getByTestId('mechanic-intro-skip')).toBeTruthy();

    let guard = 0;
    while (!view.queryByTestId('quiz-skip') && view.queryByTestId('mechanic-intro-ok') && guard++ < 10) fireEvent.press(view.getByTestId('mechanic-intro-ok'));
    expect(view.getByTestId('quiz-skip')).toBeTruthy();
    fireEvent.press(view.getByTestId('quiz-skip'));
    fireEvent.press(view.getByTestId('mechanic-intro-skip'));
    expect(onClose).toHaveBeenCalled();
  });

  it('documents per-weapon permanent/one-shot evolutions, W1/W2 4th & 5th weapon slots, 176 weapon-linked bounties, and waves pause copy', () => {
    const evoDemo = MECHANICS.evolutions.demo;
    expect(evoDemo?.type).toBe('icons');
    if (evoDemo?.type === 'icons') {
      expect(evoDemo.items.some(it => /∞|All Fight|Permanent/i.test(it.label))).toBe(true);
      expect(evoDemo.items.some(it => /15–28s|20s of power|18s/i.test(it.label))).toBe(false);
    }
    expect(MECHANICS.evolutions.coachMark?.on).toBe('evo_almost');
    expect(MECHANICS.evolutions.body.join(' ')).not.toMatch(/Catalyst|Power meter/i);

    expect(MECHANICS.charm_slots.body.join(' ')).toContain('World 1 Boss (1-10)');
    expect(MECHANICS.charm_slots.body.join(' ')).toContain('World 2 Boss (2-10)');
    const freshSave = createNewSave();
    expect(bossUnlockedCharmSlots(freshSave)).toBe(0);
    expect(charmSlotsOf(freshSave)).toBe(3);
    expect(charmSlotsOf({ ...freshSave, stars: { '1-10': 1 } })).toBe(4);
    expect(charmSlotsOf({ ...freshSave, stars: { '1-10': 1, '2-10': 1 } })).toBe(5);
    expect(charmSlotsOf({ ...freshSave, stars: { '1-10': 1, '2-10': 1 }, upgrades: { charm_belt: 1 } })).toBe(6);

    expect(BOUNTIES).toHaveLength(215);
    expect(MECHANICS.bounty_board.body.join(' ')).toMatch(/\b\d+ Bounties\b/);
    expect(MECHANICS.bounty_board.body.join(' ')).not.toContain('Bounty Board on the map');
    expect(MECHANICS.waves.fightTips?.[0]?.text).toContain('clock pauses briefly');
    expect(MECHANICS.waves.fightTips?.[0]?.text).not.toContain('clock keeps running');

    const run22 = createRun(getLevel('2-2'), { ...createSaveBefore('2-2'), charms: ['blast-powder'], unlockedWeaponEvolutions: [STARTER_EVOLUTION_ID], equippedEvolutions: { 'blast-powder': STARTER_EVOLUTION_ID } }, { seed: 22 });
    const almostRun: RunState = { ...run22, weaponEvolutions: run22.weaponEvolutions.map((t, i) => (i === 0 ? { ...t, progress: t.target - 1, almostReady: true } : t)) };
    const almostCallout = evoAlmostOnboardingCallout(almostRun, { seenEvoAlmost: false });
    expect(almostCallout?.key).toBe(EVO_ALMOST_COACH_KEY);
    expect(almostCallout?.text).toContain('Blast Powder');
    expect(evoAlmostOnboardingCallout(almostRun, { seenEvoAlmost: true })).toBeNull();

    const slot4Line = weaponSlotUnlockCoachLine(4, 'Orange Tabby');
    const slot5Line = weaponSlotUnlockCoachLine(5, 'Sly Fox');
    expect(slot4Line.key).toBe(`${WEAPON_SLOT_UNLOCK_COACH_KEY}_4`);
    expect(slot4Line.text).toContain('4th weapon slot');
    expect(slot5Line.key).toBe(`${WEAPON_SLOT_UNLOCK_COACH_KEY}_5`);
    expect(slot5Line.text).toContain('5th weapon slot');
  });
});

describe('Wave 3B: [OB-10] & [OB-11] Parry onboarding, dynamic 1-4D & 3-1 Shading Surge safety net', () => {
  it('moves Timing Parry debut to 1-8, keeps 1-10 ANY timing, and introduces Specific Counter-Parry on 2-6', () => {
    expect(LEVELS).toHaveLength(61);
    expect(PRACTICE_LEVELS.map(l => l.id)).toEqual(['1-4D']);
    expect(resolveParrySpec(getLevel('1-5'))).toBeNull();
    expect(getParryArchetype('1-5')).toBeNull();
    expect(resolveParrySpec(getLevel('1-6'))).toBeNull();
    expect(resolveParrySpec(getLevel('1-7'))).toBeNull();
    expect(resolveParrySpec(getLevel('1-8'))?.counter).toEqual({ kind: 'any' });
    expect(resolveParrySpec(getLevel('1-10'))?.counter).toEqual({ kind: 'any' });
    expect(resolveParrySpec(getLevel('2-6'))?.counter).toEqual({ kind: 'shape', shape: 'oval' });
    expect(MECHANICS.set_parry).toBeDefined();
    expect(MECHANICS.counter_parry).toBeDefined();

    const spec18 = resolveParrySpec(getLevel('1-8'))!;
    const pBase = { phase: 'windup' as const, stallsUsed: 0, parries: 0, perfectParries: 0 };
    const windup = parryOnboardingCallout({ ...pBase, spec: spec18, msLeft: 9000, durationMs: 18500, warned: false }, { seenWindup: false, seenPerfect: false, seenCounter: false });
    expect(windup?.key).toBe(COACH_KEYS.parryFirstWindup);
    expect(windup?.text).toContain('Coin Swipe');

    const perfect = parryOnboardingCallout({ ...pBase, spec: spec18, msLeft: 2500, durationMs: 18500, warned: true }, { seenWindup: true, seenPerfect: false, seenCounter: false });
    expect(perfect?.key).toBe(COACH_KEYS.parryFirstPerfect);
    expect(perfect?.text).toContain('PERFECT COUNTER');

    const counterCb = parryOnboardingCallout({ ...pBase, spec: resolveParrySpec(getLevel('2-8'))!, msLeft: 8000, durationMs: 12000, warned: false }, { colorblind: true, seenWindup: true, seenPerfect: true, seenCounter: false });
    expect(counterCb?.key).toBe(COACH_KEYS.counterParryFirst);
    expect(counterCb?.text).toContain('(P)');

    expect(render(<ParryPreviewCard spec={spec18} isNew />).getByTestId('parry-new-badge')).toBeTruthy();
  });

  it('resolves 1-4D dynamically from unlocked traits/features and adds 3-1 Shading Surge 5s nudge', () => {
    const practice = getLevel('1-4D');
    const after14 = createSaveBefore('1-5');
    const resolvedEarly = resolvePracticeLevel(practice, after14);
    expect(resolvedEarly.rules.attributes).toEqual(['shape', 'color']);
    expect(resolvedEarly.rules.boardSize).toBe(9);
    expect(resolvedEarly.rules.startingHints).toBe(0);
    expect(resolvePracticeFeatures(practice, after14)?.has('hints')).toBe(false);
    expect(resolvePracticeFeatures(practice, after14)?.has('evolutions')).toBe(false);

    const after28 = createSaveBefore('2-9');
    const resolvedLate = resolvePracticeLevel(practice, after28);
    expect(resolvedLate.rules.attributes).toEqual(['shape', 'color', 'number']);
    expect(resolvedLate.rules.boardSize).toBe(12);
    expect(resolvedLate.rules.startingHints).toBe(3);
    expect(resolvePracticeFeatures(practice, after28)?.has('evolutions')).toBe(true);

    expect(shouldShowDamageNumbers(getLevel('1-1'), createNewSave())).toBe(false);
    expect(shouldShowDamageNumbers(getLevel('1-1'), { ...createNewSave(), stars: { '1-1': 1 } })).toBe(true);
    expect(shouldShowDamageNumbers(getLevel('1-3'), createNewSave())).toBe(true);
    expect(shouldShowDamageNumbers(getLevel('1-4'), createNewSave())).toBe(true);

    expect(assistStepsFor(getLevel('3-1'))).toEqual([]);
    const run31: RunState = {
      ...createRun(getLevel('3-1'), createSaveBefore('3-1'), { seed: 31 }),
      attributes: ['shape', 'color', 'number', 'shading'], elapsedMs: 52000, lastMatchAtMs: 45000,
      surge: { active: true, msLeft: SURGE_RULES.surgeMs - 6000, count: 1, sets: 0 },
    };
    const surgeNudge = computeLiveGuidance(run31, { seenIntro: true, surgeGuidedCount: 0 });
    expect(surgeNudge?.kind).toBe('rescue');
    expect(surgeNudge?.glowIds).toHaveLength(1);
    expect(surgeNudge?.message).toContain('Trait Surge');
  });
});

describe('Wave 3B: [OB-13] & [OB-17] DefeatOverlay instant retry, Closest Yet! bar & context-aware tips', () => {
  it('never recommends Number on 2-trait levels, Skill Tree before 1-7, or unowned Rainbow Charm', () => {
    const save12 = createSaveBefore('1-2');
    const lvl12 = getLevel('1-2');
    const base12 = createRun(lvl12, save12, { seed: 12 });

    const mistakeTip = diagnoseResultTip(lvl12, { ...base12, mistakes: 5 }, 0, save12);
    expect(mistakeTip?.text).toContain('Color');
    expect(mistakeTip?.text).toContain('Shape');
    expect(mistakeTip?.text).not.toContain('Number');
    expect(diagnoseResultTip(lvl12, { ...base12, mistakes: 0 }, 0, save12)?.text).not.toContain('Skill Tree');
    expect(diagnoseResultTip(lvl12, { ...base12, mistakes: 0 }, 1, save12)?.text ?? '').not.toContain('Rainbow Charm');

    const maxed = { ...createMaxedSave(), charms: [] };
    const lvl22 = getLevel('2-2');
    const evoTip = diagnoseResultTip(lvl22, { ...createRun(lvl22, maxed, { seed: 22 }), weaponEvolutions: [], mistakes: 0 }, 0, maxed);
    expect(evoTip?.quickAction?.kind).toBe('open_armory');
    expect(evoTip?.quickAction?.label).toBe('Tune Evolutions');
  });

  it('renders DefeatOverlay with Closest Yet! bar, hidden purse, 1-tap Arm & Retry, Tailwind toggle, and instant RETRY', () => {
    const lvl12 = getLevel('1-2');
    const save12 = { ...createSaveBefore('1-2'), coinsUnlocked: false, consecutiveLosses: { '1-2': 1 } };
    const run12: RunState = { ...createRun(lvl12, save12, { seed: 12 }), status: 'lost', endReason: 'hearts', hearts: 0, foeHp: 4, foeMaxHp: 42, matches: 4 };
    const res = applyLevelResult(save12, lvl12, 0, 0, run12);
    expect(res.isClosestYet).toBe(true);
    expect(res.hiddenPurseDeposited).toBeGreaterThanOrEqual(5);

    const onRetry = jest.fn(), onFullBreakdown = jest.fn(), onToggleTailwind = jest.fn();
    const props = { level: lvl12, run: run12, onRetry, onFullBreakdown, onCamp: noop, onMap: noop, onToggleTailwind };
    const screen = render(wrap(<DefeatOverlay {...props} result={res} />));
    expect(screen.getByTestId('defeat-overlay')).toBeTruthy();
    expect(screen.getByTestId('defeat-near-miss')).toBeTruthy();
    expect(screen.getByTestId('defeat-closest-bar')).toBeTruthy();
    // Hidden purse notice shows on pre-1-3 losses whenever coins are deposited (coinsUnlocked is false before 1-3!)
    expect(screen.getByTestId('defeat-hidden-purse')).toBeTruthy();
    expect(screen.getByTestId('defeat-tailwind-toggle')).toBeTruthy();

    fireEvent.press(screen.getByTestId('defeat-tailwind-toggle'));
    expect(onToggleTailwind).toHaveBeenCalledWith(true);
    fireEvent.press(screen.getByTestId('defeat-retry'));
    expect(onRetry).toHaveBeenCalledTimes(1);
    fireEvent.press(screen.getByTestId('defeat-breakdown'));
    expect(onFullBreakdown).toHaveBeenCalledTimes(1);
    screen.unmount();

    const screenCoins = render(wrap(<DefeatOverlay {...props} result={{ ...res, save: { ...res.save, coinsUnlocked: true } }} />));
    expect(screenCoins.getByTestId('defeat-hidden-purse')).toBeTruthy();
  });
});

describe('Wave 3B: [OB-15], [OB-16], [OB-19], [OB-20] & [TP-17] Voiced quips, auto-wave, 5-5 Ending & Overlay Mutex', () => {
  beforeEach(() => { mockKvStore.clear(); jest.useFakeTimers(); mockBandFinale.mockClear(); });
  afterEach(() => { act(() => { jest.clearAllTimers(); }); jest.useRealTimers(); });

  it('gives every fighter distinct mid-fight combat quips and boss barks, plus Raider/Boss story callbacks', () => {
    const fighters = ['Orange Tabby', 'Sly Fox', 'Emperor Penguin', 'Panda', 'Corgi', 'Axolotl'] as const;
    expect(new Set(fighters.map(f => companionVoice(f).halfway)).size).toBe(6);

    const run12 = createRun(getLevel('1-2'), { ...createSaveBefore('1-2'), selectedFighter: 'Corgi' }, { seed: 2 });
    expect(fightRemarks({ ...run12, foeHp: run12.foeMaxHp / 2 }, false)[0].text).toBe(companionVoice('Corgi').halfway);

    const bossRun = createRun(getLevel('1-10'), createMaxedSave(), { seed: 10 });
    expect(foeMidFightBark({ ...bossRun, foeHp: bossRun.foeMaxHp / 2 })?.key).toBe('foe-half-0');
    expect(STORY_RAIDER_TAUNTS['1-10']).toMatch(/Golden Pod Keys/i);
    expect(STORY_RAIDER_TAUNTS['2-3']).toMatch(/Pod Keys/i);
    expect(STORY_BOSS_CALLBACKS['5-5']).toMatch(/All the Brains/i);
    expect(STORY_BOSS_CALLBACKS['5-5B']).toMatch(/Nebula Tri-Hydra/i);
    expect(STORY_BOSS_CALLBACKS['5-5C']).toMatch(/Chrono-Architect Zero/i);
  });

  it('caps mechanic-intro opening taunt at 900ms on 1-2 and auto-advances waves without a mid-wave shop modal', () => {
    const screen12 = render(wrap(<AdventureRun level={getLevel('1-2')} save={createSaveBefore('1-2')} seed={12} onFinish={noop} onQuit={noop} onRestart={noop} onCoachMarkSeen={noop} />));
    expect(screen12.getByTestId('run-foe-taunt')).toBeTruthy();
    act(() => { jest.advanceTimersByTime(950); });
    expect(screen12.queryByTestId('run-foe-taunt')).toBeNull();
    screen12.unmount();

    for (const id of ['3-3', '3-4'] as const) {
      const runW = createRun(getLevel(id), createSaveBefore(id), { seed: 33 });
      expect(runReducer({ ...runW, foeHp: 0 }, { type: 'TICK', ms: 250 }).status).toBe('intermission');
    }
  });

  it('renders 5-5 StoryEndingModal through all 3 beats (Star Restored, Reunion, Credits + Summit torch-pass)', () => {
    const save = createMaxedSave();
    const onDone = jest.fn(), onOpenSummit = jest.fn();
    const view = render(wrap(<StoryEndingModal visible save={save} onDone={onDone} onOpenSummit={onOpenSummit} />));
    expect(view.getByTestId('story-ending-modal')).toBeTruthy();
    expect(mockBandFinale).toHaveBeenCalledWith(true);

    fireEvent.press(view.getByTestId('ending-next'));
    for (const id of ['ending-crew-grid', 'ending-stat-stars', 'ending-stat-favorite', 'ending-stat-sets']) expect(view.getByTestId(id)).toBeTruthy();
    for (const f of save.unlockedFighters) expect(view.getByTestId(`ending-crew-${f}`)).toBeTruthy();

    fireEvent.press(view.getByTestId('ending-next'));
    expect(view.getByTestId('ending-credits-card')).toBeTruthy();
    fireEvent.press(view.getByTestId('ending-summit'));
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(onOpenSummit).toHaveBeenCalledTimes(1);
    expect(markEndingSeen({ ...save, endingSeen: false }).endingSeen).toBe(true);
  });

  it('[TP-17] never auto-pops UnlockReveal over Results, gates Map behind See Rewards, and triggers 5-5 ending on Results', () => {
    const save14 = createSaveBefore('1-4'), lvl14 = getLevel('1-4');
    const won14: RunState = { ...createRun(lvl14, save14, { seed: 4 }), status: 'won', endReason: 'defeated', foeHp: 0, challengeMet: true };
    const screen = render(wrap(<AdventureMode initialSave={save14} devResult={{ levelId: '1-4', run: won14, stars: 3 }} onExit={noop} />));
    act(() => { jest.advanceTimersByTime(5000); });
    expect(screen.queryByTestId('unlock-modal')).toBeNull();
    expect(screen.queryByTestId('results-map')).toBeNull();
    expect(screen.getByTestId('results-claim-rewards')).toBeTruthy();
    fireEvent.press(screen.getByTestId('results-claim-rewards'));
    expect(screen.getByTestId('unlock-modal')).toBeTruthy();
    screen.unmount();

    const save55 = createSaveBefore('5-5'), lvl55 = getLevel('5-5');
    const won55: RunState = { ...createRun(lvl55, save55, { seed: 55 }), status: 'won', endReason: 'defeated', foeHp: 0, challengeMet: true };
    const onWatchEnding = jest.fn();
    const res55 = render(wrap(
      <LevelResults level={lvl55} run={won55} stars={3} result={applyLevelResult(save55, lvl55, 3, 0, won55)} unlocksRevealed nextLevel={null} nextUnlocked={false} onRetry={noop} onNext={noop} onMap={noop} onCamp={noop} onWatchEnding={onWatchEnding} />
    ));
    expect(res55.getByText(STORY_BOSS_CALLBACKS['5-5'])).toBeTruthy();
    fireEvent.press(res55.getByTestId('results-watch-ending'));
    expect(onWatchEnding).toHaveBeenCalledTimes(1);
  });
});
