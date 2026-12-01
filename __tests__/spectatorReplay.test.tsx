import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import RivalComparisonCard from '@/social/components/RivalComparisonCard';
import LeaderboardModal from '@/social/components/LeaderboardModal';
import SpectatorReplayModal from '@/social/components/SpectatorReplayModal';
import type {
  SocialLeaderboardEntry,
  SocialReplayResponse,
  SocialRivalSummary,
  SocialRunStats,
} from '@/social/protocol';
import { createMaxedSave, createNewSave } from '@/adventure/progress';
import { getLevel } from '@/adventure/data/levels';
import { resolveRunReliefOptions } from '@/adventure/data/relief';
import { FightRecorder, replayFight, replayMoveSnapshot, type FightRecording } from '@/adventure/engine/replay';
import { baseCardReward, createRun, runReducer, type RunAction } from '@/adventure/engine/run';
import { allSets } from '@/adventure/engine/sets';
import { extractReplaySaveSnapshot } from '@/social/pace';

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

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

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
    playerId: 'p-self',
    displayName: 'TabbyAce',
    friendCode: 'TABBY7',
    favoriteFighter: 'Orange Tabby',
    authToken: 'secret-token',
  })),
  fetchSocialFriends: jest.fn(async () => ({
    ok: true,
    friends: [],
  })),
  fetchSocialLeaderboard: jest.fn(async ({ view }: { view: string }) => ({
    ok: true,
    data: {
      scope: 'adventure:1-1',
      metric: 'dpm',
      view,
      entries:
        view === 'global'
          ? [
              {
                rank: 1,
                replayId: 'RPL1234',
                playerId: 'p-rival',
                displayName: 'PixelFox',
                fighter: 'Orange Tabby',
                friendCode: 'FOX999',
                isFriend: false,
                isSelf: false,
                scope: 'adventure:1-1',
                mode: 'adventure',
                seed: 4242,
                hasRecording: true,
                stats: {
                  dpm: 420,
                  clearMs: 31200,
                  biggestHit: 54,
                  totalDamage: 220,
                  matches: 11,
                  mistakes: 0,
                  stars: 3,
                  victory: true,
                },
                build: {
                  fighter: 'Orange Tabby',
                  levelId: '1-1',
                  weapons: [{ id: 'blast-powder', level: 2 }],
                  skillNodes: [],
                },
                paceTrace: [
                  { tMs: 0, foeHpPct: 1, dmg: 0 },
                  { tMs: 31200, foeHpPct: 0, dmg: 220 },
                ],
                createdAt: 1730000000000,
              },
            ]
          : [],
      selfEntry: null,
      totalCount: view === 'global' ? 1 : 0,
      friendCount: 0,
    },
  })),
  fetchSocialReplay: jest.fn(),
  pairSocialFriend: jest.fn(),
  removeSocialFriend: jest.fn(),
  updateSocialProfile: jest.fn(),
}));

const SELF_STATS: SocialRunStats = {
  dpm: 480,
  clearMs: 28000,
  biggestHit: 62,
  totalDamage: 224,
  matches: 12,
  mistakes: 0,
  stars: 3,
  victory: true,
};

const RIVAL_ENTRY: SocialLeaderboardEntry = {
  rank: 1,
  replayId: 'RPL7777',
  playerId: 'p-rival',
  displayName: 'Starlight',
  fighter: 'Orange Tabby',
  friendCode: 'STAR88',
  isFriend: true,
  isSelf: false,
  scope: 'adventure:1-1',
  mode: 'adventure',
  seed: 1337,
  hasRecording: true,
  stats: {
    dpm: 410,
    clearMs: 31500,
    biggestHit: 48,
    totalDamage: 215,
    matches: 11,
    mistakes: 0,
    stars: 3,
    victory: true,
  },
  build: {
    fighter: 'Orange Tabby',
    levelId: '1-1',
    weapons: [{ id: 'blast-powder', level: 1 }],
    skillNodes: [],
  },
  paceTrace: [
    { tMs: 0, foeHpPct: 1, dmg: 0 },
    { tMs: 15000, foeHpPct: 0.45, dmg: 118 },
    { tMs: 31500, foeHpPct: 0, dmg: 215 },
  ],
  createdAt: 1730000000000,
};

