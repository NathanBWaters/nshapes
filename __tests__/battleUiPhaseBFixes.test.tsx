/**
 * Phase-B Battle UI Regression Suite:
 * - #83 P1 #4: 1-2 dual goal tracker (★★ All Orange + ★★★ Piñatas) in AdventureRun & HudInspector
 * - #83 P1 #12: ParryIntentBar deflectWipe stability across 250ms Stagger ticks & clean exit reset
 * - #83 P1 #17: first-mismatch-modal !ended guard, fatal pick skip, Bandit Contraband skip, colorblind checks
 * - #82 P0 #1/#2, P1 #1/#6/#8, P2 #2/#3: Pause pre-Map & untimed clock copy, SWAP 1♥, HudInspector gating & Match copy, CoopAllyHud copy, ParryPreviewCard copy
 * - #83 P0 #2/#3, P2 #23 & #86: BattleDamageStory "Matches" + zero Web SVG responder props in BattleHistory & FightReplay, legacy NaN guard, BattleReplayStage 18-card / 6-row + playNonce re-animation, HighlightReelModal header wrap
 */
import React from 'react';
import { act, fireEvent, render, within } from '@testing-library/react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import type { Card } from '@/types';
import type { DamageStory } from '@/adventure/engine/damageStory';
import type { FightLogEntry, ParrySpec, ParryState } from '@/adventure/types';
import { getLevel } from '@/adventure/data/levels';
import { createRun } from '@/adventure/engine/run';
import { challengeProgress, evaluateChallenge } from '@/adventure/engine/challenges';
import { applyLevelResult, createNewSave } from '@/adventure/progress';
import { battleRecord, fightReplayOf } from '@/adventure/history';
import { AnchorsProvider, useAnchors, useFightFx } from '@/adventure/fx';
import AdventureRun from '@/adventure/components/AdventureRun';
import HudInspector from '@/adventure/components/HudInspector';
import CoopAllyHud from '@/adventure/components/CoopAllyHud';
import ParryIntentBar from '@/adventure/components/ParryIntentBar';
import BattleDamageStory from '@/adventure/components/BattleDamageStory';
import BattleHistory from '@/adventure/components/BattleHistory';
import FightReplay, { splitLogDamage } from '@/adventure/components/FightReplay';
import BattleReplayStage from '@/adventure/components/BattleReplayStage';
import HighlightStageModal from '@/adventure/components/HighlightStageModal';
import ParryPreviewCard from '@/adventure/components/ParryPreviewCard';
import HighlightReelModal from '@/social/components/HighlightReelModal';
import { buildHighlightReelFromFight } from '@/social/highlightReel';
import { buildAdventureSubmitRequest } from '@/social/pace';

const reanimatedCalls = {
  withSequence: [] as unknown[][],
  withDelay: [] as unknown[][],
  cancelAnimation: [] as unknown[][],
};

jest.mock('react-native-reanimated', () => {
  const actual = jest.requireActual('react-native-reanimated');
  return {
    __esModule: true,
    ...actual,
    default: actual.default ?? actual,
    withSequence: (...args: unknown[]) => {
      reanimatedCalls.withSequence.push(args);
      return actual.withSequence(...args);
    },
    withDelay: (...args: unknown[]) => {
      reanimatedCalls.withDelay.push(args);
      return actual.withDelay(...args);
    },
    cancelAnimation: (...args: unknown[]) => {
      reanimatedCalls.cancelAnimation.push(args);
      return actual.cancelAnimation(...args);
    },
  };
});

