import React from 'react';
import { Platform } from 'react-native';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import RivalComparisonCard from '@/social/components/RivalComparisonCard';
import LeaderboardModal from '@/social/components/LeaderboardModal';
import ReplayTheaterModal from '@/social/components/ReplayTheaterModal';
import SharedReplayLandingModal from '@/social/components/SharedReplayLandingModal';
import { SocialReplayHost } from '@/social/components/SocialReplayHost';
import SpectatorReplayModal from '@/social/components/SpectatorReplayModal';
import type { SocialReplayResponse, SocialRunStats } from '@/social/protocol';
import { createMaxedSave, createNewSave } from '@/adventure/progress';
import { getLevel } from '@/adventure/data/levels';
import { resolveRunReliefOptions } from '@/adventure/data/relief';
import { FightRecorder, replayFight, replayMoveSnapshot, type FightRecording } from '@/adventure/engine/replay';
import { baseCardReward, createRun, runReducer, type RunAction } from '@/adventure/engine/run';
import { allSets } from '@/adventure/engine/sets';
import { extractReplaySaveSnapshot } from '@/social/pace';
import * as videoCapture from '@/social/videoCapture';
import * as socialShare from '@/social/share';
import { expectIds, makeLeaderboardEntry, makeSocialReplay, noop } from './testUtils/coopSpireTestHarness';

jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgTags());
jest.mock('react-native-safe-area-context', () => require('./testUtils/mockPresets').mockSafeAreaContext());
jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconText());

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
jest.mock('@/audio/fightAudio', () => ({ ...jest.requireActual('@/audio/fightAudio'), playSounds: (...args: unknown[]) => mockPlaySounds(...args) }));
jest.mock('@/components/enemies', () => require('./testUtils/mockPresets').mockEnemyView('text'));
jest.mock('@/components/weapons', () => require('./testUtils/mockPresets').mockWeaponView('text'));

jest.mock('@/social/client', () => {
  const { makeLeaderboardEntry: mkEntry } = require('./testUtils/coopSpireTestHarness');
  return {
    ensureSocialProfile: jest.fn(async () => ({
      playerId: 'p-self', displayName: 'TabbyAce', friendCode: 'TABBY7', favoriteFighter: 'Orange Tabby', authToken: 'secret-token',
    })),
    fetchSocialFriends: jest.fn(async () => ({ ok: true, friends: [] })),
    fetchSocialLeaderboard: jest.fn(async ({ view }: { view: string }) => ({
      ok: true,
      data: {
        scope: 'adventure:1-1', metric: 'dpm', view,
        entries: view === 'global' ? [mkEntry({
          replayId: 'RPL1234', playerId: 'p-rival', displayName: 'PixelFox', friendCode: 'FOX999', seed: 4242,
          stats: { dpm: 420, clearMs: 31200, biggestHit: 54, totalDamage: 220, matches: 11, mistakes: 0, stars: 3, victory: true },
          build: { fighter: 'Orange Tabby', levelId: '1-1', weapons: [{ id: 'blast-powder', level: 2 }] },
          paceTrace: [{ tMs: 0, foeHpPct: 1, dmg: 0 }, { tMs: 31200, foeHpPct: 0, dmg: 220 }],
          createdAt: 1730000000000,
        })] : [],
        selfEntry: null, totalCount: view === 'global' ? 1 : 0, friendCount: 0,
      },
    })),
    fetchSocialReplay: jest.fn(), pairSocialFriend: jest.fn(), removeSocialFriend: jest.fn(), updateSocialProfile: jest.fn(),
  };
});

const SELF_STATS: SocialRunStats = { dpm: 480, clearMs: 28000, biggestHit: 62, totalDamage: 224, matches: 12, mistakes: 0, stars: 3, victory: true };
const RIVAL_ENTRY = makeLeaderboardEntry({
  replayId: 'RPL7777', playerId: 'p-rival', displayName: 'Starlight', friendCode: 'STAR88', isFriend: true, seed: 1337,
  stats: { dpm: 410, clearMs: 31500, biggestHit: 48, totalDamage: 215, matches: 11, mistakes: 0, stars: 3, victory: true },
  build: { fighter: 'Orange Tabby', levelId: '1-1', weapons: [{ id: 'blast-powder', level: 1 }] },
  paceTrace: [{ tMs: 0, foeHpPct: 1, dmg: 0 }, { tMs: 15000, foeHpPct: 0.45, dmg: 118 }, { tMs: 31500, foeHpPct: 0, dmg: 215 }],
  createdAt: 1730000000000,
});