describe('Social UI: RivalComparisonCard, LeaderboardModal & SpectatorReplayModal', () => {
  it('renders RivalComparisonCard dual pace curve, deltas, and action callbacks', () => {
    const onWatchRival = jest.fn();
    const onCopyRivalBuild = jest.fn();
    const onRematchRival = jest.fn();

    const rival: SocialRivalSummary = {
      relation: 'behind',
      entry: RIVAL_ENTRY,
      dpmDelta: 70,
      clearMsDelta: -3500,
      biggestHitDelta: 14,
    };

    const view = render(
      <RivalComparisonCard
        selfFighter="Orange Tabby"
        selfStats={SELF_STATS}
        selfTrace={[
          { tMs: 0, foeHpPct: 1, dmg: 0 },
          { tMs: 14000, foeHpPct: 0.35, dmg: 145 },
          { tMs: 28000, foeHpPct: 0, dmg: 224 },
        ]}
        rival={rival}
        onWatchRival={onWatchRival}
        onCopyRivalBuild={onCopyRivalBuild}
        onRematchRival={onRematchRival}
      />,
    );

    expect(view.getByText(/You beat Starlight by 3\.5s/i)).toBeTruthy();
    expect(view.getByTestId('rival-watch-btn')).toBeTruthy();
    fireEvent.press(view.getByTestId('rival-watch-btn'));
    expect(onWatchRival).toHaveBeenCalledWith('RPL7777');

    fireEvent.press(view.getByTestId('rival-copy-build-btn'));
    expect(onCopyRivalBuild).toHaveBeenCalledTimes(1);

    fireEvent.press(view.getByTestId('rival-rematch-btn'));
    expect(onRematchRival).toHaveBeenCalledTimes(1);
  });

  it('shows empty Friends invite CTA in LeaderboardModal and switches to Global leaderboard', async () => {
    const view = render(
      <LeaderboardModal
        visible
        initialView="friends"
        initialScope="adventure:1-1"
        adventureSave={createNewSave()}
        onClose={jest.fn()}
      />,
    );

    // Friends empty state encourages inviting friends
    await waitFor(() => {
      expect(view.getByTestId('empty-friends-invite-btn')).toBeTruthy();
    });

    // Switch to Global tab and see rival entry
    fireEvent.press(view.getByTestId('audience-tab-global'));
    await waitFor(() => {
      expect(view.getByText('PixelFox')).toBeTruthy();
    });
  });

  it('hydrates and renders SpectatorReplayModal with playback speed, jump-to-best-hit, Copy Build & Save Video controls', () => {
    const save = createNewSave();
    const recording: FightRecording = {
      format: 1,
      seed: 2026,
      actions: [{ type: 'TICK', ms: 500, n: 1 }],
    };

    const replay: SocialReplayResponse = {
      replayId: RIVAL_ENTRY.replayId,
      scope: RIVAL_ENTRY.scope,
      mode: RIVAL_ENTRY.mode,
      playerId: RIVAL_ENTRY.playerId,
      displayName: RIVAL_ENTRY.displayName,
      fighter: RIVAL_ENTRY.fighter,
      friendCode: RIVAL_ENTRY.friendCode,
      seed: RIVAL_ENTRY.seed,
      stats: RIVAL_ENTRY.stats,
      build: RIVAL_ENTRY.build,
      paceTrace: RIVAL_ENTRY.paceTrace,
      createdAt: RIVAL_ENTRY.createdAt,
      replayBundle: {
        recordingJson: JSON.stringify(recording),
        saveSnapshotJson: JSON.stringify(extractReplaySaveSnapshot(save)),
      },
    };

    const onCopyBuild = jest.fn();
    const onChallenge = jest.fn();
    const onSaveVideo = jest.fn();

    const view = render(
      <SpectatorReplayModal
        visible
        replay={replay}
        onCopyBuild={onCopyBuild}
        onChallenge={onChallenge}
        onSaveVideo={onSaveVideo}
        onClose={jest.fn()}
      />,
    );

    expect(view.getByTestId('spectator-replay-modal')).toBeTruthy();
    expect(view.getByTestId('spectator-play-pause')).toBeTruthy();
    expect(view.getByTestId('spectator-speed-0.5')).toBeTruthy();
    expect(view.getByTestId('spectator-speed-1')).toBeTruthy();
    expect(view.getByTestId('spectator-speed-2')).toBeTruthy();
    expect(view.getByTestId('spectator-jump-peak')).toBeTruthy();

    fireEvent.press(view.getByTestId('spectator-copy-build'));
    expect(onCopyBuild).toHaveBeenCalledTimes(1);

    fireEvent.press(view.getByTestId('spectator-challenge'));
    expect(onChallenge).toHaveBeenCalledTimes(1);

    fireEvent.press(view.getByTestId('spectator-save-video'));
    expect(onSaveVideo).toHaveBeenCalledTimes(1);
  });

  it('replays wagered (cauldronWager: 2) and Friendly Tailwind fights bit-for-bit deterministically in replayFight, replayMoveSnapshot, and SpectatorReplayModal', () => {
    const level = getLevel('2-8');
    const wagerSave = {
      ...createMaxedSave(),
      coinsUnlocked: true,
      coins: 500,
      cauldronWager: 2 as const,
      tailwindActive: false,
    };
    const seed = 7771;
    const relief = resolveRunReliefOptions(level, wagerSave);
    expect(relief.cauldronWager).toBe(2);
    expect(relief.foeHpScale).toBe(1.5);
    expect(relief.parryWindupScale).toBe(0.8);

    const recorder = new FightRecorder(seed);
    let live = createRun(level, wagerSave, { seed, relief });
    expect(live.foeMaxHp).toBe(Math.round(level.foes[0].hp * 1.5));

    const dispatch = (action: RunAction) => {
      recorder.record(action, live);
      live = runReducer(live, action);
    };

    // Play 3 deterministic Sets interleaved with ticks so damage, HP, and parry timers advance
    for (let step = 0; step < 3 && live.status === 'playing'; step++) {
      for (let t = 0; t < 4 && live.status === 'playing'; t++) {
        dispatch({ type: 'TICK', ms: 500 });
      }
      const sets = allSets(live.board, live.attributes);
      if (sets.length === 0) break;
      const cards = sets[0];
      dispatch({ type: 'MATCH', cards, rewards: cards.map(baseCardReward) });
      dispatch({ type: 'REPLACE', ids: cards.map(c => c.id) });
    }

    const rec = JSON.parse(JSON.stringify(recorder.toJSON())) as FightRecording;
    const replayed = replayFight(level, wagerSave, rec);
    expect(replayed.foeMaxHp).toBe(live.foeMaxHp);
    expect(replayed.foeHp).toBe(live.foeHp);
    expect(replayed.totalDamage).toBe(live.totalDamage);
    expect(replayed.matches).toBe(live.matches);
    expect(replayed.elapsedMs).toBe(live.elapsedMs);
    expect(replayed.cauldronWager).toBe(2);
    expect(replayed.relief?.parryWindupScale).toBe(0.8);
    expect(live.parry).not.toBeNull();
    expect(replayed.parry).toEqual(live.parry);
    expect(replayed.parry?.spec.windupMs).toBe(live.parry?.spec.windupMs);

    // Move snapshot also preserves exact wagered foeMaxHp and damage
    const snap = replayMoveSnapshot(level, wagerSave, rec, 0);
    expect(snap).not.toBeNull();
    expect(snap!.foeMaxHp).toBe(live.foeMaxHp);
    expect(snap!.entry.damage).toBe(live.log[0].damage);

    // Friendly Tailwind fight replays with identical boosted hearts, timer, and parry windup
    const tailwindSave = {
      ...createMaxedSave(),
      tailwindActive: true,
      consecutiveLosses: { [level.id]: 2 },
    };
    const twRelief = resolveRunReliefOptions(level, tailwindSave);
    expect(twRelief.tailwindActive).toBe(true);
    const twRec = new FightRecorder(seed);
    let twLive = createRun(level, tailwindSave, { seed, relief: twRelief });
    twRec.record({ type: 'TICK', ms: 500 }, twLive);
    twLive = runReducer(twLive, { type: 'TICK', ms: 500 });
    const twReplayed = replayFight(level, tailwindSave, twRec.toJSON());
    expect(twReplayed.tailwindActive).toBe(true);
    expect(twReplayed.maxHearts).toBe(twLive.maxHearts);
    expect(twReplayed.foeMaxHp).toBe(twLive.foeMaxHp);
    expect(twReplayed.relief?.parryWindupScale).toBe(1.25);

    // SpectatorReplayModal hydrates wagered save snapshot with exact boosted foeMaxHp
    const wagerReplay: SocialReplayResponse = {
      replayId: 'RPLWAGER2',
      scope: `adventure:${level.id}`,
      mode: 'adventure',
      playerId: RIVAL_ENTRY.playerId,
      displayName: 'WagerAce',
      fighter: wagerSave.selectedFighter,
      friendCode: 'WAGR22',
      seed,
      stats: { ...RIVAL_ENTRY.stats, totalDamage: live.totalDamage, matches: live.matches },
      build: { ...RIVAL_ENTRY.build, levelId: level.id },
      paceTrace: RIVAL_ENTRY.paceTrace,
      createdAt: RIVAL_ENTRY.createdAt,
      replayBundle: {
        recordingJson: JSON.stringify(rec),
        saveSnapshotJson: JSON.stringify(extractReplaySaveSnapshot(wagerSave)),
      },
    };
    const view = render(
      <SpectatorReplayModal visible replay={wagerReplay} onClose={jest.fn()} />,
    );
    expect(view.getByText(new RegExp(`/ ${live.foeMaxHp} HP`))).toBeTruthy();
  });
});
