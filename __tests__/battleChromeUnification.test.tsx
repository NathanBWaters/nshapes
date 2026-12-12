/**
 * Integration tests verifying Before-Battle (`BattleBriefingChrome`) and
 * Post-Battle (`BattleResultsChrome`) UI unification across Adventure Mode
 * and Starfall Summit.
 */
import React from 'react';
import { Dimensions } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { getLevel } from '@/adventure/data/levels';
import { createRun } from '@/adventure/engine/run';
import { applyLevelResult, createMaxedSave } from '@/adventure/progress';
import LevelPreview from '@/adventure/components/LevelPreview';
import LevelResults from '@/adventure/components/LevelResults';
import { reachableNodeIds } from '@/spire/engine/mapGen';
import {
  claimRewardEvolution,
  completeSpireBattle,
  createSpireRun,
  selectSpireNode,
} from '@/spire/engine/runState';
import SpireEncounterPreview from '@/spire/components/SpireEncounterPreview';
import SpireRewardScreen from '@/spire/components/SpireRewardScreen';
import SpireEndScreen from '@/spire/components/SpireEndScreen';

jest.mock('react-native-svg', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  const makeSvgMock = (name: string) => {
    const Comp = (props: any) => ReactActual.createElement(View, props, props?.children);
    Comp.displayName = name;
    return Comp;
  };
  const SvgRoot = makeSvgMock('Svg');
  return new Proxy(
    { __esModule: true, default: SvgRoot, Svg: SvgRoot } as Record<string, any>,
    {
      get(target, prop: string) {
        if (!(prop in target)) target[prop] = makeSvgMock(String(prop));
        return target[prop];
      },
    }
  );
});

jest.mock('@/components/Icon', () => {
  const { Text: RNText } = require('react-native');
  return function MockIcon({ name }: { name: string }) {
    return <RNText>{name}</RNText>;
  };
});

jest.mock('@/components/enemies', () => {
  const ReactActual = require('react');
  const { Text: RNText } = require('react-native');
  return {
    EnemyAvatar: ({ testID, enemy }: { testID?: string; enemy: { name: string } }) =>
      ReactActual.createElement(RNText, { testID }, enemy.name),
  };
});

jest.mock('@/components/fighters', () => {
  const ReactActual = require('react');
  const { Text: RNText } = require('react-native');
  return {
    FighterAvatar: ({
      testID,
      character,
    }: {
      testID?: string;
      character: string | { name: string };
    }) =>
      ReactActual.createElement(
        RNText,
        { testID },
        typeof character === 'string' ? character : character.name
      ),
  };
});

jest.mock('@/components/weapons', () => {
  const ReactActual = require('react');
  const { Text: RNText } = require('react-native');
  return {
    WeaponAvatar: ({ testID, weapon }: { testID?: string; weapon: { name: string } }) =>
      ReactActual.createElement(RNText, { testID }, weapon.name),
  };
});

jest.mock('@/audio', () => ({
  sfx: Object.assign(jest.fn(), { play: jest.fn(), tap: jest.fn(), tick: jest.fn() }),
  band: { cue: jest.fn(), fire: jest.fn(), finale: jest.fn(), slowMoDefeat: jest.fn(), audition: jest.fn() },
  music: { play: jest.fn(), stop: jest.fn(), setMood: jest.fn() },
}));

jest.mock('@/hooks/useReducedMotion', () => ({
  useReducedMotion: () => true,
}));

const SAFE_METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

const wrap = (node: React.ReactElement) => (
  <SafeAreaProvider initialMetrics={SAFE_METRICS}>{node}</SafeAreaProvider>
);

const collectText = (node: unknown, out: string[] = []): string => {
  if (node == null) return out.join(' ');
  if (typeof node === 'string' || typeof node === 'number') {
    out.push(String(node));
    return out.join(' ');
  }
  if (Array.isArray(node)) {
    for (const c of node) collectText(c, out);
    return out.join(' ');
  }
  if (typeof node === 'object') {
    const anyNode = node as { children?: unknown; props?: { children?: unknown } };
    if (anyNode.children) collectText(anyNode.children, out);
    else if (anyNode.props?.children) collectText(anyNode.props.children, out);
  }
  return out.join(' ');
};

