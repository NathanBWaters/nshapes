import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import LeaderboardModal from '@/social/components/LeaderboardModal';
import UsernameModal from '@/social/components/UsernameModal';
import RivalComparisonCard from '@/social/components/RivalComparisonCard';
import LevelPreview from '@/adventure/components/LevelPreview';
import SpireSetup from '@/spire/components/SpireSetup';
import { createNewSave } from '@/adventure/progress';
import { getLevel, PRACTICE_LEVELS } from '@/adventure/data/levels';
import { loadSpireMeta } from '@/spire/save';
import { EMPTY_FROZEN_WARDROBE, type FrozenAppearanceSnapshot } from '@/social/protocol';
import { fetchSocialLeaderboard, updateSocialUsername } from '@/social/client';
import { SocialProfileStorage } from '@/social/profile';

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

const capturedFighterAvatars: { character: string; loadoutOverride?: unknown }[] = [];

jest.mock('@/components/fighters', () => {
  const { Text: RNText } = require('react-native');
  return {
    FighterAvatar: ({
      character,
      loadoutOverride,
    }: {
      character: string;
      loadoutOverride?: unknown;
    }) => {
      capturedFighterAvatars.push({ character, loadoutOverride });
      return <RNText>{character}</RNText>;
    },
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

const FROZEN_FOX_APPEARANCE: FrozenAppearanceSnapshot = {
  v: 1,
  fighter: 'Sly Fox',
  wardrobe: {
    hat: 'explorer_cap',
    eyewear: null,
    neck: 'explorer_neckerchief',
    outfit: null,
    cape: null,
    prop: null,
    eyeStyle: 'star_eyes',
    swatches: { hat: 'moss_green' },
    favoriteEmoteId: null,
  },
};

jest.mock('@/social/client', () => ({
  ensureSocialProfile: jest.fn(async () => ({
    playerId: 'self-1',
    displayName: 'Swift Tabby',
    hasCustomName: false,
    fighter: 'Orange Tabby',
    friendCode: 'CAT123',
    createdAt: 1,
    updatedAt: 1,
    token: 'tok',
  })),
  fetchSocialFriends: jest.fn(async () => ({ ok: true, friends: [] })),
  fetchSocialReplay: jest.fn(async () => ({ ok: false, error: 'none' })),
  updateSocialProfile: jest.fn(async () => ({ ok: false, error: 'none' })),
  updateSocialUsername: jest.fn(async (name: string) => ({
    ok: true,
    synced: true,
    profile: {
      playerId: 'self-1',
      displayName: name,
      hasCustomName: true,
      fighter: 'Orange Tabby',
      friendCode: 'CAT123',
      createdAt: 1,
      updatedAt: 2,
      token: 'tok',
    },
  })),
  subscribeSocialInvalidation: jest.fn(() => () => {}),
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
                appearance: FROZEN_FOX_APPEARANCE,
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
              {
                rank: 2,
                replayId: 'SELF002',
                scope,
                mode: scope.startsWith('summit') ? 'summit' : 'adventure',
                playerId: 'self-1',
                displayName: 'Swift Tabby',
                fighter: 'Orange Tabby',
                friendCode: 'CAT123',
                appearance: null,
                seed: 778,
                hasRecording: true,
                isSelf: true,
                stats: {
                  dpm: 420,
                  clearMs: 31000,
                  biggestHit: 70,
                  totalDamage: 180,
                  matches: 8,
                  mistakes: 0,
                  stars: 2,
                  victory: true,
                },
                build: {
                  fighter: 'Orange Tabby',
                  weapons: [],
                  skillNodes: [],
                },
                paceTrace: [{ tMs: 0, foeHpPct: 1, dmg: 0 }],
                createdAt: 1730000000001,
              },
            ]
          : [],
      selfEntry: null,
      totalCount: view === 'global' ? 2 : 0,
      friendCount: 0,
    },
  })),
}));

const noop = () => {};