jest.mock('react-native-svg', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  const makeSvgMock = (name: string) => {
    const Comp = (props: Record<string, unknown>) =>
      ReactActual.createElement(View, { ...props, accessibilityHint: `svg:${name}` }, props?.children as React.ReactNode);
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

jest.mock('@/components/Icon', () => {
  const ReactActual = require('react');
  const { Text: RNText } = require('react-native');
  const MockIcon = ({ name }: { name: string }) =>
    ReactActual.createElement(RNText, { testID: `icon-${name}` }, name);
  return { __esModule: true, default: MockIcon, Icon: MockIcon };
});

jest.mock('@/components/fighters', () => {
  const ReactActual = require('react');
  const { Text: RNText } = require('react-native');
  return {
    FighterAvatar: ({ character }: { character: string }) =>
      ReactActual.createElement(RNText, { testID: 'mock-fighter-avatar' }, character),
  };
});

jest.mock('@/components/enemies', () => {
  const ReactActual = require('react');
  const { Text: RNText } = require('react-native');
  return {
    EnemyAvatar: ({ enemy }: { enemy: { name: string } }) =>
      ReactActual.createElement(RNText, { testID: 'mock-enemy-avatar' }, enemy.name),
  };
});

jest.mock('@/components/weapons', () => {
  const ReactActual = require('react');
  const { Text: RNText } = require('react-native');
  return {
    WeaponAvatar: ({ weapon }: { weapon: { name: string } }) =>
      ReactActual.createElement(RNText, null, weapon.name),
  };
});

jest.mock('@/audio', () => {
  const band = new Proxy(
    {},
    {
      get: (_t, key) => (key === 'inFight' ? false : key === 'gridMs' ? 62.5 : () => undefined),
    }
  );
  return { band, sfx: () => undefined, sound: { play: () => undefined } };
});

const TestHarness: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const anchors = useAnchors();
  return (
    <SafeAreaInsetsContext.Provider value={{ top: 0, right: 0, bottom: 0, left: 0 }}>
      <AnchorsProvider value={anchors}>{children}</AnchorsProvider>
    </SafeAreaInsetsContext.Provider>
  );
};

const wrap = (node: React.ReactElement) => <TestHarness>{node}</TestHarness>;
const noop = () => {};

const mkCard = (
  id: string,
  shape: Card['shape'],
  color: Card['color'],
  number: Card['number'] = 1
): Card => ({
  id,
  shape,
  color,
  number,
  shading: 'solid',
  selected: false,
});

const clearReanimatedCalls = () => {
  reanimatedCalls.withSequence.length = 0;
  reanimatedCalls.withDelay.length = 0;
  reanimatedCalls.cancelAnimation.length = 0;
};

const assertNoSvgTouchProps = (root: {
  UNSAFE_queryAllByProps: (p: Record<string, unknown>) => { props: Record<string, unknown> }[];
}) => {
  const svgTags = ['Svg', 'Rect', 'Path', 'Circle', 'Line', 'G', 'Text'];
  for (const tag of svgTags) {
    const nodes = root.UNSAFE_queryAllByProps({ accessibilityHint: `svg:${tag}` });
    for (const node of nodes) {
      expect(node.props.onPress).toBeUndefined();
      expect(node.props.onStartShouldSetResponder).toBeUndefined();
      expect(node.props.onResponderGrant).toBeUndefined();
      expect(node.props.onResponderMove).toBeUndefined();
      expect(node.props.onResponderRelease).toBeUndefined();
      expect(node.props.onResponderTerminate).toBeUndefined();
      expect(node.props.onResponderTerminationRequest).toBeUndefined();
    }
  }
};

describe('Phase-B Battle UI, Parry, HudInspector, Replay & Copy regressions', () => {
  beforeEach(() => {
    clearReanimatedCalls();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('ParryIntentBar deflect wipe survives 250ms Stagger ticks without cancelling mid-bar and resets cleanly on exit', () => {
    const spec: ParrySpec = {
      attackName: 'Prism Dive',
      icon: 'lorc/sword-clash',
      counter: { kind: 'any' },
      cooldownMs: 12000,
      windupMs: 12000,
      perfectWindowMs: 3000,
      penalty: 'heart',
    };
    const windupParry: ParryState = {
      phase: 'windup',
      msLeft: 6000,
      durationMs: 12000,
      warned: false,
      stallsUsed: 0,
      parries: 0,
      perfectParries: 0,
      spec,
      perfectStartPct: 0.4,
      perfectEndPct: 0.65,
    };

    const view = render(wrap(<ParryIntentBar parry={windupParry} active effects />));
    clearReanimatedCalls();

    // Transition windup -> staggered starts deflectWipe withSequence (1 -> 0) AND fillSv snap
    view.rerender(
      wrap(
        <ParryIntentBar
          parry={{ ...windupParry, phase: 'staggered', msLeft: 5000, durationMs: 5000 }}
          active
          effects
        />
      )
    );
    expect(reanimatedCalls.withSequence.length).toBeGreaterThanOrEqual(2);
    // Capture the distinct SharedValues cancelled during transition (deflectWipe has initial value 0 before sequence)
    const cancelledOnEnter = new Set(reanimatedCalls.cancelAnimation.map(([sv]) => sv));
    expect(cancelledOnEnter.size).toBeGreaterThanOrEqual(2);

    // Subsequent 250ms ticks while remaining in staggered must ONLY touch fillSv (1 unique SV), NEVER deflectWipe!
    clearReanimatedCalls();
    view.rerender(
      wrap(
        <ParryIntentBar
          parry={{ ...windupParry, phase: 'staggered', msLeft: 4750, durationMs: 5000 }}
          active
          effects
        />
      )
    );
    const cancelledOnTick = new Set(reanimatedCalls.cancelAnimation.map(([sv]) => sv));
    expect(cancelledOnTick.size).toBe(1);
    const fillSv = [...cancelledOnTick][0];
    const deflectWipeSv = [...cancelledOnEnter].find(sv => sv !== fillSv);
    expect(deflectWipeSv).toBeDefined();
    expect(cancelledOnTick.has(deflectWipeSv)).toBe(false);
    expect(reanimatedCalls.withSequence).toHaveLength(0);

    // Leaving staggered cleanly cancels & resets deflectWipe back to 0
    clearReanimatedCalls();
    view.rerender(
      wrap(
        <ParryIntentBar
          parry={{ ...windupParry, phase: 'calm', msLeft: 10000, durationMs: 12000 }}
          active
          effects
        />
      )
    );
    const cancelledOnExit = new Set(reanimatedCalls.cancelAnimation.map(([sv]) => sv));
    expect(cancelledOnExit.has(deflectWipeSv)).toBe(true);
    expect((deflectWipeSv as { value: number }).value).toBe(0);
    view.unmount();
  });

  it('1-2 displays BOTH ★★ (all-orange) and ★★★ (4-match streak) goals in AdventureRun and HudInspector without hiding ★★★', () => {
    const level12 = getLevel('1-2');
    const save = {
      ...createNewSave(),
      stars: { '1-1': 3 },
      armory: ['blast-powder', 'snowball'],
      charms: ['blast-powder', 'snowball'],
      seenMechanics: ['set_rule'],
    };

    const view = render(
      wrap(
        <AdventureRun
          level={level12}
          save={save}
          seed={42}
          onFinish={noop}
          onQuit={noop}
          onRestart={noop}
          onCoachMarkSeen={noop}
        />
      )
    );

    const star2Row = view.getByTestId('run-challenge-star2');
    const star3Row = view.getByTestId('run-challenge-star3');
    expect(within(star2Row).getByText('★★')).toBeTruthy();
    expect(within(star2Row).getByText(/Make 2 all-orange matches/i)).toBeTruthy();
    expect(within(star3Row).getByText('★★★')).toBeTruthy();
    expect(within(star3Row).getByText(/Make 4 matches in a row without a mistake/i)).toBeTruthy();

    // Tapping goal strip opens HudInspector with distinct ★★ and ★★★ rows
    fireEvent.press(view.getByTestId('run-challenge'));
    expect(view.getByTestId('hud-inspector-modal')).toBeTruthy();
    const inspStar2 = view.getByTestId('inspector-goal-star2');
    const inspStar3 = view.getByTestId('inspector-goal-star3');
    expect(within(inspStar2).getByText(/Make 2 all-orange matches/i)).toBeTruthy();
    expect(within(inspStar3).getByText(/Make 4 matches in a row without a mistake/i)).toBeTruthy();
    view.unmount();
  });

  it('Pause modal replaces Retreat to map before Map unlocks and omits "the clock waits" on untimed World 1 levels', () => {
    const freshSave = createNewSave();

    // 1-1: no Retreat to map button, no "clock waits", offers "Back to menu" when wired so players aren't trapped
    const onExitToMenu = jest.fn();
    const view11 = render(
      wrap(
        <AdventureRun
          level={getLevel('1-1')}
          save={freshSave}
          seed={11}
          onFinish={noop}
          onQuit={noop}
          onExitToMenu={onExitToMenu}
          onRestart={noop}
          onCoachMarkSeen={noop}
          onToggleEffects={noop}
        />
      )
    );
    fireEvent.press(view11.getByTestId('run-pause'));
    expect(view11.queryByText('Retreat to map')).toBeNull();
    expect(view11.queryByTestId('pause-retreat')).toBeNull();
    expect(view11.getByTestId('pause-restart')).toBeTruthy();
    expect(view11.getByTestId('pause-main-menu')).toBeTruthy();
    expect(view11.queryByText(/clock waits/i)).toBeNull();
    fireEvent.press(view11.getByTestId('pause-main-menu'));
    expect(onExitToMenu).toHaveBeenCalledTimes(1);
    view11.unmount();

    // 1-2 before 1-3 clear: shows "Back to briefing", omits "the clock waits"
    const save12 = {
      ...freshSave,
      stars: { '1-1': 3 },
      armory: ['blast-powder', 'pinata'],
      charms: ['blast-powder', 'pinata'],
    };
    const view12 = render(
      wrap(
        <AdventureRun
          level={getLevel('1-2')}
          save={save12}
          seed={12}
          onFinish={noop}
          onQuit={noop}
          onRestart={noop}
          onCoachMarkSeen={noop}
          onToggleEffects={noop}
        />
      )
    );
    fireEvent.press(view12.getByTestId('run-pause'));
    expect(view12.queryByText('Retreat to map')).toBeNull();
    expect(view12.getByText('Back to briefing')).toBeTruthy();
    expect(view12.queryByText(/clock waits/i)).toBeNull();
    view12.unmount();
  });

  it('standardizes Sacrifice button label to SWAP 1♥ on both desktop and mobile', () => {
    const level26 = getLevel('2-6');
    const save = { ...createNewSave(), stars: { '1-3': 3, '2-5': 3 }, workshopUnlocked: true };
    const view = render(
      wrap(
        <AdventureRun
          level={level26}
          save={save}
          seed={26}
          onFinish={noop}
          onQuit={noop}
          onRestart={noop}
          onCoachMarkSeen={noop}
        />
      )
    );
    expect(view.getByText('SWAP 1♥')).toBeTruthy();
    expect(view.queryByText('SACRIFICE 1♥')).toBeNull();
    view.unmount();
  });

  it('skips first-mismatch-modal on fatal picks that drop hearts to 0 (and on Bandit Raccoon Contraband saves)', () => {
    jest.useFakeTimers();
    const level12 = getLevel('1-2');
    const save12 = {
      ...createNewSave(),
      stars: { '1-1': 3 },
      armory: ['blast-powder'],
      charms: ['blast-powder'],
      seenCoachMarks: [],
    };

    const onDefeatRecorded = jest.fn(run => ({
      result: applyLevelResult(save12, level12, 0, 0, run),
      bestDpm: null,
      fightId: 'fatal-test',
      recordAt: Date.now(),
    }));
    const onCoachMarkSeen = jest.fn();

    // 1) Fatal pick: 1 heart left (Sly Fox has no wave shield) -> invalid trio drops hearts to 0 -> NO first-mismatch-modal!
    const fatalView = render(
      wrap(
        <AdventureRun
          level={level12}
          save={{ ...save12, selectedFighter: 'Sly Fox' }}
          seed={1}
          effects={false}
          runOverrides={{ startingHearts: 1 }}
          onFinish={noop}
          onQuit={noop}
          onRestart={noop}
          onCoachMarkSeen={onCoachMarkSeen}
          onDefeatRecorded={onDefeatRecorded}
        />
      )
    );

    const parsed = fatalView.getAllByTestId(/^card-(oval|diamond|squiggle)-/).map(node => {
      const m = /^card-(oval|diamond|squiggle)-(red|green|purple)-/.exec(String(node.props.testID))!;
      return { node, shape: m[1], color: m[2] };
    });
    let invalidTriple: typeof parsed | null = null;
    for (let i = 0; i < parsed.length && !invalidTriple; i++) {
      for (let j = i + 1; j < parsed.length && !invalidTriple; j++) {
        for (let k = j + 1; k < parsed.length && !invalidTriple; k++) {
          const t = [parsed[i], parsed[j], parsed[k]];
          const shapes = new Set(t.map(x => x.shape)).size;
          const colors = new Set(t.map(x => x.color)).size;
          if (shapes === 2 || colors === 2) invalidTriple = t;
        }
      }
    }
    expect(invalidTriple).not.toBeNull();
    act(() => {
      fireEvent(invalidTriple![0].node, 'pressIn');
      fireEvent(invalidTriple![1].node, 'pressIn');
      fireEvent(invalidTriple![2].node, 'pressIn');
      jest.advanceTimersByTime(150);
    });
    expect(fatalView.queryByTestId('first-mismatch-modal')).toBeNull();
    expect(onCoachMarkSeen).not.toHaveBeenCalledWith('match:first_mismatch_pause');
    fatalView.unmount();

    // 2) Bandit Raccoon Contraband save: 1-trait miss with Forgery Stamp does NOT open first-mismatch-modal
    const onBanditCoach = jest.fn();
    const banditSave = {
      ...save12,
      selectedFighter: 'Bandit Raccoon' as const,
      unlockedFighters: ['Orange Tabby' as const, 'Bandit Raccoon' as const],
    };
    const banditView = render(
      wrap(
        <AdventureRun
          level={level12}
          save={banditSave}
          seed={5}
          effects={false}
          onFinish={noop}
          onQuit={noop}
          onRestart={noop}
          onCoachMarkSeen={onBanditCoach}
        />
      )
    );
    const banditCards = banditView.getAllByTestId(/^card-(oval|diamond|squiggle)-/).map(node => {
      const m = /^card-(oval|diamond|squiggle)-(red|green|purple)-/.exec(String(node.props.testID))!;
      return { node, shape: m[1], color: m[2] };
    });
    let oneTraitMiss: typeof banditCards | null = null;
    for (let i = 0; i < banditCards.length && !oneTraitMiss; i++) {
      for (let j = i + 1; j < banditCards.length && !oneTraitMiss; j++) {
        for (let k = j + 1; k < banditCards.length && !oneTraitMiss; k++) {
          const t = [banditCards[i], banditCards[j], banditCards[k]];
          const shapes = new Set(t.map(x => x.shape)).size;
          const colors = new Set(t.map(x => x.color)).size;
          if ((shapes === 2) !== (colors === 2)) oneTraitMiss = t;
        }
      }
    }
    expect(oneTraitMiss).not.toBeNull();
    act(() => {
      fireEvent(oneTraitMiss![0].node, 'pressIn');
      fireEvent(oneTraitMiss![1].node, 'pressIn');
      fireEvent(oneTraitMiss![2].node, 'pressIn');
      jest.advanceTimersByTime(150);
    });
    expect(banditView.queryByTestId('first-mismatch-modal')).toBeNull();
    expect(onBanditCoach).not.toHaveBeenCalledWith('match:first_mismatch_pause');
    banditView.unmount();
  });

  it('HudInspector gates shields, score, and passive descriptions on 1-2 with zero premature spoilers or "Set" jargon, and CoopAllyHud uses Matches', () => {
    const level12 = getLevel('1-2');
    const save12 = {
      ...createNewSave(),
      stars: { '1-1': 3 },
      armory: ['blast-powder', 'pinata'],
      charms: ['blast-powder', 'pinata'],
      seenMechanics: ['set_rule'],
    };
    const run = { ...createRun(level12, save12, { seed: 9 }), waveShields: 1 };
    const ch = evaluateChallenge(run, level12.starRule!.kind === 'goals' ? level12.starRule!.star3 : level12.challenge);

    // Shields on 1-2: zero traps, bombs, thorns, Hot Potato, Graces, or foe strikes!
    const shieldView = render(
      wrap(
        <HudInspector
          target={{ kind: 'buff', which: 'shields' }}
          run={run}
          shownHp={run.foeHp}
          challenge={ch}
          save={save12}
          onClose={noop}
        />
      )
    );
    const shieldText = String(shieldView.getByTestId('hud-shields-desc').props.children);
    expect(shieldText).toMatch(/wrong match/i);
    expect(shieldText).not.toMatch(/traps|bombs|thorns|Hot Potato|foe strikes|\bSet\b/i);
    expect(shieldView.queryByText(/Graces/i)).toBeNull();
    shieldView.unmount();

    // Score bar on 1-2: NEXT MATCH PRIMED + spoiler-free footer (no Holo, Board Slot Power, Evolutions, or Set)
    const scoreView = render(
      wrap(
        <HudInspector
          target={{ kind: 'score' }}
          run={run}
          shownHp={run.foeHp}
          challenge={ch}
          save={save12}
          onClose={noop}
        />
      )
    );
    expect(scoreView.getByText('NEXT MATCH PRIMED')).toBeTruthy();
    expect(scoreView.queryByText(/NEXT SET PRIMED/i)).toBeNull();
    const scoreNote = String(scoreView.getByTestId('hud-score-footer-note').props.children);
    expect(scoreNote).not.toMatch(/Holo|Board Slot Power|Evolution|\bSet\b/i);
    scoreView.unmount();

    // Passive on 1-2: no premature Skill Tree mention
    const passiveView = render(
      wrap(
        <HudInspector
          target={{ kind: 'passive', id: 'nine_lives' }}
          run={run}
          shownHp={run.foeHp}
          challenge={ch}
          save={save12}
          onClose={noop}
        />
      )
    );
    expect(passiveView.queryByText(/Skill Tree/i)).toBeNull();
    passiveView.unmount();

    // Charged buff: uses Match & Rainbow Matches (never Set / Rainbow Strikes)
    const chargedView = render(
      wrap(
        <HudInspector
          target={{ kind: 'buff', which: 'charged' }}
          run={{ ...run, nextSetMultiplier: 2 }}
          shownHp={run.foeHp}
          challenge={challengeProgress(run)}
          save={save12}
          onClose={noop}
        />
      )
    );
    expect(chargedView.getByText('Next Match ×2')).toBeTruthy();
    expect(chargedView.getByText(/Rainbow Matches/)).toBeTruthy();
    expect(chargedView.queryByText(/Rainbow Strikes|\bNext Set\b/)).toBeNull();
    chargedView.unmount();

    // CoopAllyHud gift charge label uses Matches (not Sets)
    const allyView = render(
      wrap(
        <CoopAllyHud
          allyFighter="Sly Fox"
          allyName="Partner"
          allyHearts={3}
          allyMaxHearts={3}
          allyCaged={false}
          allyConnected
          allyCombo={0}
          heroSize={50}
          giftCharge={1}
          giftChargeMax={3}
          onSendGift={noop}
        />
      )
    );
    const chargeNode = allyView.getByTestId('coop-gift-charge');
    expect(chargeNode.props.accessibilityLabel).toContain('Matches');
    expect(chargeNode.props.accessibilityLabel).not.toMatch(/\bSets\b/);
    allyView.unmount();
  });

  it('BattleDamageStory renames "Matched Sets" to "Matches" and BattleHistory/FightReplay attach zero touch/responder props onto SVG nodes', () => {
    const legacyStory: DamageStory = {
      totalDamage: 60,
      durationMs: 5000,
      xAxisMode: 'time',
      headline: 'Matched Sets led the charge with 60 damage.',
      points: [
        { tMs: 0, label: '0:00', totalCumulative: 0, stepDamage: 0, peakSourceId: null },
        { tMs: 5000, label: '0:05', totalCumulative: 60, stepDamage: 60, peakSourceId: 'set:cards' },
      ],
      sources: [
        {
          id: 'set:cards',
          name: 'Matched Sets',
          kind: 'set',
          icon: 'lorc/crossed-swords',
          color: '#3B82F6',
          totalDamage: 60,
          share: 1,
          hits: 3,
          biggestHit: 24,
          cumulative: [0, 60],
        },
      ],
      chartSources: [
        {
          id: 'set:cards',
          name: 'Matched Sets',
          kind: 'set',
          icon: 'lorc/crossed-swords',
          color: '#3B82F6',
          totalDamage: 60,
          share: 1,
          hits: 3,
          biggestHit: 24,
          cumulative: [0, 60],
        },
      ],
      crescendoBeats: [],
    };

    const storyView = render(wrap(<BattleDamageStory story={legacyStory} defaultExpanded reduced muted />));
    expect(storyView.getByText('Matches')).toBeTruthy();
    expect(storyView.queryByText(/Matched Sets/)).toBeNull();
    assertNoSvgTouchProps(storyView);
    storyView.unmount();

    // Legacy FightLogEntry with missing/NaN setDamage never produces NaN in splitLogDamage
    const legacyLog = [
      {
        t: 1000,
        wave: 0,
        kind: 'set',
        damage: 18,
        setDamage: undefined as unknown as number,
        coins: 0,
        hearts: 3,
        heartsDelta: 0,
        foeHp: 80,
        foeMaxHp: 98,
        lines: [],
      },
    ] as FightLogEntry[];
    const totals = splitLogDamage(legacyLog);
    expect(Number.isFinite(totals.set)).toBe(true);
    expect(Number.isFinite(totals.triggered)).toBe(true);
    expect(totals.set).toBe(0);
    expect(totals.triggered).toBe(18);

    // BattleHistory & FightReplay use Pressable hit overlays instead of <Rect onPress>, so zero SVG nodes have responder/onPress props
    const level = getLevel('1-4');
    const save = { ...createNewSave(), armory: ['blast-powder'], charms: ['blast-powder'] };
    const run = createRun(level, save, { seed: 31 });
    const rec = battleRecord(level, { ...run, totalDamage: 40, matches: 2, log: legacyLog }, { at: 1_000_000, stars: 2, coins: 10 });
    const histView = render(wrap(<BattleHistory history={[rec]} save={save} now={1_050_000} />));
    assertNoSvgTouchProps(histView);
    fireEvent.press(histView.getByTestId('history-chart-bar-0'));
    histView.unmount();

    const replayData = { ...fightReplayOf(run), log: legacyLog };
    const replayView = render(wrap(<FightReplay replay={replayData} visible onClose={noop} />));
    assertNoSvgTouchProps(replayView);
    fireEvent.press(replayView.getByTestId('replay-bar-0'));
    replayView.unmount();
  });

  it('BattleReplayStage renders all 18 cards (6 rows) and re-animates foe HP drain when playNonce increments via HighlightStageModal Replay', () => {
    const eighteenCards: Card[] = Array.from({ length: 18 }, (_, i) =>
      mkCard(
        `c-${i}`,
        (['oval', 'diamond', 'squiggle'] as const)[i % 3],
        (['red', 'green', 'purple'] as const)[Math.floor(i / 3) % 3],
        ((i % 3) + 1) as 1 | 2 | 3
      )
    );

    const StageWrapper: React.FC<{ playNonce: number }> = ({ playNonce }) => {
      const anchors = useAnchors();
      const fx = useFightFx({ anchors, reduced: false });
      return (
        <AnchorsProvider value={anchors}>
          <BattleReplayStage
            anchors={anchors}
            fx={fx}
            fighter="Orange Tabby"
            foeName="Prickle"
            foeIcon="caro-asercion/hedgehog"
            foeHpBefore={100}
            foeHpAfter={60}
            foeMaxHp={100}
            weapons={[]}
            boardCards={eighteenCards}
            playNonce={playNonce}
            cardsPaused
          />
        </AnchorsProvider>
      );
    };

    const view = render(wrap(<StageWrapper playNonce={0} />));
    // All 18 cards (6 rows × 3 cols) must render — not sliced to 15!
    expect(view.getAllByTestId(/^card-(oval|diamond|squiggle)-/)).toHaveLength(18);

    // Incrementing playNonce re-runs the foe HP drain animation (fillRatio + ghostRatio delays)
    clearReanimatedCalls();
    view.rerender(wrap(<StageWrapper playNonce={1} />));
    expect(reanimatedCalls.withDelay.some(args => args[0] === 180)).toBe(true);
    expect(reanimatedCalls.withDelay.some(args => args[0] === 420)).toBe(true);
    view.unmount();

    // Also verify clicking Replay inside HighlightStageModal triggers re-animation through playNonce
    jest.useFakeTimers();
    const snap = {
      moveIndex: 0,
      fighter: 'Orange Tabby' as const,
      foeName: 'Prickle',
      foeIcon: 'caro-asercion/hedgehog' as const,
      foeTier: 1 as const,
      biomeId: 'meadow' as const,
      foeHpBefore: 100,
      foeHpAfter: 50,
      foeMaxHp: 100,
      weapons: [],
      weaponEvolutions: [],
      boardBefore: eighteenCards,
      boardAfter: eighteenCards,
      entry: {
        t: 2000,
        wave: 0,
        kind: 'set' as const,
        damage: 50,
        setDamage: 50,
        coins: 0,
        hearts: 3,
        heartsDelta: 0,
        foeHp: 50,
        foeMaxHp: 100,
        lines: [],
      },
      events: [],
      ignition: null,
    };
    const modalView = render(wrap(<HighlightStageModal visible snapshot={snap} onClose={noop} />));
    act(() => {
      jest.advanceTimersByTime(100);
    });
    clearReanimatedCalls();
    act(() => {
      fireEvent.press(modalView.getByTestId('highlight-replay'));
    });
    expect(reanimatedCalls.withDelay.some(args => args[0] === 180)).toBe(true);
    modalView.unmount();
  });

  it('ParryPreviewCard collapses by default for returning players, expands on tap with kid-friendly Gold Zone copy, and HighlightReelModal header wraps without numberOfLines={1}', () => {
    const parryView = render(
      <ParryPreviewCard
        spec={{
          attackName: 'Acorn Toss',
          icon: 'lorc/sword-clash',
          counter: { kind: 'any' },
          cooldownMs: 12000,
          windupMs: 14000,
          perfectWindowMs: 3500,
          penalty: 'heart',
        }}
      />
    );
    // Collapsed by default for returning players (`isNew` omitted / false)
    expect(
      parryView.queryByText(/Match inside the Gold Zone for a PERFECT Parry — stuns the enemy so your next hits deal/i)
    ).toBeNull();
    // Tapping anywhere on the row reveals the kid-friendly Gold Zone reminder
    fireEvent.press(parryView.getByTestId('preview-parry-card'));
    expect(
      parryView.getByText(/Match inside the Gold Zone for a PERFECT Parry — stuns the enemy so your next hits deal/i)
    ).toBeTruthy();
    parryView.unmount();

    const level = getLevel('1-2');
    const save = { ...createNewSave(), armory: ['blast-powder'], charms: ['blast-powder'] };
    const run = { ...createRun(level, save, { seed: 7 }), status: 'won' as const, endReason: 'defeated' as const, foeHp: 0 };
    const submitReq = buildAdventureSubmitRequest({ level, run, save, stars: 3 });
    const plan = buildHighlightReelFromFight({
      displayName: 'Kid',
      mode: 'adventure',
      level,
      run,
      startSave: save,
      recording: null,
      replayId: null,
      stars: 3,
      won: true,
      stats: submitReq.stats,
      build: submitReq.build,
      unlockedEvolutionIds: [],
    });
    const reelView = render(wrap(<HighlightReelModal visible plan={plan} onClose={noop} />));
    const titleNode = reelView.getByText(/Animated Battle Stats|Highlight Match/i);
    expect(titleNode.props.numberOfLines).toBeUndefined();
    reelView.unmount();
  });
});