describe('Before-Battle & Post-Battle Chrome Unification', () => {
  it('renders shared Before-Battle chrome in both Adventure LevelPreview and Summit SpireEncounterPreview', () => {
    const save = createMaxedSave();
    const level = getLevel('1-3');
    const onPlay = jest.fn();

    const advView = render(
      wrap(
        <LevelPreview
          level={level}
          save={save}
          onClose={jest.fn()}
          onPlay={onPlay}
          onSelectFighter={jest.fn()}
          onSelectCharm={jest.fn()}
          onShowMechanic={jest.fn()}
        />
      )
    );

    expect(advView.getByTestId('preview-enemy-avatar')).toBeTruthy();
    expect(advView.getByTestId('preview-enemy-hp')).toBeTruthy();
    expect(advView.getByTestId('preview-tabs')).toBeTruthy();
    expect(advView.getByTestId('preview-tab-briefing')).toBeTruthy();
    expect(advView.getByTestId('preview-tab-enemy')).toBeTruthy();
    expect(advView.getByTestId('preview-tab-loadout')).toBeTruthy();
    expect(advView.getByTestId('preview-main-objective')).toBeTruthy();
    expect(advView.getByTestId('preview-play')).toBeTruthy();

    fireEvent.press(advView.getByTestId('preview-tab-enemy'));
    expect(advView.getByTestId('preview-enemy-pane')).toBeTruthy();

    fireEvent.press(advView.getByTestId('preview-tab-loadout'));
    expect(advView.getByTestId('preview-loadout-pane')).toBeTruthy();

    let spireRun = createSpireRun('Orange Tabby', 0, 7701);
    const startId = reachableNodeIds(spireRun.map, spireRun.currentNodeId)[0];
    spireRun = selectSpireNode(spireRun, startId);
    const onFight = jest.fn();

    const spireView = render(
      wrap(
        <SpireEncounterPreview
          run={spireRun}
          encounter={spireRun.activeEncounter!}
          onFight={onFight}
          onInspectBuild={jest.fn()}
          onBack={jest.fn()}
        />
      )
    );

    expect(spireView.getByTestId('spire-encounter-preview')).toBeTruthy();
    expect(spireView.getByTestId('preview-enemy-avatar')).toBeTruthy();
    expect(spireView.getByTestId('spire-preview-hp')).toBeTruthy();
    expect(spireView.getByTestId('preview-tabs')).toBeTruthy();
    expect(spireView.getByTestId('spire-preview-tab-briefing')).toBeTruthy();
    expect(spireView.getByTestId('spire-preview-tab-gear')).toBeTruthy();
    expect(spireView.getByTestId('spire-preview-parry')).toBeTruthy();
    expect(spireView.getByTestId('spire-preview-challenges')).toBeTruthy();
    expect(spireView.getByTestId('preview-loadout-summary')).toBeTruthy();
    expect(spireView.getByTestId('spire-enter-fight')).toBeTruthy();

    fireEvent.press(spireView.getByTestId('preview-open-loadout'));
    expect(spireView.getByTestId('spire-preview-belt')).toBeTruthy();

    fireEvent.press(spireView.getByTestId('spire-enter-fight'));
    expect(onFight).toHaveBeenCalledTimes(1);
  });

  it('supports compact landscape layout on both LevelPreview and SpireEncounterPreview', () => {
    const spy = jest.spyOn(Dimensions, 'get').mockReturnValue({
      width: 667,
      height: 375,
      scale: 2,
      fontScale: 1,
    });
    try {
      const save = createMaxedSave();
      const advView = render(
        wrap(
          <LevelPreview
            level={getLevel('1-2')}
            save={save}
            onClose={jest.fn()}
            onPlay={jest.fn()}
            onSelectFighter={jest.fn()}
            onSelectCharm={jest.fn()}
            onShowMechanic={jest.fn()}
          />
        )
      );
      expect(advView.getByTestId('preview-enemy-avatar')).toBeTruthy();
      expect(advView.getByTestId('preview-play')).toBeTruthy();

      let spireRun = createSpireRun('Orange Tabby', 0, 7702);
      spireRun = selectSpireNode(spireRun, reachableNodeIds(spireRun.map, spireRun.currentNodeId)[0]);
      const spireView = render(
        wrap(
          <SpireEncounterPreview
            run={spireRun}
            encounter={spireRun.activeEncounter!}
            onFight={jest.fn()}
            onInspectBuild={jest.fn()}
          />
        )
      );
      expect(spireView.getByTestId('preview-enemy-avatar')).toBeTruthy();
      expect(spireView.getByTestId('spire-enter-fight')).toBeTruthy();
    } finally {
      spy.mockRestore();
    }
  });

  it('renders shared Post-Battle chrome in Adventure LevelResults, Summit SpireRewardScreen, and SpireEndScreen', () => {
    const save = createMaxedSave();
    const level = getLevel('1-3');
    const baseRun = createRun(level, save, { seed: 4242 });
    const wonRun = {
      ...baseRun,
      status: 'won' as const,
      endReason: 'defeated' as const,
      foeHp: 0,
      timeLeft: 41,
      elapsedMs: 39_000,
      totalDamage: 320,
      biggestHit: 48,
      matches: 14,
      mistakes: 0,
    };
    const result = applyLevelResult(save, level, 3, 12, wonRun);

    const advResults = render(
      wrap(
        <LevelResults
          level={level}
          run={wonRun}
          stars={3}
          result={result}
          unlocksRevealed
          nextLevel={getLevel('1-4')}
          nextUnlocked
          onRetry={jest.fn()}
          onNext={jest.fn()}
          onMap={jest.fn()}
          onCamp={jest.fn()}
          onOpenLeaderboard={jest.fn()}
        />
      )
    );

    expect(advResults.getByTestId('results-header-banner')).toBeTruthy();
    expect(advResults.getByTestId('results-fighter-avatar')).toBeTruthy();
    expect(advResults.getByTestId('results-enemy-avatar')).toBeTruthy();
    expect(advResults.getByTestId('results-title')).toBeTruthy();
    expect(advResults.getByTestId('results-hero-score')).toBeTruthy();
    expect(advResults.getByTestId('results-dpm')).toBeTruthy();
    expect(advResults.getByTestId('results-clear-time')).toBeTruthy();
    expect(advResults.getByTestId('results-time-left')).toBeTruthy();
    expect(advResults.getByTestId('results-biggest-hit')).toBeTruthy();
    expect(advResults.getByTestId('results-share-btn')).toBeTruthy();
    expect(advResults.getByTestId('results-leaderboard-btn')).toBeTruthy();
    expect(advResults.getByTestId('results-star-breakdown')).toBeTruthy();
    expect(advResults.getByTestId('results-actions')).toBeTruthy();

    // Summit Reward Screen shares hero matchup, score strip, and outcome checklist
    let spireRun = createSpireRun('Orange Tabby', 0, 7703);
    spireRun = selectSpireNode(spireRun, reachableNodeIds(spireRun.map, spireRun.currentNodeId)[0]);
    const enc = spireRun.activeEncounter!;
    const eliteRun: typeof spireRun = {
      ...spireRun,
      activeEncounter: { ...enc, kind: 'elite' },
    };
    const fightRun = {
      ...baseRun,
      status: 'won' as const,
      endReason: 'defeated' as const,
      foeHp: 0,
      timeLeft: 33,
      elapsedMs: 42_000,
      totalDamage: 240,
      biggestHit: 36,
      matches: 10,
      mistakes: 0,
    };
    const rewarded = completeSpireBattle(eliteRun, fightRun);
    const rewardWithSplitChallenges = {
      ...rewarded.reward!,
      challengeResults: [
        {
          id: 'ch-win',
          challenge: { kind: 'noMistakes' as const },
          rewardKind: 'free_reroll' as const,
          text: 'Win with 0 mistakes',
          rewardLabel: 'Free Reroll',
          inspiredBy: 'Precision Play',
          completed: true,
          detail: '0 mistakes',
        },
        {
          id: 'ch-miss',
          challenge: { kind: 'bigHit' as const, n: 60 },
          rewardKind: 'bonus_coins' as const,
          text: 'Deal 60+ damage in one Set',
          rewardLabel: '+50¢ Bonus',
          inspiredBy: 'Blast Powder',
          completed: false,
          detail: 'Best was 36 dmg',
        },
      ],
    };
    const rewardView = render(
      wrap(
        <SpireRewardScreen
          run={rewarded}
          reward={rewardWithSplitChallenges}
          lastFight={null}
          onClaimWeapon={jest.fn()}
          onRerollWeapons={jest.fn()}
          onSkipWeapon={jest.fn()}
          onClaimEvolution={evoId => claimRewardEvolution(rewarded, evoId)}
          onSkipEvolution={jest.fn()}
          onContinue={jest.fn()}
        />
      )
    );

    expect(rewardView.getByTestId('spire-reward-screen')).toBeTruthy();
    expect(rewardView.getByTestId('results-fighter-avatar')).toBeTruthy();
    expect(rewardView.getByTestId('results-enemy-avatar')).toBeTruthy();
    expect(rewardView.getByTestId('spire-reward-coins-earned')).toBeTruthy();
    expect(rewardView.getByTestId('spire-reward-time-left')).toBeTruthy();
    expect(collectText(rewardView.getByTestId('spire-reward-time-left'))).toContain('33s left');
    expect(rewardView.getByTestId('spire-reward-challenges')).toBeTruthy();
    expect(collectText(rewardView.getByTestId('spire-reward-challenges-tally'))).toContain('1/2 COMPLETE');
    expect(collectText(rewardView.getByTestId('spire-reward-challenge-0'))).toContain('Free Reroll');
    expect(collectText(rewardView.getByTestId('spire-reward-challenge-1'))).toContain('✗ MISSED');
    expect(rewardView.getByTestId('spire-reward-stage-tabs')).toBeTruthy();

    // Navigating to the Weapon stage hides matchup to surface draft cards immediately
    fireEvent.press(rewardView.getByTestId('spire-reward-stage-pill-weapon'));
    expect(rewardView.getByTestId('spire-weapon-draft')).toBeTruthy();
    expect(rewardView.queryByTestId('results-fighter-avatar')).toBeNull();

    // Summit End Screen (Victory + Defeat) shares hero stage, sunburst, & social bar
    const endWin = render(
      wrap(
        <SpireEndScreen
          run={{ ...rewarded, phase: 'victory' }}
          victory
          lastFight={null}
          onNewRun={jest.fn()}
          onExitToMenu={jest.fn()}
          onOpenLeaderboard={jest.fn()}
        />
      )
    );
    expect(endWin.getByTestId('spire-victory')).toBeTruthy();
    expect(endWin.getByTestId('spire-end-crest')).toBeTruthy();
    expect(endWin.getByTestId('spire-hero-share-btn')).toBeTruthy();
    expect(endWin.getByTestId('spire-hero-leaderboard-btn')).toBeTruthy();

    const endLoss = render(
      wrap(
        <SpireEndScreen
          run={{ ...rewarded, phase: 'defeat', defeatedBy: 'Direwolf' }}
          victory={false}
          lastFight={null}
          onNewRun={jest.fn()}
          onExitToMenu={jest.fn()}
        />
      )
    );
    expect(endLoss.getByTestId('spire-defeat')).toBeTruthy();
    expect(collectText(endLoss.getByTestId('spire-defeat'))).toContain('Direwolf');
  });
});
