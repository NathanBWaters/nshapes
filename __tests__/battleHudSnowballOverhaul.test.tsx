import React from 'react';
import { StyleSheet } from 'react-native';
import { act, render, within } from '@testing-library/react-native';
import {
  ChallengeStrip,
  CompactChallengePill,
  HpBar,
  MovesLeftBadge,
  hpSegmentCount,
} from '@/adventure/components/BattleHudShared';
import {
  GearChips,
  buildBeltLiveBadges,
  gearModifiers,
  hasTrickGearChips,
} from '@/adventure/components/GearChips';
import { getArmoryWeapon } from '@/adventure/data/armory';
import { getLevel } from '@/adventure/data/levels';
import { weaponGuide } from '@/adventure/data/weaponGuide';
import { evaluateChallenge, isPreservationChallenge } from '@/adventure/engine/challenges';
import { createRun } from '@/adventure/engine/run';
import { AnchorsProvider, GearBelt, useAnchors } from '@/adventure/fx';
import { createNewSave } from '@/adventure/progress';
import { direct } from '@/audio/director';
import { moodOf } from '@/audio/fightAudio';
import { __setAppActiveForTests } from '@/utils/appLifecycle';

const mockBandCue = jest.fn();
jest.mock('@/audio', () => ({
  band: { cue: (...a: unknown[]) => mockBandCue(...a), inFight: false, gridMs: 62.5 },
  sfx: jest.fn(),
  sound: { play: jest.fn() },
}));

const reanimCalls = {
  withSpring: [] as unknown[][],
  withSequence: [] as unknown[][],
  withRepeat: [] as unknown[][],
  cancelAnimation: [] as unknown[][],
};
jest.mock('react-native-reanimated', () => {
  const actual = jest.requireActual('react-native-reanimated');
  return {
    __esModule: true,
    ...actual,
    default: actual.default ?? actual,
    withSpring: (...a: unknown[]) => { reanimCalls.withSpring.push(a); return actual.withSpring(...a); },
    withSequence: (...a: unknown[]) => { reanimCalls.withSequence.push(a); return actual.withSequence(...a); },
    withRepeat: (...a: unknown[]) => { reanimCalls.withRepeat.push(a); return actual.withRepeat(...a); },
    cancelAnimation: (...a: unknown[]) => { reanimCalls.cancelAnimation.push(a); return actual.cancelAnimation(...a); },
  };
});

jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconTestIdText());
jest.mock('@/components/weapons', () => require('./testUtils/mockPresets').mockWeaponView('sized'));
jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgProxy());

const clearReanim = () => {
  reanimCalls.withSpring.length = 0;
  reanimCalls.withSequence.length = 0;
  reanimCalls.withRepeat.length = 0;
  reanimCalls.cancelAnimation.length = 0;
};

const BeltHost: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const anchors = useAnchors();
  return <AnchorsProvider value={anchors}>{children}</AnchorsProvider>;
};