const makeRivalReplay = (overrides: Partial<SocialReplayResponse> = {}): SocialReplayResponse => makeSocialReplay({
  replayId: RIVAL_ENTRY.replayId, scope: RIVAL_ENTRY.scope, mode: RIVAL_ENTRY.mode, playerId: RIVAL_ENTRY.playerId,
  displayName: RIVAL_ENTRY.displayName, fighter: RIVAL_ENTRY.fighter, friendCode: RIVAL_ENTRY.friendCode,
  seed: RIVAL_ENTRY.seed, stats: RIVAL_ENTRY.stats, build: RIVAL_ENTRY.build, paceTrace: RIVAL_ENTRY.paceTrace,
  createdAt: RIVAL_ENTRY.createdAt, ...overrides,
});

const emptyWardrobe = (over: Record<string, unknown> = {}) => ({
  hat: null, eyewear: null, neck: null, outfit: null, cape: null, prop: null, eyeStyle: 'default' as const, swatches: {}, favoriteEmoteId: null, ...over,
});

function recordRunSteps(
  level: ReturnType<typeof getLevel>, save: ReturnType<typeof createMaxedSave>, seed: number,
  steps: number, opts: { preTicks?: number; postTickMs?: number; relief?: ReturnType<typeof resolveRunReliefOptions> } = {},
) {
  const recorder = new FightRecorder(seed);
  let live = createRun(level, save, { seed, ...(opts.relief ? { relief: opts.relief } : {}) });
  const dispatch = (action: RunAction) => { recorder.record(action, live); live = runReducer(live, action); };
  for (let step = 0; step < steps && live.status === 'playing'; step++) {
    for (let t = 0; t < (opts.preTicks ?? 0) && live.status === 'playing'; t++) dispatch({ type: 'TICK', ms: 500 });
    const cards = allSets(live.board, live.attributes)[0];
    if (!cards) break;
    dispatch({ type: 'MATCH', cards, rewards: cards.map(baseCardReward) });
    dispatch({ type: 'REPLACE', ids: cards.map(c => c.id) });
    if (opts.postTickMs) dispatch({ type: 'TICK', ms: opts.postTickMs });
  }
  return { live, rec: JSON.parse(JSON.stringify(recorder.toJSON())) as FightRecording };
}

