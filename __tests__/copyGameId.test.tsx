import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import FightReplay from '@/adventure/components/FightReplay';
import BattleHistory from '@/adventure/components/BattleHistory';
import LevelResults from '@/adventure/components/LevelResults';
import { getLevel } from '@/adventure/data/levels';
import { createNewSave, applyLevelResult } from '@/adventure/progress';
import { battleRecord, buildFightDebugJson, fightReplayOf } from '@/adventure/history';
import { createRun, runReducer } from '@/adventure/engine/run';
import { FightRecorder } from '@/adventure/engine/replay';
import { allSets } from '@/adventure/engine/sets';
import {
  __enableAnalyticsForTests,
  __resetAnalyticsForTests,
  getAnalyticsInspectorState,
  stageEvent,
} from '@/analytics/posthog';
import {
  buildDirectorRequestFromPostHogEvent,
  classifyGameId,
} from '../scripts/lib/fetchGameById';

const mockCopyToClipboard = jest.fn<Promise<boolean>, [string]>(() => Promise.resolve(true));

jest.mock('react-native-svg', () => ({
  __esModule: true,
  default: 'Svg',
  Svg: 'Svg',
  Circle: 'Circle',
  Ellipse: 'Ellipse',
  G: 'G',
  Text: 'Text',
  TSpan: 'TSpan',
  TextPath: 'TextPath',
  Path: 'Path',
  Polygon: 'Polygon',
  Polyline: 'Polyline',
  Line: 'Line',
  Rect: 'Rect',
  Defs: 'Defs',
  LinearGradient: 'LinearGradient',
  RadialGradient: 'RadialGradient',
  Stop: 'Stop',
  ClipPath: 'ClipPath',
}));

jest.mock('@/components/Icon', () => ({
  __esModule: true,
  default: () => null,
}));

jest.mock('@/utils/clipboard', () => ({
  copyToClipboard: (text: string) => mockCopyToClipboard(text),
}));

const SAFE_METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, right: 0, bottom: 0, left: 0 },
};

const wrap = (node: React.ReactElement) => (
  <SafeAreaProvider initialMetrics={SAFE_METRICS}>{node}</SafeAreaProvider>
);

function buildSampleFight() {
  const level = getLevel('1-6');
  const save = createNewSave();
  const seed = 123456;
  const recorder = new FightRecorder(seed);
  let run = createRun(level, save, { seed });
  for (let i = 0; i < 2; i++) {
    const tick = { type: 'TICK' as const, ms: 500 };
    recorder.record(tick, run);
    run = runReducer(run, tick);
    const sets = allSets(run.board, run.attributes);
    if (sets.length > 0 && run.status === 'playing') {
      const match = { type: 'MATCH' as const, cards: sets[0] };
      recorder.record(match, run, { pickOffsetsMs: [0, 180, 390] });
      run = runReducer(run, match);
    }
  }
  const fightId = '1796739123456-123456';
  const record = battleRecord(level, run, { at: 1796739123456, stars: 3, coins: 10, fightId });
  const replay = fightReplayOf(run, { fightId });
  return { level, save, run, recorder, fightId, record, replay };
}

