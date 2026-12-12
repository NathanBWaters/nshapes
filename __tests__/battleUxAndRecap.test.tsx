import React from 'react';
import { StyleSheet } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { HareBeatChip } from '@/adventure/components/PassiveChips';
import ParryIntentBar from '@/adventure/components/ParryIntentBar';
import LevelResults, { resetRetryNudgeForTest } from '@/adventure/components/LevelResults';
import BattleHistory from '@/adventure/components/BattleHistory';
import HighlightStageModal from '@/adventure/components/HighlightStageModal';
import MatchBreakdownReceipt from '@/adventure/components/MatchBreakdownReceipt';
import { getLevel } from '@/adventure/data/levels';
import { getArmoryWeapon } from '@/adventure/data/armory';
import { createRun, runReducer } from '@/adventure/engine/run';
import { FightRecorder, replayMoveSnapshot } from '@/adventure/engine/replay';
import { buildDamageStoryFromReplay } from '@/adventure/engine/damageStory';
import { battleRecord, fightReplayOf } from '@/adventure/history';
import { applyLevelResult, createNewSave } from '@/adventure/progress';
import { AnchorsProvider, useAnchors } from '@/adventure/fx';
import { findSet } from './testUtils/adventureFight';
import type { Card, CardReward } from '@/types';
import type { FightLogCard, ParrySpec, ParryState, SetIgnition } from '@/adventure/types';

const plainReward = (card: Card): CardReward => ({
  cardId: card.id,
  points: 2 + (card.bonusPoints ?? 0),
  money: card.bonusMoney ?? 0,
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
      ReactActual.createElement(RNText, { testID: 'results-fighter-avatar' }, character),
  };
});

