import React from 'react';
import { Platform } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';
import { getLevel } from '@/adventure/data/levels';
import { createMaxedSave } from '@/adventure/progress';
import { createRun, runReducer } from '@/adventure/engine/run';
import { FightRecorder } from '@/adventure/engine/replay';
import { allSets } from '@/adventure/engine/sets';
import type { FightLogEntry } from '@/adventure/types';
import { buildAdventureSubmitRequest, extractReplaySaveSnapshot } from '@/social/pace';
import {
  buildHighlightReelFromFight, buildHighlightReelFromSocialReplay, extractHighlightMarkers,
  scoreMatchCoolness, selectHighlightMoments,
} from '@/social/highlightReel';
import HighlightReelModal from '@/social/components/HighlightReelModal';
import BattleReplayStage from '@/adventure/components/BattleReplayStage';
import HighlightStageModal from '@/adventure/components/HighlightStageModal';
import { fxClock } from '@/adventure/fx/clock';
import { useAnchors, useFightFx } from '@/adventure/fx';
import { makeFightLogSet, makeSocialReplay } from './testUtils/coopSpireTestHarness';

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
jest.mock('@/components/enemies', () => require('./testUtils/mockPresets').mockEnemyView('text'));
jest.mock('@/components/weapons', () => require('./testUtils/mockPresets').mockWeaponView('text'));

const mockPlaySounds = jest.fn((..._args: unknown[]) => 0);
jest.mock('@/audio/fightAudio', () => ({
  ...jest.requireActual('@/audio/fightAudio'),
  playSounds: (...args: unknown[]) => mockPlaySounds(...args),
}));

const makeSetEntry = (idx: number, damage: number, foeHp: number, extra: Partial<FightLogEntry> = {}): FightLogEntry =>
  makeFightLogSet({ t: (idx + 1) * 3200, damage, coins: 3, hearts: 3, foeHp, ...extra });

function recordFight(seed: number, steps: number, tickMs = 0) {
  const level = getLevel('1-2');
  const save = createMaxedSave();
  const recorder = new FightRecorder(seed);
  let run = createRun(level, save, { seed });
  for (let i = 0; i < steps && run.status === 'playing'; i++) {
    const found = allSets(run.board, run.attributes)[0];
    if (!found) break;
    const match = { type: 'MATCH' as const, cards: found };
    recorder.record(match, run);
    run = runReducer(run, match);
    if (tickMs > 0) {
      const tick = { type: 'TICK' as const, ms: tickMs };
      recorder.record(tick, run);
      run = runReducer(run, tick);
    }
  }
  const recording = recorder.toJSON();
  const submitReq = buildAdventureSubmitRequest({ level, run, save, stars: 3, recording });
  return { level, save, run, recording, submitReq };
}