describe('Copy Game ID across FightReplay, LevelResults, BattleHistory, and ID Resolver', () => {
  beforeEach(() => {
    mockCopyToClipboard.mockClear();
    mockCopyToClipboard.mockResolvedValue(true);
    __resetAnalyticsForTests();
  });

  afterEach(() => {
    jest.useRealTimers();
    __resetAnalyticsForTests();
  });

  it('shows primary Copy Game ID in FightReplay, copies only the short ID, flushes staged PostHog event once, and keeps JSON fallback', async () => {
    jest.useFakeTimers();
    const origFetch = globalThis.fetch;
    const mockFetch = jest.fn(async () => ({ ok: true, status: 200 })) as unknown as typeof fetch;
    globalThis.fetch = mockFetch;
    __enableAnalyticsForTests();

    try {
      const { run, replay, save, fightId } = buildSampleFight();
      stageEvent('fight_ended', { fight_id: fightId, damage: run.totalDamage }, { fightId });
      expect(getAnalyticsInspectorState().stagedFightId).toBe(fightId);

      const view = render(
        wrap(<FightReplay run={run} replay={replay} fightId={fightId} save={save} visible onClose={jest.fn()} />),
      );

      // Visible Game ID pill + primary Copy Game ID button + compact JSON fallback
      expect(view.getByTestId('replay-game-id-pill')).toBeTruthy();
      expect(view.getByText(fightId)).toBeTruthy();
      const copyIdBtn = view.getByTestId('replay-copy-id');
      expect(copyIdBtn.props.accessibilityLabel).toBe('Copy Game ID');

      await act(async () => {
        fireEvent.press(copyIdBtn);
      });

      // Copies ONLY the short ID — NOT massive JSON
      expect(mockCopyToClipboard).toHaveBeenCalledTimes(1);
      expect(mockCopyToClipboard).toHaveBeenCalledWith(fightId);
      expect(view.getByTestId('replay-copy-id').props.accessibilityLabel).toBe('Copied ID!');

      // Staged fight_ended was committed immediately so the pasted ID resolves in PostHog right away
      expect(getAnalyticsInspectorState().stagedFightId).toBeNull();
      expect(mockFetch).toHaveBeenCalledTimes(1);

      // Compact JSON fallback still works and embeds fightId
      await act(async () => {
        fireEvent.press(view.getByTestId('replay-copy-json'));
      });
      expect(mockCopyToClipboard).toHaveBeenCalledTimes(2);
      const parsedJson = JSON.parse(mockCopyToClipboard.mock.calls[1][0]);
      expect(parsedJson.fightId).toBe(fightId);

      // Verify buildFightDebugJson preserves fightId directly too
      expect(buildFightDebugJson(replay, run.weapons, save).fightId).toBe(fightId);

      act(() => {
        jest.advanceTimersByTime(1600);
      });
      expect(view.getByTestId('replay-copy-id').props.accessibilityLabel).toBe('Copy Game ID');
      view.unmount();
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it('wires fightId from LevelResults into FightReplay for 1-tap Game ID copy', async () => {
    const { level, save, run, fightId } = buildSampleFight();
    const stars = 3;
    const result = applyLevelResult(save, level, stars, 0, run);

    const view = render(
      wrap(
        <LevelResults
          level={level}
          run={run}
          fightId={fightId}
          stars={stars}
          result={result}
          unlocksRevealed
          nextLevel={null}
          nextUnlocked={false}
          onRetry={jest.fn()}
          onNext={jest.fn()}
          onMap={jest.fn()}
          onCamp={jest.fn()}
        />,
      ),
    );

    fireEvent.press(view.getByTestId('results-replay'));
    await act(async () => {
      fireEvent.press(view.getByTestId('replay-copy-id'));
    });

    expect(mockCopyToClipboard).toHaveBeenCalledWith(fightId);
    view.unmount();
  });

  it('provides 1-tap Copy ID on expanded BattleHistory rows and forwards fightId to FightReplay', async () => {
    const { save, record, fightId } = buildSampleFight();
    const view = render(wrap(<BattleHistory history={[record]} save={save} now={record.at + 5000} />));

    fireEvent.press(view.getAllByTestId('history-battle')[0]);
    await act(async () => {
      fireEvent.press(view.getByTestId('history-copy-id'));
    });
    expect(mockCopyToClipboard).toHaveBeenCalledWith(fightId);

    fireEvent.press(view.getByTestId('history-replay'));
    await act(async () => {
      fireEvent.press(view.getByTestId('replay-copy-id'));
    });
    expect(mockCopyToClipboard).toHaveBeenLastCalledWith(fightId);
    view.unmount();
  });

  it('classifies fight_id, PostHog UUID, SocialHub replay codes, and share URLs accurately', () => {
    expect(classifyGameId('1796739123456-483768846')).toEqual({
      kind: 'fight_id',
      id: '1796739123456-483768846',
    });
    expect(classifyGameId('game:1796739123456-483768846')).toEqual({
      kind: 'fight_id',
      id: '1796739123456-483768846',
    });
    expect(classifyGameId('a644ca82-d01d-4fa7-a76d-1573618b39b1')).toEqual({
      kind: 'posthog_uuid',
      id: 'a644ca82-d01d-4fa7-a76d-1573618b39b1',
    });
    expect(classifyGameId('9JYBMKF')).toEqual({
      kind: 'social_replay',
      id: '9JYBMKF',
    });
    expect(classifyGameId('#9jybmkf')).toEqual({
      kind: 'social_replay',
      id: '9JYBMKF',
    });
    expect(classifyGameId('https://trioevo.com/r/9JYBMKF')).toEqual({
      kind: 'social_replay',
      id: '9JYBMKF',
    });
    expect(classifyGameId('not valid id at all!')).toBeNull();
  });

  it('hydrates a PostHog fight_ended event into a deterministic DirectorRenderRequest', () => {
    const { level, save, run, recorder, fightId } = buildSampleFight();
    const req = buildDirectorRequestFromPostHogEvent({
      uuid: 'a644ca82-d01d-4fa7-a76d-1573618b39b1',
      properties: {
        fight_id: fightId,
        mode: 'adventure',
        level_id: level.id,
        level_name: level.name,
        foe: run.foeName,
        fighter: run.fighter,
        outcome: 'won',
        damage: run.totalDamage,
        biggest_hit: run.biggestHit,
        dpm: 500,
        duration_ms: run.elapsedMs,
        sets: run.matches,
        mistakes: 0,
        stars: 3,
        weapons: run.weapons.map(w => w.id),
        recording: JSON.stringify(recorder.toJSON()),
        save: JSON.stringify(save),
      },
    });

    expect(req.replayId).toBe(fightId);
    expect(req.mode).toBe('adventure');
    expect(req.replayBundle.recordingJson).toBeTruthy();
    expect(req.replayBundle.saveSnapshotJson).toBeTruthy();
    expect(req.recordedMeta?.posthogUuid).toBe('a644ca82-d01d-4fa7-a76d-1573618b39b1');
  });
});