jest.mock('@/components/enemies', () => {
  const ReactActual = require('react');
  const { Text: RNText } = require('react-native');
  return {
    EnemyAvatar: ({ enemy }: { enemy: { name: string } }) =>
      ReactActual.createElement(RNText, { testID: 'results-enemy-avatar' }, enemy.name),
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

describe('Battle UX, Parry, Recap, Highlights & History improvements', () => {
  beforeEach(() => {
    resetRetryNudgeForTest();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('enlarges March Hare tempo bar with clear RUSHING / ON BEAT! / DRAGGING zones', () => {
    const save = { ...createNewSave(), selectedFighter: 'March Hare' as const };
    const baseRun = createRun(getLevel('1-3'), save, { seed: 42 });

    // Rushing (elapsed before pocket)
    const rushRun = { ...baseRun, setsThisWave: 1, passive: { ...baseRun.passive, hareBeatElapsedMs: 400 } };
    const view = render(wrap(<HareBeatChip run={rushRun} active effects />));
    expect(view.getByText(/RUSHING/)).toBeTruthy();
    const track = view.getByTestId('run-hare-beat-track');
    expect(StyleSheet.flatten(track.props.style).height).toBeGreaterThanOrEqual(10);
    expect(view.getByTestId('run-hare-beat-pocket')).toBeTruthy();

    // Dragging (elapsed past pocket)
    const dragRun = { ...baseRun, setsThisWave: 1, passive: { ...baseRun.passive, hareBeatElapsedMs: 9000 } };
    view.rerender(wrap(<HareBeatChip run={dragRun} active effects />));
    expect(view.getByText(/DRAGGING/)).toBeTruthy();
  });

  it('draws a visible mid-bar golden Perfect Parry sweet-spot and plain-English Staggered bonus bar', () => {
    const spec: ParrySpec = {
      attackName: 'Prism Dive',
      icon: 'lorc/sword-clash',
      counter: { kind: 'any' },
      cooldownMs: 12000,
      windupMs: 12000,
      perfectWindowMs: 3000,
      penalty: 'heart',
    };
    const windupParry = {
      phase: 'windup',
      msLeft: 9500, // progress ~ 21%, before mid-bar sweet-spot [40%, 65%]
      durationMs: 12000,
      warned: false,
      stallsUsed: 0,
      parries: 0,
      perfectParries: 0,
      spec,
      perfectStartPct: 0.4,
      perfectEndPct: 0.65,
    } as ParryState;

    const view = render(wrap(<ParryIntentBar parry={windupParry} active effects />));
    const zone = view.getByTestId('parry-perfect-zone');
    const zoneStyle = StyleSheet.flatten(zone.props.style);
    expect(zoneStyle.left).toBe('40%');
    expect(zoneStyle.width).toBe('25%');
    expect(view.getByTestId('parry-deflect-wipe')).toBeTruthy();

    // Transition to Staggered clearly explains BLOCKED + follow-up bonus damage
    view.rerender(
      wrap(
        <ParryIntentBar
          parry={{ ...windupParry, phase: 'staggered', msLeft: 5000, durationMs: 5000 }}
          active
          effects
        />
      )
    );
    expect(view.getByText(/BLOCKED! STAGGERED: \+8 & ×1\.35 DMG/)).toBeTruthy();
  });

  it('LevelResults hides Coins before coinsUnlocked, expands Damage Breakdown by default, shows first <3★ Retry nudge, and renames Detailed Game View', () => {
    const level = getLevel('1-4');
    const save = { ...createNewSave(), coinsUnlocked: false, armory: ['blast-powder'], charms: ['blast-powder'] };
    let run = createRun(level, save, { seed: 7 });
    const triple = findSet(run)!;
    run = runReducer(run, {
      type: 'MATCH',
      cards: triple,
      rewards: triple.map(plainReward),
      resolveWeapons: true,
    });
    const wonRun = { ...run, status: 'won' as const, endReason: 'defeated' as const, foeHp: 0, challengeMet: false };
    const res = applyLevelResult(save, level, 2, 0, wonRun);
    const onRetry = jest.fn();
    const onUserInspecting = jest.fn();
    const onOpenUnlocks = jest.fn();

    const view = render(
      wrap(
        <LevelResults
          level={level}
          run={wonRun}
          stars={2}
          result={{ ...res, save: { ...res.save, coinsUnlocked: false } }}
          startSave={save}
          unlocksRevealed={false}
          onUserInspecting={onUserInspecting}
          pendingUnlocksCount={2}
          onOpenUnlocks={onOpenUnlocks}
          mapUnlocked={false}
          campUnlocked={false}
          nextLevel={getLevel('1-5')}
          nextUnlocked
          onRetry={onRetry}
          onNext={noop}
          onMap={noop}
          onCamp={noop}
        />
      )
    );

    // Coins vault strictly gated on coinsUnlocked
    expect(view.queryByTestId('results-bank')).toBeNull();
    // Pending rewards replace Map / Next / Camp / Retry in the pinned bottom footer so rewards can never be skipped
    expect(view.queryByTestId('results-map')).toBeNull();
    expect(view.queryByTestId('results-camp')).toBeNull();
    expect(view.queryByTestId('results-next')).toBeNull();
    expect(view.queryByTestId('results-retry-nudge')).toBeNull();
    fireEvent.press(view.getByTestId('results-claim-rewards'));
    expect(onOpenUnlocks).toHaveBeenCalledTimes(1);
    // Damage Breakdown is expanded immediately by default and notifies onUserInspecting
    expect(view.getByTestId('battle-damage-story-chart')).toBeTruthy();
    fireEvent.press(view.getByTestId('battle-damage-story-toggle'));
    expect(onUserInspecting).toHaveBeenCalled();
    // Renamed "Detailed Game View" button
    expect(view.getByText('Detailed Game View')).toBeTruthy();
    expect(view.queryByText(/What happened/i)).toBeNull();

    // Once no rewards are pending, the first-time <3-star Retry nudge card appears and triggers onRetry
    view.rerender(
      wrap(
        <LevelResults
          level={level}
          run={wonRun}
          stars={2}
          result={{ ...res, save: { ...res.save, coinsUnlocked: false } }}
          startSave={save}
          unlocksRevealed
          onUserInspecting={onUserInspecting}
          pendingUnlocksCount={0}
          mapUnlocked={false}
          campUnlocked={false}
          nextLevel={getLevel('1-5')}
          nextUnlocked
          onRetry={onRetry}
          onNext={noop}
          onMap={noop}
          onCamp={noop}
        />
      )
    );
    expect(view.queryByTestId('results-map')).toBeNull();
    expect(view.queryByTestId('results-camp')).toBeNull();
    expect(view.getByTestId('results-retry-nudge')).toBeTruthy();
    fireEvent.press(view.getByTestId('results-retry-nudge-btn'));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('HighlightStageModal plays ONCE without infinite 60ms looping and supports Prev/Next stepping', () => {
    jest.useFakeTimers();
    const level = getLevel('1-2');
    const save = { ...createNewSave(), armory: ['blast-powder'], charms: ['blast-powder'] };
    const rec = new FightRecorder(101);
    let state = createRun(level, save, { seed: 101 });
    const triple = findSet(state)!;
    const action = {
      type: 'MATCH' as const,
      cards: triple,
      rewards: triple.map(plainReward),
      resolveWeapons: true,
    };
    rec.record(action, state);
    state = runReducer(state, action);
    const setIdx = state.log.findIndex(e => e.kind === 'set');
    const snap = replayMoveSnapshot(level, save, rec.toJSON(), setIdx)!;

    // Lead hit event carries the 3 real Cards so FxStage throws real Cards (no red-ball Comets!)
    const leadEv = snap.events.find(e => e.type === 'hit' || e.type === 'rainbow' || e.type === 'surge_hit');
    expect(leadEv?.cards).toHaveLength(3);

    const onPrev = jest.fn();
    const onNext = jest.fn();
    const view = render(
      wrap(
        <HighlightStageModal
          visible
          snapshot={snap}
          stepLabel="Highlight 1 of 3"
          canPrev={false}
          canNext
          onPrev={onPrev}
          onNext={onNext}
          onClose={noop}
        />
      )
    );

    // Advance 3 full seconds: must settle cleanly with zero infinite re-trigger loop!
    act(() => {
      jest.advanceTimersByTime(3000);
    });
    expect(view.getByText(/Highlight 1 of 3/)).toBeTruthy();
    fireEvent.press(view.getByTestId('highlight-next'));
    expect(onNext).toHaveBeenCalledTimes(1);
    view.unmount();
  });

  it('BattleHistory renders the animated Damage Breakdown graph from FightReplayData and Detailed Game View button', () => {
    const level = getLevel('1-4');
    const save = { ...createNewSave(), armory: ['blast-powder'], charms: ['blast-powder'] };
    let run = createRun(level, save, { seed: 22 });
    const triple = findSet(run)!;
    run = runReducer(run, {
      type: 'MATCH',
      cards: triple,
      rewards: triple.map(plainReward),
      resolveWeapons: true,
    });
    const replayData = fightReplayOf(run);
    const story = buildDamageStoryFromReplay(replayData);
    expect(story.totalDamage).toBeGreaterThan(0);
    expect(story.sources.length).toBeGreaterThan(0);

    const rec = battleRecord(level, run, { at: 1_000_000, stars: 2, coins: 10 });
    const view = render(wrap(<BattleHistory history={[rec]} save={save} now={1_050_000} />));
    fireEvent.press(view.getByTestId('history-battle'));
    expect(view.getByTestId('history-damage-story')).toBeTruthy();
    expect(view.getByTestId('history-damage-story-chart')).toBeTruthy();
    expect(view.getByText('Detailed Game View')).toBeTruthy();
  });

  it('MatchBreakdownReceipt miniature cards reconstruct Piñata / Holo / Mark badges from FightLogCard tags', () => {
    const cards: FightLogCard[] = [
      { shape: 'oval', color: 'red', number: 1, shading: 'solid', points: 6, bonusPoints: 4, tags: ['Holo +4 ×1.2', 'Mark: Piñata +14', 'Sticky 2'] },
      { shape: 'diamond', color: 'green', number: 2, shading: 'solid', points: 2, tags: ['Mark'] },
      { shape: 'squiggle', color: 'purple', number: 3, shading: 'solid', points: 2, tags: [] },
    ];
    const ignition: SetIgnition = {
      id: 1,
      math: {
        cards: 10,
        baseCards: 6,
        cardBonus: 4,
        collateral: {},
        flatBonus: 0,
        rainbow: false,
        extra: 0,
        combo: 0,
        sinceLastMs: 1200,
        diffTraits: 3,
        graceUsed: false,
        hit: 24,
        multiplier: 1.2,
      },
      turnDamage: 24,
      foeName: 'Prickle',
      lethal: false,
      isBossOrElite: false,
    };
    const bp = getArmoryWeapon('blast-powder')!;
    const view = render(
      wrap(
        <MatchBreakdownReceipt
          title="HOW THE MATCH HIT"
          ignition={ignition}
          cards={cards}
          context={{ heldWeapons: [bp], mode: 'preview' }}
        />
      )
    );
    // Miniature Card 0 renders the Piñata +14 mark badge instead of stripping it!
    expect(view.getAllByTestId('card-marked-badge').length).toBeGreaterThanOrEqual(2);
    expect(view.getByText('+14')).toBeTruthy();
  });

  it('LevelResults Claim Rewards subtitle wraps cleanly without numberOfLines={1} truncation', () => {
    const level = getLevel('1-2');
    const save = createNewSave();
    const run = { ...createRun(level, save, { seed: 3 }), status: 'won' as const, endReason: 'defeated' as const, foeHp: 0 };
    const res = applyLevelResult(save, level, 3, 0, run);
    const view = render(
      wrap(
        <LevelResults
          level={level}
          run={run}
          stars={3}
          result={res}
          unlocksRevealed={false}
          pendingUnlocksCount={2}
          onOpenUnlocks={noop}
          nextLevel={getLevel('1-3')}
          nextUnlocked
          onRetry={noop}
          onNext={noop}
          onMap={noop}
          onCamp={noop}
        />
      )
    );
    const subtitle = view.getByText(/2 new rewards waiting/);
    expect(subtitle.props.numberOfLines).toBeUndefined();
  });
});
