import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import RivalComparisonCard from '@/social/components/RivalComparisonCard';
import LeaderboardModal from '@/social/components/LeaderboardModal';
import ReplayTheaterModal from '@/social/components/ReplayTheaterModal';
import SharedReplayLandingModal from '@/social/components/SharedReplayLandingModal';
import { SocialReplayHost } from '@/social/components/SocialReplayHost';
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
import * as videoCapture from '@/social/videoCapture';
import * as socialShare from '@/social/share';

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
  Text: 'SvgText',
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

const mockFighterAvatar = jest.fn();
jest.mock('@/components/fighters', () => {
  const { Text: RNText } = require('react-native');
  return {
    FighterAvatar: (props: { character: string; loadoutOverride?: unknown }) => {
      mockFighterAvatar(props);
      return <RNText>{props.character}</RNText>;
    },
  };
});

const mockPlaySounds = jest.fn((..._args: unknown[]) => 0);
jest.mock('@/audio/fightAudio', () => {
  const actual = jest.requireActual('@/audio/fightAudio');
  return {
    ...actual,
    playSounds: (...args: unknown[]) => mockPlaySounds(...args),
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
    expect(view.getByText(new RegExp(`/ ${live.foeMaxHp}\\b`))).toBeTruthy();
    view.unmount();
  });

  it('ReplayTheaterModal switches seamlessly between Full Fight and Highlight Video tabs, jumps to Peak markers with live audio, and preserves frozen wardrobe', async () => {
    mockFighterAvatar.mockClear();
    mockPlaySounds.mockClear();

    const level = getLevel('1-2');
    const save = createMaxedSave();
    const seed = 4242;
    const recorder = new FightRecorder(seed);
    let live = createRun(level, save, { seed });

    for (let step = 0; step < 5 && live.status === 'playing'; step++) {
      const sets = allSets(live.board, live.attributes);
      if (sets.length === 0) break;
      const cards = sets[0];
      const matchAction: RunAction = { type: 'MATCH', cards, rewards: cards.map(baseCardReward) };
      recorder.record(matchAction, live);
      live = runReducer(live, matchAction);
      const replaceAction: RunAction = { type: 'REPLACE', ids: cards.map(c => c.id) };
      recorder.record(replaceAction, live);
      live = runReducer(live, replaceAction);
      const tickAction: RunAction = { type: 'TICK', ms: 600 };
      recorder.record(tickAction, live);
      live = runReducer(live, tickAction);
    }

    const frozenReplay: SocialReplayResponse = {
      replayId: 'THEATR1',
      scope: `adventure:${level.id}`,
      mode: 'adventure',
      playerId: 'p-rival',
      displayName: 'Starlight',
      fighter: save.selectedFighter,
      friendCode: 'STAR88',
      seed,
      appearance: {
        v: 1,
        fighter: save.selectedFighter,
        wardrobe: {
          hat: 'crown_gold',
          eyewear: null,
          neck: null,
          outfit: null,
          cape: null,
          prop: null,
          eyeStyle: 'star_eyes',
          swatches: {},
          favoriteEmoteId: null,
        },
      },
      stats: {
        ...RIVAL_ENTRY.stats,
        totalDamage: live.totalDamage,
        biggestHit: live.biggestHit,
        matches: live.matches,
      },
      build: { ...RIVAL_ENTRY.build, levelId: level.id },
      paceTrace: RIVAL_ENTRY.paceTrace,
      createdAt: RIVAL_ENTRY.createdAt,
      replayBundle: {
        recordingJson: JSON.stringify(recorder.toJSON()),
        saveSnapshotJson: JSON.stringify(extractReplaySaveSnapshot(save)),
      },
    };

    const view = render(
      <ReplayTheaterModal
        visible
        replay={frozenReplay}
        initialMode="full"
        onClose={jest.fn()}
      />,
    );

    // Seamless mode tabs & scrubber markers exist on Full Fight tab
    expect(view.getByTestId('replay-theater-mode-tabs')).toBeTruthy();
    expect(view.getByTestId('replay-theater-tab-full')).toBeTruthy();
    expect(view.getByTestId('replay-theater-tab-highlights')).toBeTruthy();
    expect(view.getByTestId('replay-theater-scrubber')).toBeTruthy();
    expect(view.getByTestId('replay-theater-marker-0')).toBeTruthy();

    // Frozen wardrobe was forwarded to FighterAvatar (not viewer's local wardrobe)
    const frozenCall = mockFighterAvatar.mock.calls.find(
      c => c[0]?.loadoutOverride?.hat === 'crown_gold' && c[0]?.loadoutOverride?.eyeStyle === 'star_eyes',
    );
    expect(frozenCall).toBeTruthy();

    // Clicking a highlight marker jumps to that beat & plays live combat audio via useReplayStageController
    fireEvent.press(view.getByTestId('replay-theater-marker-0'));
    expect(mockPlaySounds).toHaveBeenCalled();

    // Switch seamlessly inside the SAME modal to Highlight Video (9:16) tab -> Act 1 & Act 2
    fireEvent.press(view.getByTestId('replay-theater-tab-highlights'));
    expect(view.getByTestId('highlight-reel-stage')).toBeTruthy();
    expect(view.getByTestId('highlight-reel-act-highlights')).toBeTruthy();
    expect(view.getByTestId('highlight-reel-battle-stage')).toBeTruthy();

    fireEvent.press(view.getByTestId('highlight-reel-tab-summary'));
    expect(view.getByTestId('highlight-reel-act-summary')).toBeTruthy();
    expect(view.getByTestId('reel-score-strip')).toBeTruthy();

    view.unmount();

    // Legacy replay without appearance passes explicit empty loadoutOverride (never undefined!)
    mockFighterAvatar.mockClear();
    const legacyReplay: SocialReplayResponse = {
      ...frozenReplay,
      replayId: 'LEGACY1',
      appearance: null,
    };
    const legacyView = render(
      <ReplayTheaterModal visible replay={legacyReplay} initialMode="full" onClose={jest.fn()} />,
    );
    expect(mockFighterAvatar).toHaveBeenCalled();
    const legacyProps = mockFighterAvatar.mock.calls[mockFighterAvatar.mock.calls.length - 1][0];
    expect(legacyProps.loadoutOverride).toBeTruthy();
    expect(legacyProps.loadoutOverride.hat).toBeNull();
    expect(legacyProps.loadoutOverride.eyeStyle).toBe('default');
    legacyView.unmount();
  });

  it('ReplayTheaterModal renders honest video capability UI when browser cannot record video vs when supported', async () => {
    const save = createNewSave();
    const recording: FightRecording = {
      format: 1,
      seed: 2026,
      actions: [{ type: 'TICK', ms: 500, n: 1 }],
    };
    const replay: SocialReplayResponse = {
      replayId: 'CAP0001',
      scope: 'adventure:1-1',
      mode: 'adventure',
      playerId: 'p-rival',
      displayName: 'CapCheck',
      fighter: 'Orange Tabby',
      friendCode: 'CAP111',
      seed: 2026,
      stats: RIVAL_ENTRY.stats,
      build: RIVAL_ENTRY.build,
      paceTrace: RIVAL_ENTRY.paceTrace,
      createdAt: RIVAL_ENTRY.createdAt,
      replayBundle: {
        recordingJson: JSON.stringify(recording),
        saveSnapshotJson: JSON.stringify(extractReplaySaveSnapshot(save)),
      },
    };

    const capSpy = jest.spyOn(videoCapture, 'getVideoCaptureCapability');

    // Case 1: Replay WITHOUT a portable replayBundle + PNG supported -> hides Save Video, offers PNG + Share Link + honest note
    capSpy.mockResolvedValueOnce({
      canRecordVideo: false,
      canCaptureDomPng: true,
      mimeType: null,
      reason: 'Unsupported in Safari',
    });

    const replayWithoutBundle: SocialReplayResponse = {
      ...replay,
      replayBundle: null,
    };

    const unsupportedView = render(
      <ReplayTheaterModal visible replay={replayWithoutBundle} initialMode="highlights" onClose={jest.fn()} />,
    );
    await waitFor(() => {
      expect(unsupportedView.getByTestId('replay-theater-capability-note')).toBeTruthy();
      expect(unsupportedView.getByTestId('replay-theater-save-png')).toBeTruthy();
      expect(unsupportedView.getByTestId('replay-theater-share-link')).toBeTruthy();
    });
    expect(unsupportedView.queryByTestId('highlight-reel-save-video')).toBeNull();
    unsupportedView.unmount();

    // Case 2: Replay WITH a portable replayBundle -> universal 60 FPS server Save Video + format picker shown on ALL browsers (even Safari!)
    capSpy.mockResolvedValueOnce({
      canRecordVideo: false,
      canCaptureDomPng: true,
      mimeType: null,
    });

    const supportedView = render(
      <ReplayTheaterModal visible replay={replay} initialMode="highlights" onClose={jest.fn()} />,
    );
    await waitFor(() => {
      expect(supportedView.getByTestId('highlight-reel-save-video')).toBeTruthy();
      expect(supportedView.getByTestId('clip-format-vertical')).toBeTruthy();
      expect(supportedView.getByTestId('clip-format-match')).toBeTruthy();
    });
    expect(supportedView.queryByTestId('replay-theater-capability-note')).toBeNull();
    supportedView.unmount();

    capSpy.mockRestore();
  });

  it('SharedReplayLandingModal uses frozen wardrobe, opens WeaponExplainer on weapon chip tap, and triggers Highlight Reel & Share actions', async () => {
    mockFighterAvatar.mockClear();
    const shareSpy = jest.spyOn(socialShare, 'shareRunResult').mockResolvedValue({
      ok: true,
      channel: 'clipboard',
      message: 'Copied share card & replay link!',
    });

    const replay: SocialReplayResponse = {
      replayId: 'SHRD999',
      scope: 'adventure:1-1',
      mode: 'adventure',
      playerId: 'p-rival',
      displayName: 'Starlight',
      fighter: 'Orange Tabby',
      friendCode: 'STAR88',
      seed: 1337,
      appearance: {
        v: 1,
        fighter: 'Orange Tabby',
        wardrobe: {
          hat: 'wizard_hat',
          eyewear: null,
          neck: null,
          outfit: null,
          cape: null,
          prop: null,
          eyeStyle: 'happy_arcs',
          swatches: {},
          favoriteEmoteId: null,
        },
      },
      stats: RIVAL_ENTRY.stats,
      build: {
        fighter: 'Orange Tabby',
        levelId: '1-1',
        weapons: [{ id: 'blast-powder', level: 2 }],
        skillNodes: [],
      },
      paceTrace: RIVAL_ENTRY.paceTrace,
      createdAt: RIVAL_ENTRY.createdAt,
      replayBundle: {
        recordingJson: JSON.stringify({ format: 1, seed: 1337, actions: [] }),
      },
    };

    const onWatch = jest.fn();
    const onWatchHighlights = jest.fn();
    const onChallenge = jest.fn();
    const onCopyBuild = jest.fn();

    const view = render(
      <SharedReplayLandingModal
        visible
        replay={replay}
        onWatch={onWatch}
        onWatchHighlights={onWatchHighlights}
        onChallenge={onChallenge}
        onCopyBuild={onCopyBuild}
        onClose={jest.fn()}
      />,
    );

    // Frozen wardrobe passed to FighterAvatar
    expect(mockFighterAvatar).toHaveBeenCalled();
    expect(mockFighterAvatar.mock.calls[0][0].loadoutOverride.hat).toBe('wizard_hat');

    // Tappable weapon chip opens canonical WeaponExplainer modal
    fireEvent.press(view.getByTestId('shared-replay-weapon-blast-powder'));
    expect(view.getByTestId('shared-replay-explainer-close')).toBeTruthy();
    fireEvent.press(view.getByTestId('shared-replay-explainer-close'));

    // Direct Highlight Reel & Share Link actions work
    fireEvent.press(view.getByTestId('shared-replay-highlights-btn'));
    expect(onWatchHighlights).toHaveBeenCalledWith(replay);

    fireEvent.press(view.getByTestId('shared-replay-share-btn'));
    await waitFor(() => {
      expect(shareSpy).toHaveBeenCalledTimes(1);
    });

    view.unmount();
    shareSpy.mockRestore();
  });

  it('SocialReplayHost mounts nothing when closed and opens ReplayTheaterModal in the requested mode', () => {
    const emptyView = render(<SocialReplayHost state={null} onClose={jest.fn()} />);
    expect(emptyView.queryByTestId('replay-theater-modal')).toBeNull();
    emptyView.unmount();

    const replay: SocialReplayResponse = {
      replayId: 'HOST123',
      scope: 'adventure:1-1',
      mode: 'adventure',
      playerId: 'p-rival',
      displayName: 'HostTest',
      fighter: 'Orange Tabby',
      friendCode: 'HST123',
      seed: 101,
      stats: RIVAL_ENTRY.stats,
      build: RIVAL_ENTRY.build,
      paceTrace: RIVAL_ENTRY.paceTrace,
      createdAt: RIVAL_ENTRY.createdAt,
      replayBundle: {
        recordingJson: JSON.stringify({ format: 1, seed: 101, actions: [] }),
      },
    };

    const openView = render(
      <SocialReplayHost
        state={{ replay, plan: null, initialMode: 'highlights', autoRecord: false }}
        onClose={jest.fn()}
      />,
    );
    expect(openView.getByTestId('replay-theater-modal')).toBeTruthy();
    expect(openView.getByTestId('highlight-reel-stage')).toBeTruthy();
    openView.unmount();
  });
});