describe('Highlight Reel Curation & Unified Real-React HighlightReelModal', () => {
  it('selects Top 5 coolest/highest matches in chronological order plus the Final Clincher (up to 6 clips)', () => {
    const log: FightLogEntry[] = [
      makeSetEntry(0, 22, 578),
      makeSetEntry(1, 48, 530, { lines: [{ type: 'evolution_start', text: 'Awakened!' }] }),
      makeSetEntry(2, 18, 512),
      makeSetEntry(3, 145, 367),
      makeSetEntry(4, 20, 347),
      makeSetEntry(5, 62, 285, { lines: [{ type: 'parry', amount: 15, text: 'Counter!' }] }),
      makeFightLogSet(
        { t: 7 * 3200, damage: 88, coins: 3, hearts: 3, foeHp: 197, lines: [{ type: 'blast', amount: 24 }, { type: 'laser', amount: 24 }] },
        { cards: 14, flatBonus: 6, multiplier: 2, rainbow: true, hit: 40, diffTraits: 3, sinceLastMs: 1800, combo: 4 },
      ),
      makeSetEntry(7, 74, 123),
      makeSetEntry(8, 35, 88),
      makeSetEntry(9, 92, 0),
    ];

    const selected = selectHighlightMoments(log, { maxTopMatches: 5 });
    expect(selected).toHaveLength(6);
    expect(selected[selected.length - 1]).toMatchObject({ moveIndex: 9, role: 'clincher', badge: 'KNOCKOUT BLOW' });

    const topIndices = selected.slice(0, 5).map(m => m.moveIndex);
    expect(topIndices).toEqual([...topIndices].sort((a, b) => a - b));
    expect(topIndices).not.toContain(9);
    for (const idx of [3, 1, 5, 6]) expect(topIndices).toContain(idx);
    expect(selected.find(m => m.moveIndex === 3)?.badge).toBe('PEAK HIT');
    expect(selected.find(m => m.moveIndex === 1)?.badge).toBe('EVOLUTION');
    expect(selected.find(m => m.moveIndex === 5)?.badge).toBe('CLUTCH PARRY');
  });

  it('reconstructs exact MoveSnapshots and real DamageStory from a real recorded fight and renders both Acts in HighlightReelModal', () => {
    const { level, save, run, recording, submitReq } = recordFight(1337, 12, 900);
    const plan = buildHighlightReelFromFight({
      displayName: 'TestPilot', mode: 'adventure', level, run, startSave: save, recording,
      replayId: 'REEL99', stars: 3, won: true, stats: submitReq.stats, build: submitReq.build,
    });

    expect(plan.clips.length).toBeGreaterThanOrEqual(1);
    expect(plan.clips.length).toBeLessThanOrEqual(6);
    expect(plan.clips[plan.clips.length - 1].role).toBe('clincher');
    expect(plan.clips[0].snapshot.boardBefore.length).toBeGreaterThanOrEqual(9);
    expect(plan.damageStory).not.toBeNull();
    expect(plan.damageStory!.totalDamage).toBeGreaterThan(0);

    const view = render(<HighlightReelModal visible plan={plan} autoRecord={false} onClose={jest.fn()} />);
    for (const id of ['highlight-reel-stage', 'highlight-reel-act-highlights', 'highlight-reel-battle-stage', 'replay-stage-highlight-badge']) {
      expect(view.getByTestId(id)).toBeTruthy();
    }
    fireEvent.press(view.getByTestId('highlight-reel-tab-summary'));
    for (const id of ['highlight-reel-act-summary', 'reel-score-strip', 'highlight-reel-damage-story', 'highlight-reel-damage-story-chart', 'highlight-reel-damage-story-rows']) {
      expect(view.getByTestId(id)).toBeTruthy();
    }
    view.unmount();
  });

  it('recognizes perfect_parry, link_burst, and echo in scoreMatchCoolness and exports timeline markers', () => {
    const perfectParryEntry = makeSetEntry(1, 55, 500, { lines: [{ type: 'perfect_parry', amount: 20, text: 'Perfect!' }] });
    const regularParryEntry = makeSetEntry(2, 55, 445, { lines: [{ type: 'parry', amount: 15, text: 'Counter!' }] });
    const linkEchoEntry = makeSetEntry(3, 70, 375, { lines: [{ type: 'link_burst' }, { type: 'echo' }] });
    const evoEntry = makeSetEntry(4, 65, 310, { lines: [{ type: 'evolution_start', text: 'Awakened!' }] });
    const koEntry = makeSetEntry(5, 120, 0);

    const ppScore = scoreMatchCoolness(perfectParryEntry);
    const pScore = scoreMatchCoolness(regularParryEntry);
    expect(ppScore.hasPerfectParry).toBe(true);
    expect(ppScore.hasParry).toBe(true);
    expect(ppScore.score).toBeGreaterThan(pScore.score);
    expect(scoreMatchCoolness(linkEchoEntry).cascadeCount).toBe(2);

    const markers = extractHighlightMarkers([perfectParryEntry, regularParryEntry, linkEchoEntry, evoEntry, koEntry]);
    expect(markers.length).toBeGreaterThanOrEqual(4);
    expect(markers.some(m => m.badge === 'PERFECT PARRY')).toBe(true);
    expect(markers.some(m => m.badge === 'MEGA CASCADE')).toBe(true);
    expect(markers.some(m => m.kind === 'evo')).toBe(true);
    expect(markers[markers.length - 1].kind).toBe('clincher');
  });

  it('buildHighlightReelFromSocialReplay replays in a single pass and prevents local wardrobe leakage when loadout is absent', () => {
    const { level, save, recording, submitReq } = recordFight(777, 6);
    const socialReplay = makeSocialReplay({
      replayId: 'SOC1234', scope: `adventure:${level.id}`, playerId: 'p-1', displayName: 'RivalCat',
      fighter: save.selectedFighter, friendCode: 'CAT123', seed: 777,
      stats: submitReq.stats, build: submitReq.build, paceTrace: submitReq.paceTrace, createdAt: 1730000000000,
      replayBundle: { recordingJson: JSON.stringify(recording), saveSnapshotJson: JSON.stringify(extractReplaySaveSnapshot(save)) },
    });

    const plan = buildHighlightReelFromSocialReplay(socialReplay);
    expect(plan.clips.length).toBeGreaterThanOrEqual(1);
    expect(plan.markers.length).toBe(plan.clips.length);
    expect(plan.loadout).toBeNull();
    expect(plan.clips[0].snapshot.loadout).toBeNull();
  });

  it('BattleReplayStage renders StageBackdrop, BuildAura, links, and explicit empty WardrobeLoadout when loadoutOverride is null', () => {
    mockFighterAvatar.mockClear();
    const level = getLevel('1-2');
    const run = createRun(level, createMaxedSave(), { seed: 55 });

    const Host: React.FC = () => {
      const anchors = useAnchors();
      const fx = useFightFx({ anchors, reduced: true });
      return (
        <BattleReplayStage
          anchors={anchors} fx={fx} fighter={run.fighter} loadoutOverride={null} foeName={run.foeName} foeIcon={run.foeIcon}
          biomeId={level.biome} foeHpBefore={run.foeMaxHp} foeHpAfter={Math.max(0, run.foeMaxHp - 20)} foeMaxHp={run.foeMaxHp}
          weapons={run.weapons} boardCards={run.board} connections={[{ id: 'link-0', positionA: 0, positionB: 4, createdAt: 0 }]}
          slotBonus={[5, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]} surgeActive animateAvatars reducedMotion
        />
      );
    };

    const view = render(<Host />);
    for (const id of ['run-stage-backdrop', 'board-slot-overlay', 'surge-glow']) expect(view.getByTestId(id)).toBeTruthy();
    expect(mockFighterAvatar).toHaveBeenCalled();
    const lastCallProps = mockFighterAvatar.mock.calls[mockFighterAvatar.mock.calls.length - 1][0];
    expect(lastCallProps.loadoutOverride).toBeTruthy();
    expect(lastCallProps.loadoutOverride.hat).toBeNull();
    expect(lastCallProps.loadoutOverride.eyeStyle).toBe('default');
    view.unmount();
  });

  it('HighlightStageModal plays live combat audio via useReplayStageController and restores fxClock.slow on unmount', () => {
    jest.useFakeTimers();
    mockPlaySounds.mockClear();
    const prevSlow = fxClock.slow;

    const { level, save, run, recording, submitReq } = recordFight(909, 1);
    const plan = buildHighlightReelFromFight({
      displayName: 'AudioTest', mode: 'adventure', level, run, startSave: save, recording,
      stars: 3, won: true, stats: submitReq.stats, build: submitReq.build,
    });

    const view = render(<HighlightStageModal visible snapshot={plan.clips[0].snapshot} onClose={jest.fn()} />);
    jest.advanceTimersByTime(120);
    expect(mockPlaySounds).toHaveBeenCalled();
    view.unmount();
    expect(fxClock.slow).toBe(prevSlow);
    jest.useRealTimers();
  });

  it('HighlightReelModal does not auto-POST to server clip renderer on open even with autoRecord=true and keeps Share Link inside a wrapping footer', () => {
    const prevFetch = globalThis.fetch;
    const prevOS = Platform.OS;
    const prevDoc = (globalThis as { document?: unknown }).document;
    const fetchMock = jest.fn(async () => new Response('error code: 1042', { status: 404 }));
    (globalThis as { fetch?: typeof fetch }).fetch = fetchMock as unknown as typeof fetch;
    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
    (globalThis as { document?: unknown }).document = { createElement: () => ({}) };
    try {
      const { level, save, run, recording, submitReq } = recordFight(1337, 6, 900);
      const plan = buildHighlightReelFromFight({
        displayName: 'TestPilot', mode: 'adventure', level, run, startSave: save, recording,
        replayId: 'REEL42', stars: 3, won: true, stats: submitReq.stats, build: submitReq.build,
      });

      const view = render(<HighlightReelModal visible plan={plan} autoRecord onClose={jest.fn()} />);
      expect(fetchMock).not.toHaveBeenCalled();
      expect(view.queryByTestId('highlight-reel-status')).toBeNull();
      expect(view.getByTestId('highlight-reel-save-video')).toBeTruthy();
      expect(view.getByTestId('highlight-reel-directors-cut')).toBeTruthy();
      expect(view.getByTestId('replay-theater-share-link')).toBeTruthy();
      view.unmount();
    } finally {
      Object.defineProperty(Platform, 'OS', { value: prevOS, configurable: true });
      (globalThis as { document?: unknown }).document = prevDoc;
      (globalThis as { fetch?: typeof fetch }).fetch = prevFetch;
    }
  });
});