describe('Clean pre-battle trophy chrome, LeaderboardModal overhaul & UsernameModal', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    capturedFighterAvatars.length = 0;
    SocialProfileStorage.clear();
  });

  it('tucks leaderboards strictly behind header trophy button inside Adventure LevelPreview (zero inline card clutter)', () => {
    const onOpenLeaderboard = jest.fn();
    const level = getLevel('1-2')!;
    // Pre-1-3 players do not see Scores trigger yet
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
    // Inline preview block is gone — pre-battle screen stays uncluttered
    expect(view.queryByTestId('preview-leaderboard-card')).toBeNull();
    expect(fetchSocialLeaderboard).not.toHaveBeenCalled();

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

  it('tucks Summit leaderboards strictly behind topBar Ranks trophy pill inside SpireSetup for Standard and Daily climbs', () => {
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
    expect(view.queryByTestId('spire-setup-leaderboard-card')).toBeNull();
    expect(fetchSocialLeaderboard).not.toHaveBeenCalled();

    fireEvent.press(view.getByTestId('spire-setup-leaderboard-btn'));
    expect(onOpenLeaderboard).toHaveBeenCalledWith('summit:standard', undefined, undefined, { lockScope: true });

    // Switch to Daily Climb tab and verify trophy button targets today's Daily Summit scope
    fireEvent.press(view.getByTestId('spire-tab-daily'));
    fireEvent.press(view.getByTestId('spire-setup-leaderboard-btn'));
    expect(onOpenLeaderboard).toHaveBeenCalledWith('summit:daily:2026-12-01', undefined, undefined, { lockScope: true });
  });

  it('defaults LeaderboardModal to Global when 0 friends, renders frozen avatars, YOU pill, and opens UsernameModal', async () => {
    const view = render(
      <LeaderboardModal
        visible
        initialScope="adventure:1-2"
        scopeLocked
        onClose={noop}
      />,
    );

    await waitFor(() => {
      expect(view.getByText('SpeedFox')).toBeTruthy();
      expect(view.getByTestId('leaderboard-self-badge')).toBeTruthy();
      expect(view.getByTestId('leaderboard-username-prompt')).toBeTruthy();
    });

    // Frozen wardrobe snapshot passed for rank 1, explicit EMPTY_FROZEN_WARDROBE for legacy null row
    const foxAvatar = capturedFighterAvatars.find(a => a.character === 'Sly Fox');
    expect(foxAvatar?.loadoutOverride).toEqual(FROZEN_FOX_APPEARANCE.wardrobe);

    const legacySelfRowAvatar = capturedFighterAvatars.find(
      a => a.character === 'Orange Tabby' && a.loadoutOverride !== undefined,
    );
    expect(legacySelfRowAvatar?.loadoutOverride).toEqual(EMPTY_FROZEN_WARDROBE);

    // Tapping inline edit on self row opens UsernameModal
    fireEvent.press(view.getByTestId('leaderboard-self-edit-name'));
    await waitFor(() => {
      expect(view.getByTestId('leaderboard-username-modal')).toBeTruthy();
    });
  });

  it('validates and saves usernames in UsernameModal and passes frozen wardrobe in RivalComparisonCard', async () => {
    const onSaved = jest.fn();
    const onClose = jest.fn();
    const modal = render(
      <UsernameModal visible fighter="Sly Fox" onSaved={onSaved} onClose={onClose} />,
    );

    // Profane input shows inline error and blocks submission
    fireEvent.changeText(modal.getByTestId('username-modal-input'), 'fuckface');
    expect(modal.getByTestId('username-modal-error')).toBeTruthy();
    fireEvent.press(modal.getByTestId('username-modal-save'));
    expect(updateSocialUsername).not.toHaveBeenCalled();

    // Valid username saves cleanly and closes
    fireEvent.changeText(modal.getByTestId('username-modal-input'), 'StarFox99');
    expect(modal.queryByTestId('username-modal-error')).toBeNull();
    fireEvent.press(modal.getByTestId('username-modal-save'));
    await waitFor(() => {
      expect(updateSocialUsername).toHaveBeenCalledWith(
        'StarFox99',
        expect.objectContaining({ fighter: 'Sly Fox' }),
      );
      expect(onSaved).toHaveBeenCalledTimes(1);
      expect(onClose).toHaveBeenCalledTimes(1);
    });
    modal.unmount();

    // RivalComparisonCard forwards rival frozen appearance wardrobe to FighterAvatar
    capturedFighterAvatars.length = 0;
    render(
      <RivalComparisonCard
        selfFighter="Orange Tabby"
        selfStats={{
          dpm: 500,
          clearMs: 26000,
          biggestHit: 80,
          totalDamage: 200,
          matches: 9,
          mistakes: 0,
          stars: 3,
          victory: true,
        }}
        selfTrace={[]}
        rival={{
          entry: {
            rank: 1,
            replayId: 'TOP0001',
            scope: 'adventure:1-2',
            mode: 'adventure',
            playerId: 'p-1',
            displayName: 'SpeedFox',
            fighter: 'Sly Fox',
            friendCode: 'FOX111',
            appearance: FROZEN_FOX_APPEARANCE,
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
            build: { fighter: 'Sly Fox', weapons: [], skillNodes: [] },
            paceTrace: [],
            createdAt: 1730000000000,
          },
          relation: 'ahead',
          dpmDelta: -40,
          clearMsDelta: 1500,
          biggestHitDelta: -12,
        }}
      />,
    );
    const rivalAvatar = capturedFighterAvatars.find(a => a.character === 'Sly Fox');
    expect(rivalAvatar?.loadoutOverride).toEqual(FROZEN_FOX_APPEARANCE.wardrobe);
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
    expect(lockedView.getByText(/World 2 · vs Inspector Shush-Lens/i)).toBeTruthy();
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
