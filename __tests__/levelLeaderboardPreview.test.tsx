import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import LevelLeaderboardPreview from '@/social/components/LevelLeaderboardPreview';
import LeaderboardModal from '@/social/components/LeaderboardModal';
import LevelPreview from '@/adventure/components/LevelPreview';
import SpireSetup from '@/spire/components/SpireSetup';
import { createNewSave } from '@/adventure/progress';
import { getLevel, PRACTICE_LEVELS } from '@/adventure/data/levels';
import { loadSpireMeta } from '@/spire/save';
import { fetchSocialLeaderboard } from '@/social/client';

jest.mock('react-native-svg', () => ({
  __esModule: true,
  default: 'Svg',
  Svg: 'Svg',
  Circle: 'Circle',
  Ellipse: 'Ellipse',
  G: 'G',
  Path: 'Path',
  Polygon: 'Polygon',
  Polyline: 'Polyline',
  Line: 'Line',
  Rect: 'Rect',
  Defs: 'Defs',
  Pattern: 'Pattern',
  LinearGradient: 'LinearGradient',
  RadialGradient: 'RadialGradient',
  Stop: 'Stop',
}));

jest.mock('react-native-safe-area-context', () => {
  const ReactActual = require('react');
  return {
    useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
    SafeAreaInsetsContext: ReactActual.createContext({ top: 0, right: 0, bottom: 0, left: 0 }),
  };
});

jest.mock('@/components/Icon', () => {
  const { Text: RNText } = require('react-native');
  return function MockIcon({ name }: { name: string }) {
    return <RNText>{name}</RNText>;
  };
});

jest.mock('@/components/fighters', () => {
  const { Text: RNText } = require('react-native');
  return {
    FighterAvatar: ({ character }: { character: string }) => <RNText>{character}</RNText>,
  };
});

jest.mock('@/components/enemies', () => {
  const { Text: RNText } = require('react-native');
  return {
    EnemyAvatar: ({ enemy }: { enemy: { name: string } }) => <RNText>{enemy.name}</RNText>,
  };
});

jest.mock('@/components/weapons', () => {
  const { Text: RNText } = require('react-native');
  return {
    WeaponAvatar: ({ weapon }: { weapon: { name: string } }) => <RNText>{weapon.name}</RNText>,
  };
});

jest.mock('@/social/client', () => ({
  ensureSocialProfile: jest.fn(async () => ({
    playerId: 'self-1',
    displayName: 'TestCat',
    fighter: 'Orange Tabby',
    friendCode: 'CAT123',
    token: 'tok',
  })),
  fetchSocialFriends: jest.fn(async () => ({ ok: true, friends: [] })),
  fetchSocialReplay: jest.fn(async () => ({ ok: false, error: 'none' })),
  updateSocialProfile: jest.fn(async () => ({ ok: false, error: 'none' })),
  pairSocialFriend: jest.fn(async () => ({ ok: false, error: 'none' })),
  removeSocialFriend: jest.fn(async () => ({ ok: true })),
  fetchSocialLeaderboard: jest.fn(async ({ scope, metric, view }: { scope: string; metric: string; view: string }) => ({
    ok: true,
    data: {
      scope,
      metric,
      view,
      entries:
        view === 'global'
          ? [
              {
                rank: 1,
                replayId: 'TOP0001',
                scope,
                mode: scope.startsWith('summit') ? 'summit' : 'adventure',
                playerId: 'p-1',
                displayName: 'SpeedFox',
                fighter: 'Sly Fox',
                friendCode: 'FOX111',
                seed: 777,
                hasRecording: true,
                stats: {
                  dpm: 540,
                  clearMs: 24500,
                  biggestHit: 92,
                  totalDamage: 220,
                  matches: 10,
                  mistakes: 0,
                  stars: 3,
                  victory: true,
                },
                build: {
                  fighter: 'Sly Fox',
                  weapons: [{ id: 'blast-powder', level: 2 }],
                  skillNodes: [],
                },
                paceTrace: [{ tMs: 0, foeHpPct: 1, dmg: 0 }],
                createdAt: 1730000000000,
              },
            ]
          : [],
      selfEntry: null,
      totalCount: view === 'global' ? 1 : 0,
      friendCount: 0,
    },
  })),
}));