describe('Social UI: RivalComparisonCard, LeaderboardModal & SpectatorReplayModal', () => {
  it('renders RivalComparisonCard dual pace curve, deltas, and action callbacks', () => {
    const [onWatchRival, onCopyRivalBuild, onRematchRival] = [jest.fn(), jest.fn(), jest.fn()];
    const view = render(
      <RivalComparisonCard
        selfFighter="Orange Tabby" selfStats={SELF_STATS}
        selfTrace={[{ tMs: 0, foeHpPct: 1, dmg: 0 }, { tMs: 14000, foeHpPct: 0.35, dmg: 145 }, { tMs: 28000, foeHpPct: 0, dmg: 224 }]}
        rival={{ relation: 'behind', entry: RIVAL_ENTRY, dpmDelta: 70, clearMsDelta: -3500, biggestHitDelta: 14 }}
        onWatchRival={onWatchRival} onCopyRivalBuild={onCopyRivalBuild} onRematchRival={onRematchRival}
      />,
    );
    expect(view.getByText(/You beat Starlight by 3\.5s/i)).toBeTruthy();
    fireEvent.press(view.getByTestId('rival-watch-btn'));
    expect(onWatchRival).toHaveBeenCalledWith('RPL7777');
    fireEvent.press(view.getByTestId('rival-copy-build-btn'));
    expect(onCopyRivalBuild).toHaveBeenCalledTimes(1);
    fireEvent.press(view.getByTestId('rival-rematch-btn'));
    expect(onRematchRival).toHaveBeenCalledTimes(1);
  });

  it('shows empty Friends invite CTA in LeaderboardModal and switches to Global leaderboard', async () => {
    const view = render(<LeaderboardModal visible initialView="friends" initialScope="adventure:1-1" adventureSave={createNewSave()} onClose={noop} />);
    await waitFor(() => expect(view.getByTestId('empty-friends-invite-btn')).toBeTruthy());
    fireEvent.press(view.getByTestId('audience-tab-global'));
    await waitFor(() => expect(view.getByText('PixelFox')).toBeTruthy());
  });

  it('hydrates and renders SpectatorReplayModal with playback speed, jump-to-best-hit, Copy Build & Save Video controls', () => {
    const replay = makeRivalReplay({
      replayBundle: {
        recordingJson: JSON.stringify({ format: 1, seed: 2026, actions: [{ type: 'TICK', ms: 500, n: 1 }] }),
        saveSnapshotJson: JSON.stringify(extractReplaySaveSnapshot(createNewSave())),
      },
    });
    const [onCopyBuild, onChallenge, onSaveVideo] = [jest.fn(), jest.fn(), jest.fn()];
    const view = render(<SpectatorReplayModal visible replay={replay} onCopyBuild={onCopyBuild} onChallenge={onChallenge} onSaveVideo={onSaveVideo} onClose={noop} />);
    expectIds(view, ['spectator-replay-modal', 'spectator-play-pause', 'spectator-speed-0.5', 'spectator-speed-1', 'spectator-speed-2', 'spectator-jump-peak']);
    fireEvent.press(view.getByTestId('spectator-copy-build')); expect(onCopyBuild).toHaveBeenCalledTimes(1);
    fireEvent.press(view.getByTestId('spectator-challenge')); expect(onChallenge).toHaveBeenCalledTimes(1);
    fireEvent.press(view.getByTestId('spectator-save-video')); expect(onSaveVideo).toHaveBeenCalledTimes(1);
  });

  it('replays Friendly Tailwind and standard fights bit-for-bit deterministically in replayFight, replayMoveSnapshot, and SpectatorReplayModal', () => {
    const level = getLevel('2-8');
    const tailwindSave = { ...createMaxedSave(), tailwindActive: true, consecutiveLosses: { [level.id]: 2 } };
    const twRelief = resolveRunReliefOptions(level, tailwindSave);
    expect(twRelief).toMatchObject({ tailwindActive: true, foeHpScale: 0.75, parryWindupScale: 1.25 });

    const { live, rec } = recordRunSteps(level, tailwindSave, 7771, 3, { preTicks: 4, relief: twRelief });
    expect(live.foeMaxHp).toBe(Math.round(level.foes[0].hp * 0.75));

    const replayed = replayFight(level, tailwindSave, rec);
    expect(replayed).toMatchObject({ foeMaxHp: live.foeMaxHp, foeHp: live.foeHp, totalDamage: live.totalDamage, matches: live.matches, elapsedMs: live.elapsedMs, tailwindActive: true, maxHearts: live.maxHearts });
    expect(replayed.relief?.parryWindupScale).toBe(1.25);
    expect(live.parry).not.toBeNull();
    expect(replayed.parry).toEqual(live.parry);
    expect(replayed.parry?.spec.windupMs).toBe(live.parry?.spec.windupMs);

    const snap = replayMoveSnapshot(level, tailwindSave, rec, 0)!;
    expect(snap).not.toBeNull();
    expect([snap.foeMaxHp, snap.entry.damage]).toEqual([live.foeMaxHp, live.log[0].damage]);

    const twReplay = makeRivalReplay({
      replayId: 'RPLTWIND2', scope: `adventure:${level.id}`, displayName: 'TailwindAce', fighter: tailwindSave.selectedFighter,
      friendCode: 'TWND22', seed: 7771, stats: { ...RIVAL_ENTRY.stats, totalDamage: live.totalDamage, matches: live.matches },
      build: { ...RIVAL_ENTRY.build, levelId: level.id },
      replayBundle: { recordingJson: JSON.stringify(rec), saveSnapshotJson: JSON.stringify(extractReplaySaveSnapshot(tailwindSave)) },
    });
    const view = render(<SpectatorReplayModal visible replay={twReplay} onClose={noop} />);
    expect(view.getByText(new RegExp(`/ ${live.foeMaxHp}\\b`))).toBeTruthy();
    view.unmount();
  });

  it('ReplayTheaterModal switches seamlessly between Full Fight and Highlight Video tabs, jumps to Peak markers with live audio, and preserves frozen wardrobe', async () => {
    mockFighterAvatar.mockClear(); mockPlaySounds.mockClear();
    const level = getLevel('1-2');
    const save = createMaxedSave();
    const { live, rec } = recordRunSteps(level, save, 4242, 5, { postTickMs: 600 });

    const frozenReplay = makeRivalReplay({
      replayId: 'THEATR1', scope: `adventure:${level.id}`, fighter: save.selectedFighter, seed: 4242,
      appearance: { v: 1, fighter: save.selectedFighter, wardrobe: emptyWardrobe({ hat: 'crown_gold', eyeStyle: 'star_eyes' }) },
      stats: { ...RIVAL_ENTRY.stats, totalDamage: live.totalDamage, biggestHit: live.biggestHit, matches: live.matches },
      build: { ...RIVAL_ENTRY.build, levelId: level.id },
      replayBundle: { recordingJson: JSON.stringify(rec), saveSnapshotJson: JSON.stringify(extractReplaySaveSnapshot(save)) },
    });

    const view = render(<ReplayTheaterModal visible replay={frozenReplay} initialMode="full" onClose={noop} />);
    expectIds(view, ['replay-theater-mode-tabs', 'replay-theater-tab-full', 'replay-theater-tab-highlights', 'replay-theater-scrubber', 'replay-theater-marker-0']);
    expect(mockFighterAvatar.mock.calls.find(c => c[0]?.loadoutOverride?.hat === 'crown_gold' && c[0]?.loadoutOverride?.eyeStyle === 'star_eyes')).toBeTruthy();

    fireEvent.press(view.getByTestId('replay-theater-marker-0'));
    expect(mockPlaySounds).toHaveBeenCalled();

    fireEvent.press(view.getByTestId('replay-theater-tab-highlights'));
    expectIds(view, ['highlight-reel-stage', 'highlight-reel-act-highlights', 'highlight-reel-battle-stage']);
    fireEvent.press(view.getByTestId('highlight-reel-tab-summary'));
    expectIds(view, ['highlight-reel-act-summary', 'reel-score-strip']);
    view.unmount();

    mockFighterAvatar.mockClear();
    const legacyView = render(<ReplayTheaterModal visible replay={{ ...frozenReplay, replayId: 'LEGACY1', appearance: null }} initialMode="full" onClose={noop} />);
    expect(mockFighterAvatar).toHaveBeenCalled();
    expect(mockFighterAvatar.mock.calls[mockFighterAvatar.mock.calls.length - 1][0].loadoutOverride).toMatchObject({ hat: null, eyeStyle: 'default' });
    legacyView.unmount();
  });

  it('ReplayTheaterModal gates server video downloads on native (#70) and renders honest Web capability UI', async () => {
    const replay = makeRivalReplay({
      replayId: 'CAP0001', displayName: 'CapCheck', friendCode: 'CAP111', seed: 2026,
      replayBundle: {
        recordingJson: JSON.stringify({ format: 1, seed: 2026, actions: [{ type: 'TICK', ms: 500, n: 1 }] }),
        saveSnapshotJson: JSON.stringify(extractReplaySaveSnapshot(createNewSave())),
      },
    });
    const capSpy = jest.spyOn(videoCapture, 'getVideoCaptureCapability');
    const prevOS = Platform.OS;
    const prevDoc = (globalThis as { document?: unknown }).document;
    try {
      // #70: On native (iOS/Android), server MP4 download controls are cleanly gated instead of attempting DOM downloads
      Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true });
      capSpy.mockResolvedValueOnce({ canRecordVideo: false, canCaptureDomPng: false, mimeType: null, reason: 'On-device DOM video capture is only available on supported Web browsers.' });
      const nativeView = render(<ReplayTheaterModal visible replay={replay} initialMode="highlights" onClose={noop} />);
      await waitFor(() => expectIds(nativeView, ['replay-theater-capability-note', 'replay-theater-share-link']));
      expect(nativeView.queryByTestId('highlight-reel-save-video')).toBeNull();
      nativeView.unmount();

      // On Web: missing replayBundle still shows honest unsupported note, while valid replayBundle unlocks Web video controls
      Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
      (globalThis as { document?: unknown }).document = { createElement: () => ({}) };
      capSpy.mockResolvedValueOnce({ canRecordVideo: false, canCaptureDomPng: true, mimeType: null, reason: 'Unsupported in Safari' });
      const unsupportedView = render(<ReplayTheaterModal visible replay={{ ...replay, replayBundle: null }} initialMode="highlights" onClose={noop} />);
      await waitFor(() => expectIds(unsupportedView, ['replay-theater-capability-note', 'replay-theater-save-png', 'replay-theater-share-link']));
      expect(unsupportedView.queryByTestId('highlight-reel-save-video')).toBeNull();
      unsupportedView.unmount();

      capSpy.mockResolvedValueOnce({ canRecordVideo: false, canCaptureDomPng: true, mimeType: null });
      const supportedView = render(<ReplayTheaterModal visible replay={replay} initialMode="highlights" onClose={noop} />);
      await waitFor(() => expectIds(supportedView, ['highlight-reel-save-video', 'clip-format-vertical', 'clip-format-match']));
      expect(supportedView.queryByTestId('replay-theater-capability-note')).toBeNull();
      supportedView.unmount();
    } finally {
      Object.defineProperty(Platform, 'OS', { value: prevOS, configurable: true });
      (globalThis as { document?: unknown }).document = prevDoc;
      capSpy.mockRestore();
    }
  });

  it('SharedReplayLandingModal uses frozen wardrobe, opens WeaponExplainer on weapon chip tap, and triggers Highlight Reel & Share actions', async () => {
    mockFighterAvatar.mockClear();
    const shareSpy = jest.spyOn(socialShare, 'shareRunResult').mockResolvedValue({ ok: true, channel: 'clipboard', message: 'Copied share card & replay link!' });
    const replay = makeRivalReplay({
      replayId: 'SHRD999',
      appearance: { v: 1, fighter: 'Orange Tabby', wardrobe: emptyWardrobe({ hat: 'wizard_hat', eyeStyle: 'happy_arcs' }) },
      build: { fighter: 'Orange Tabby', levelId: '1-1', weapons: [{ id: 'blast-powder', level: 2 }] },
      replayBundle: { recordingJson: JSON.stringify({ format: 1, seed: 1337, actions: [] }) },
    });
    const onWatchHighlights = jest.fn();

    const view = render(<SharedReplayLandingModal visible replay={replay} onWatch={noop} onWatchHighlights={onWatchHighlights} onChallenge={noop} onCopyBuild={noop} onClose={noop} />);
    expect(mockFighterAvatar).toHaveBeenCalled();
    expect(mockFighterAvatar.mock.calls[0][0].loadoutOverride.hat).toBe('wizard_hat');

    fireEvent.press(view.getByTestId('shared-replay-weapon-blast-powder'));
    expect(view.getByTestId('shared-replay-explainer-close')).toBeTruthy();
    fireEvent.press(view.getByTestId('shared-replay-explainer-close'));

    fireEvent.press(view.getByTestId('shared-replay-highlights-btn'));
    expect(onWatchHighlights).toHaveBeenCalledWith(replay);
    fireEvent.press(view.getByTestId('shared-replay-share-btn'));
    await waitFor(() => expect(shareSpy).toHaveBeenCalledTimes(1));
    view.unmount(); shareSpy.mockRestore();
  });

  it('SocialReplayHost mounts nothing when closed and opens ReplayTheaterModal in the requested mode', () => {
    const emptyView = render(<SocialReplayHost state={null} onClose={noop} />);
    expect(emptyView.queryByTestId('replay-theater-modal')).toBeNull();
    emptyView.unmount();

    const replay = makeRivalReplay({ replayId: 'HOST123', displayName: 'HostTest', friendCode: 'HST123', seed: 101, replayBundle: { recordingJson: JSON.stringify({ format: 1, seed: 101, actions: [] }) } });
    const openView = render(<SocialReplayHost state={{ replay, plan: null, initialMode: 'highlights', autoRecord: false }} onClose={noop} />);
    expectIds(openView, ['replay-theater-modal', 'highlight-reel-stage']);
    openView.unmount();
  });
});