describe('Battle HUD & Snowball Playtest Overhaul (Lane 3)', () => {
  beforeEach(() => {
    clearReanim();
    mockBandCue.mockClear();
    __setAppActiveForTests(true);
  });

  afterEach(() => {
    jest.useRealTimers();
    __setAppActiveForTests(true);
  });

  describe('1 & 2. Zero bounce on objectives + progressive goals disappear while preservation stays', () => {
    it('classifies preservation vs progressive challenge definitions accurately', () => {
      const save = { ...createNewSave(), stars: { '1-1': 3 } };
      const base = createRun(getLevel('1-2'), save, { seed: 7 });
      const run = { ...base, timeLeft: 60, stats: { ...base.stats, hints: 3 } };

      for (const def of [
        { kind: 'noMistakes' as const },
        { kind: 'fullHearts' as const },
        { kind: 'movesLeft' as const, n: 3 },
        { kind: 'timeLeft' as const, n: 20 },
        { kind: 'hintsLeft' as const, n: 1 },
      ]) {
        expect(isPreservationChallenge(def)).toBe(true);
        const prog = evaluateChallenge(run, def);
        expect(prog.isPreservation).toBe(true);
        expect(prog.met).toBe(true);
      }

      for (const def of [
        { kind: 'streak' as const, n: 4 },
        { kind: 'colorSets' as const, color: 'red' as const, n: 2 },
        { kind: 'rainbows' as const, n: 2 },
        { kind: 'bigHit' as const, n: 80 },
      ]) {
        expect(isPreservationChallenge(def)).toBe(false);
        const prog = evaluateChallenge(run, def);
        expect(prog.isPreservation).toBe(false);
        expect(prog.met).toBe(false);
      }
    });

    it('ChallengeStrip never runs spring-pop bounce on 250ms ticks or goal completion while preserving star chime', () => {
      jest.useFakeTimers();
      const view = render(
        <ChallengeStrip
          text="Make 4 matches in a row (best 0/4)"
          met={false}
          failed={false}
          isPreservation={false}
          secondaryGoal={{ text: 'Make 2 all-orange matches (0/2)', met: false, failed: false, isPreservation: false }}
        />,
      );
      clearReanim();

      // Simulate four 250ms ticks passing brand-new secondaryGoal object literals
      for (let i = 0; i < 4; i++) {
        view.rerender(
          <ChallengeStrip
            text="Make 4 matches in a row (best 0/4)"
            met={false}
            failed={false}
            isPreservation={false}
            secondaryGoal={{ text: 'Make 2 all-orange matches (0/2)', met: false, failed: false, isPreservation: false }}
          />,
        );
      }
      expect(reanimCalls.withSpring).toHaveLength(0);
      expect(reanimCalls.withSequence).toHaveLength(0);
      expect(mockBandCue).not.toHaveBeenCalled();

      // Complete secondary progressive goal
      view.rerender(
        <ChallengeStrip
          text="Make 4 matches in a row (best 2/4)"
          met={false}
          failed={false}
          isPreservation={false}
          secondaryGoal={{ text: 'Make 2 all-orange matches (2/2)', met: true, failed: false, isPreservation: false }}
        />,
      );
      expect(reanimCalls.withSpring).toHaveLength(0);
      expect(reanimCalls.withSequence).toHaveLength(0);
      expect(mockBandCue).toHaveBeenCalledWith('star', { amount: 2 });
      view.unmount();
    });

    it('dismisses completed progressive objectives after brief check hold while keeping preservation objectives visible', () => {
      jest.useFakeTimers();
      const view = render(
        <ChallengeStrip
          text="Make 4 matches in a row (best 3/4)"
          met={false}
          failed={false}
          isPreservation={false}
          secondaryGoal={{ text: 'Win without a single wrong match', met: true, failed: false, isPreservation: true }}
        />,
      );

      // Preservation goal starts met: stays visible indefinitely
      act(() => { jest.advanceTimersByTime(2000); });
      expect(view.getByTestId('run-challenge-star2')).toBeTruthy();
      expect(view.getByTestId('run-challenge-star3')).toBeTruthy();

      // Complete the progressive primary goal
      view.rerender(
        <ChallengeStrip
          text="Make 4 matches in a row (best 4/4)"
          met={true}
          failed={false}
          isPreservation={false}
          secondaryGoal={{ text: 'Win without a single wrong match', met: true, failed: false, isPreservation: true }}
        />,
      );
      // Immediately visible during ~550ms check hold
      expect(view.getByTestId('run-challenge-star3')).toBeTruthy();
      act(() => { jest.advanceTimersByTime(450); });
      expect(view.getByTestId('run-challenge-star3')).toBeTruthy();

      // Text update during hold must not cancel dismissal
      view.rerender(
        <ChallengeStrip
          text="Make 4 matches in a row (best 5/4)"
          met={true}
          failed={false}
          isPreservation={false}
          secondaryGoal={{ text: 'Win without a single wrong match', met: true, failed: false, isPreservation: true }}
        />,
      );
      act(() => { jest.advanceTimersByTime(400); });

      // Progressive goal is now cleanly dismissed; preservation goal remains!
      expect(view.queryByTestId('run-challenge-star3')).toBeNull();
      expect(view.getByTestId('run-challenge-star2')).toBeTruthy();
      view.unmount();
    });

    it('collapses ChallengeStrip and CompactChallengePill completely when all progressive goals dismiss', () => {
      jest.useFakeTimers();
      const strip = render(<ChallengeStrip text="Land 2 Rainbows (1/2)" met={false} failed={false} isPreservation={false} />);
      strip.rerender(<ChallengeStrip text="Land 2 Rainbows (2/2)" met={true} failed={false} isPreservation={false} />);
      act(() => { jest.advanceTimersByTime(850); });
      expect(strip.queryByTestId('run-challenge')).toBeNull();
      strip.unmount();

      clearReanim();
      const pill = render(<CompactChallengePill text="Land 2 Rainbows (1/2)" met={false} failed={false} isPreservation={false} />);
      pill.rerender(<CompactChallengePill text="Land 2 Rainbows (2/2)" met={true} failed={false} isPreservation={false} />);
      expect(reanimCalls.withSpring).toHaveLength(0);
      expect(reanimCalls.withSequence).toHaveLength(0);
      expect(mockBandCue).toHaveBeenCalledWith('star', { amount: 3 });
      act(() => { jest.advanceTimersByTime(850); });
      expect(pill.queryByTestId('run-challenge')).toBeNull();
      pill.unmount();

      // Preservation CompactChallengePill stays visible
      const keepPill = render(<CompactChallengePill text="Win without losing a Heart" met={true} failed={false} isPreservation />);
      act(() => { jest.advanceTimersByTime(1500); });
      expect(keepPill.getByTestId('run-challenge')).toBeTruthy();
      keepPill.unmount();
    });
  });

  describe('3. Brighter red segmented enemy HP bar', () => {
    it('scales adaptive segment counts cleanly and adds major boss dividers', () => {
      expect([
        hpSegmentCount(40),
        hpSegmentCount(120),
        hpSegmentCount(300),
        hpSegmentCount(600),
        hpSegmentCount(1500),
        hpSegmentCount(200, true),
      ]).toEqual([4, 5, 6, 8, 10, 10]);

      const high = render(<HpBar hp={80} max={100} />);
      expect(StyleSheet.flatten(high.getByTestId('run-foe-hp-fill').props.style).backgroundColor).toBe('#EF3B36');
      expect(high.getByTestId('run-foe-hp-segments')).toBeTruthy();
      expect(high.getByTestId('run-foe-hp-tick-1')).toBeTruthy();
      expect(high.getByTestId('run-foe-hp-tick-4')).toBeTruthy();
      expect(high.queryByTestId('run-foe-hp-tick-5')).toBeNull();
      high.unmount();

      const mid = render(<HpBar hp={40} max={100} />);
      expect(StyleSheet.flatten(mid.getByTestId('run-foe-hp-fill').props.style).backgroundColor).toBe('#F9572A');
      mid.unmount();

      const low = render(<HpBar hp={20} max={100} isBoss />);
      expect(StyleSheet.flatten(low.getByTestId('run-foe-hp-fill').props.style).backgroundColor).toBe('#E11D48');
      expect(low.getByTestId('run-foe-hp-tick-major-5')).toBeTruthy();
      low.unmount();

      const endless = render(<HpBar hp={100} max={100} endless />);
      expect(endless.queryByTestId('run-foe-hp-segments')).toBeNull();
      endless.unmount();
    });
  });

  describe('4. Snowball live +N badge on Weapon Belt & removed from GearChips', () => {
    it('moves Snowball live bonus onto GearBelt, hides at 0, removes run-snowball-chip, and clarifies copy', () => {
      const save = { ...createNewSave(), stars: { '1-1': 3 }, armory: ['blast-powder', 'snowball'], charms: ['blast-powder', 'snowball'] };
      const run0 = createRun(getLevel('1-2'), save, { seed: 42 });
      const mods = gearModifiers(run0);

      // Snowball alone does not create an empty GearChips row
      expect(hasTrickGearChips(mods)).toBe(false);
      expect(buildBeltLiveBadges(run0, mods)).toBeUndefined();

      const chipsAt4 = render(<GearChips run={{ ...run0, gear: { ...run0.gear, snowball: 4 } }} mods={mods} />);
      expect(chipsAt4.queryByTestId('run-snowball-chip')).toBeNull();
      chipsAt4.unmount();

      // At 0 stacks, no Snowball live badge on belt
      const belt0 = render(
        <BeltHost>
          <GearBelt weapons={run0.weapons} liveBadges={buildBeltLiveBadges(run0, mods)} width={360} onInspect={jest.fn()} />
        </BeltHost>,
      );
      expect(belt0.queryByTestId('belt-live-snowball')).toBeNull();

      // At 4 stacks, Snowball live +4 badge renders on its Weapon Belt slot
      const run4 = { ...run0, gear: { ...run0.gear, snowball: 4 } };
      const badges4 = buildBeltLiveBadges(run4, mods);
      expect(badges4?.snowball?.text).toBe('+4');
      belt0.rerender(
        <BeltHost>
          <GearBelt weapons={run4.weapons} liveBadges={badges4} width={360} onInspect={jest.fn()} />
        </BeltHost>,
      );
      expect(within(belt0.getByTestId('belt-live-snowball')).getByText('+4')).toBeTruthy();
      expect(belt0.getByTestId('belt-snowball').props.accessibilityLabel).toContain('Snowball bonus +4');
      belt0.unmount();

      // Intuitive Mom-readable Snowball copy & guide pointer to Weapon Belt
      const snowball = getArmoryWeapon('snowball')!;
      expect(snowball.description).toMatch(/Every match in a row adds \+1 damage/i);
      expect(snowball.description).toMatch(/mistake resets it to 0/i);
      expect(weaponGuide('snowball').look?.text).toMatch(/Weapon Belt/i);
    });
  });

  describe('5. Move-limited fight audio + Last-Move icon wiggle', () => {
    it('keeps move-limited fights silent at movesLeft >= 2 and triggers urgency clock strictly at movesLeft === 1', () => {
      const save = { ...createNewSave(), stars: { '1-1': 3 } };
      const baseRun = createRun(getLevel('1-2'), save, { seed: 42 });
      expect(baseRun.timeLeft).toBeNull();
      expect(baseRun.movesLeft).toBeGreaterThan(2);

      // Verify moodOf no longer fabricates timeLeft/timeTotal from movesLeft
      const mood5 = moodOf({ ...baseRun, movesLeft: 5 }, { arrangement: 'meadow', paused: false, timeTotal: null });
      expect(mood5.timeLeft).toBeNull();
      expect(mood5.timeTotal).toBeNull();
      expect(mood5.movesLeft).toBe(5);
      expect(direct(mood5).clock).toBe(0);

      for (const n of [9, 5, 4, 3, 2, 0]) {
        const m = moodOf({ ...baseRun, movesLeft: n }, { arrangement: 'meadow', paused: false, timeTotal: null });
        expect(direct(m).clock).toBe(0);
      }

      // Urgency triggers ONLY on movesLeft === 1 while playing and unpaused
      const mood1 = moodOf({ ...baseRun, movesLeft: 1 }, { arrangement: 'meadow', paused: false, timeTotal: null });
      expect(direct(mood1).clock).toBe(2);
      const mood1Paused = moodOf({ ...baseRun, movesLeft: 1 }, { arrangement: 'meadow', paused: true, timeTotal: null });
      expect(direct(mood1Paused).clock).toBe(0);

      // Timed fights remain unchanged
      const timedRun = { ...baseRun, timeLeft: 15, movesLeft: null };
      expect(direct(moodOf(timedRun, { arrangement: 'meadow', paused: false, timeTotal: 100 })).clock).toBe(1);
      expect(direct(moodOf({ ...timedRun, timeLeft: 5 }, { arrangement: 'meadow', paused: false, timeTotal: 100 })).clock).toBe(2);
    });

    it('renders MovesLeftBadge urgency icon and gates finite GPU wiggle strictly on movesLeft === 1 && active && appActive', () => {
      const view = render(<MovesLeftBadge movesLeft={2} effects active compact />);
      expect(view.queryByTestId('run-moves-left-icon')).toBeNull();
      expect(reanimCalls.withRepeat).toHaveLength(0);

      clearReanim();
      view.rerender(<MovesLeftBadge movesLeft={1} effects active compact />);
      expect(view.getByTestId('run-moves-left-icon')).toBeTruthy();
      expect(reanimCalls.withRepeat.some(args => typeof args[1] === 'number' && args[1] > 0)).toBe(true);
      expect(reanimCalls.withRepeat.some(args => args[1] === -1)).toBe(false);

      // Pausing (active=false) stops and cancels the repeat loop
      clearReanim();
      view.rerender(<MovesLeftBadge movesLeft={1} effects active={false} compact />);
      expect(view.getByTestId('run-moves-left-icon')).toBeTruthy();
      expect(reanimCalls.withRepeat).toHaveLength(0);
      expect(reanimCalls.cancelAnimation.length).toBeGreaterThanOrEqual(1);

      // Backgrounding app also halts the repeat loop
      clearReanim();
      view.rerender(<MovesLeftBadge movesLeft={1} effects active compact />);
      expect(reanimCalls.withRepeat).toHaveLength(1);
      clearReanim();
      act(() => { __setAppActiveForTests(false); });
      expect(reanimCalls.withRepeat).toHaveLength(0);
      expect(reanimCalls.cancelAnimation.length).toBeGreaterThanOrEqual(1);
      view.unmount();
    });
  });
});