const noop = () => {};

describe('Inline pre-battle high scores (LevelLeaderboardPreview, LevelPreview & SpireSetup)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('displays top scores, toggles metrics/audience, and triggers Watch, Challenge & Full Board callbacks', async () => {
    const onOpenFull = jest.fn();
    const onWatch = jest.fn();
    const onChallenge = jest.fn();

    const view = render(
      <LevelLeaderboardPreview
        scope="adventure:1-2"
        title="HIGH SCORES · 1-2"
        onOpenFullLeaderboard={onOpenFull}
        onWatchReplayId={onWatch}
        onChallengeEntry={onChallenge}
        testID="test-lb"
      />,
    );

    // Collapsed by default so High Scores don't clutter pre-battle screens until clicked
    expect(view.queryByText('SpeedFox')).toBeNull();
    expect(fetchSocialLeaderboard).not.toHaveBeenCalled();

    fireEvent.press(view.getByTestId('test-lb-toggle'));

    // Defaults to Global when 0 cached friends so top scores show immediately on expand
    await waitFor(() => {
      expect(view.getByText('SpeedFox')).toBeTruthy();
      expect(view.getByText('540 DPM')).toBeTruthy();
    });

    fireEvent.press(view.getByTestId('test-lb-watch-1'));
    expect(onWatch).toHaveBeenCalledWith('TOP0001');

    fireEvent.press(view.getByTestId('test-lb-challenge-1'));
    expect(onChallenge).toHaveBeenCalledTimes(1);

    // Switch metric to Fastest Win
    fireEvent.press(view.getByTestId('test-lb-metric-fastest'));
    await waitFor(() => {
      expect(view.getByText('0:24.5')).toBeTruthy();
    });

    // Open full board preserving exact scope/view/metric
    fireEvent.press(view.getByTestId('test-lb-open-full'));
    expect(onOpenFull).toHaveBeenCalledWith('adventure:1-2', 'global', 'fastest');

    // Switch to Friends tab shows empty invite CTA
    fireEvent.press(view.getByTestId('test-lb-view-friends'));
    await waitFor(() => {
      expect(view.getByTestId('test-lb-invite-friends')).toBeTruthy();
    });
  });

  it('embeds header Scores button and inline High Scores card inside Adventure LevelPreview once Map & Camp unlock (and hides pre-1-3 and on sandbox)', async () => {
    const onOpenLeaderboard = jest.fn();
    const level = getLevel('1-2')!;
    // Pre-1-3 players do not see Scores / inline HIGH SCORES yet
    const preCampView = render(
      <LevelPreview
        level={level}
        save={createNewSave()}
        onClose={noop}
        onPlay={noop}
        onSelectFighter={noop}
        onSelectCharm={noop}
        onShowMechanic={noop}
        onOpenLeaderboard={onOpenLeaderboard}
      />,
    );
    expect(preCampView.queryByTestId('preview-leaderboard-btn')).toBeNull();
    expect(preCampView.queryByTestId('preview-leaderboard-card')).toBeNull();
    preCampView.unmount();

    const post13Save = { ...createNewSave(), stars: { '1-1': 3, '1-2': 3, '1-3': 1 } };
    const view = render(
      <LevelPreview
        level={level}
        save={post13Save}
        onClose={noop}
        onPlay={noop}
        onSelectFighter={noop}
        onSelectCharm={noop}
        onShowMechanic={noop}
        onOpenLeaderboard={onOpenLeaderboard}
      />,
    );

    expect(view.getByTestId('preview-leaderboard-btn')).toBeTruthy();
    expect(view.getByTestId('preview-leaderboard-card')).toBeTruthy();
    // Hidden by default until clicked
    expect(view.queryByText('SpeedFox')).toBeNull();

    fireEvent.press(view.getByTestId('preview-leaderboard-card-toggle'));
    await waitFor(() => {
      expect(view.getByText('SpeedFox')).toBeTruthy();
    });

    fireEvent.press(view.getByTestId('preview-leaderboard-btn'));
    expect(onOpenLeaderboard).toHaveBeenCalledWith('adventure:1-2', undefined, undefined, { lockScope: true });
    view.unmount();

    // Practice sandbox levels omit competitive leaderboards
    const sandbox = render(
      <LevelPreview
        level={PRACTICE_LEVELS[0]}
        save={createNewSave()}
        onClose={noop}
        onPlay={noop}
        onSelectFighter={noop}
        onSelectCharm={noop}
        onShowMechanic={noop}
        onOpenLeaderboard={onOpenLeaderboard}
      />,
    );
    expect(sandbox.queryByTestId('preview-leaderboard-btn')).toBeNull();
    expect(sandbox.queryByTestId('preview-leaderboard-card')).toBeNull();
  });

  it('embeds Ranks button and inline Summit High Scores card inside SpireSetup for Standard and Daily climbs', async () => {
    const onOpenLeaderboard = jest.fn();
    const view = render(
      <SpireSetup
        activeRun={null}
        meta={loadSpireMeta()}
        initialDailyDate="2026-12-01"
        onStartNew={noop}
        onResume={noop}
        onAbandonActive={noop}
        onExit={noop}
        onOpenLeaderboard={onOpenLeaderboard}
      />,
    );

    expect(view.getByTestId('spire-setup-leaderboard-btn')).toBeTruthy();
    expect(view.getByTestId('spire-setup-leaderboard-card')).toBeTruthy();
    expect(fetchSocialLeaderboard).not.toHaveBeenCalled();

    fireEvent.press(view.getByTestId('spire-setup-leaderboard-card-toggle'));
    await waitFor(() => {
      expect(fetchSocialLeaderboard).toHaveBeenCalledWith(
        expect.objectContaining({ scope: 'summit:standard' }),
        expect.anything(),
      );
    });

    fireEvent.press(view.getByTestId('spire-setup-leaderboard-btn'));
    expect(onOpenLeaderboard).toHaveBeenCalledWith('summit:standard', undefined, undefined, { lockScope: true });

    // Switch to Daily Climb tab and verify scope updates to today's Daily Summit
    fireEvent.press(view.getByTestId('spire-tab-daily'));
    await waitFor(() => {
      expect(fetchSocialLeaderboard).toHaveBeenCalledWith(
        expect.objectContaining({ scope: 'summit:daily:2026-12-01' }),
        expect.anything(),
      );
    });
  });

  it('locks LeaderboardModal strictly to that level when scopeLocked=true, and shows full multi-mode browser when scopeLocked=false', async () => {
    const lockedView = render(
      <LeaderboardModal
        visible
        initialScope="adventure:2-4"
        initialView="global"
        scopeLocked
        onClose={noop}
      />,
    );

    expect(lockedView.getByTestId('leaderboard-modal-title').props.children).toBe('Battle 2-4');
    expect(lockedView.getByTestId('leaderboard-locked-scope-banner')).toBeTruthy();
    expect(lockedView.getByText(/World 2 · vs Masked Bandit/i)).toBeTruthy();
    expect(lockedView.queryByTestId('scope-tab-adventure')).toBeNull();
    expect(lockedView.queryByTestId('scope-tab-daily-summit')).toBeNull();
    expect(lockedView.queryByTestId('scope-tab-summit')).toBeNull();
    expect(lockedView.queryByTestId('scope-level-1-1')).toBeNull();
    lockedView.unmount();

    const genericView = render(
      <LeaderboardModal
        visible
        initialScope="adventure:1-1"
        initialView="global"
        scopeLocked={false}
        onClose={noop}
      />,
    );

    expect(genericView.getByTestId('leaderboard-modal-title').props.children).toBe('Leaderboards');
    expect(genericView.queryByTestId('leaderboard-locked-scope-banner')).toBeNull();
    expect(genericView.getByTestId('scope-tab-adventure')).toBeTruthy();
    expect(genericView.getByTestId('scope-tab-daily-summit')).toBeTruthy();
    expect(genericView.getByTestId('scope-tab-summit')).toBeTruthy();
    expect(genericView.getByTestId('scope-level-1-1')).toBeTruthy();
    genericView.unmount();
  });
});
