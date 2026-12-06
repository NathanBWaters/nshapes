/**
 * Fight recordings (engine/replay.ts): a fight recorded action by action
 * plays back to the exact same end, and the recording is small enough to
 * send as one analytics event.
 */
import type { RunAction } from '@/adventure/engine/run';
import type { RunState } from '@/adventure/types';
import {
  buildPreviewRunState,
  buildReplayTimeline,
  FightRecorder,
  inflateAction,
  parseSocialReplayBundle,
  replayFight,
} from '@/adventure/engine/replay';

let mockRecorder: FightRecorder | null = null;

jest.mock('@/adventure/engine/run', () => {
  const actual = jest.requireActual('@/adventure/engine/run');
  return {
    ...actual,
    runReducer: (s: unknown, a: unknown) => {
      mockRecorder?.record(a as RunAction, s as RunState);
      return actual.runReducer(s, a);
    },
  };
});

// Imported after the mock so the bot dispatches through the recording reducer
// eslint-disable-next-line import/first
import { BOTS, simulateRun } from '@/adventure/engine/bot';
// eslint-disable-next-line import/first
import { getLevel, LEVELS, PRACTICE_LEVELS } from '@/adventure/data/levels';
// eslint-disable-next-line import/first
import { createMaxedSave, createNewSave } from '@/adventure/progress';

const summary = (s: RunState) => ({
  status: s.status,
  endReason: s.endReason,
  totalDamage: s.totalDamage,
  matches: s.matches,
  mistakes: s.mistakes,
  elapsedMs: s.elapsedMs,
  coins: s.coins,
  hearts: s.hearts,
  logLength: s.log.length,
});

describe('fight recordings', () => {
  const cases: [string, string, () => ReturnType<typeof createNewSave>][] = [
    ['first level, new save', '1-1', createNewSave],
    ['mid campaign, maxed save', '2-6', createMaxedSave],
    ['late campaign, maxed save', '4-5', createMaxedSave],
  ];

  it.each(cases)('replays to the same end: %s', (_name, levelId, makeSave) => {
    const level = getLevel(levelId);
    const save = { ...makeSave(), selectedFighter: makeSave().selectedFighter };
    for (const seed of [11, 4242]) {
      for (const tier of ['average', 'novice'] as const) {
        const bot = BOTS[tier] ?? BOTS.average;
        mockRecorder = new FightRecorder(seed);
        const { state } = simulateRun(level, save, bot, seed);
        const rec = JSON.parse(JSON.stringify(mockRecorder.toJSON()));
        mockRecorder = null;
        const again = replayFight(level, save, rec);
        expect(summary(again)).toEqual(summary(state));
        // One event is capped at 1 MB; keep recordings far below it
        expect(JSON.stringify(rec).length).toBeLessThan(200_000);
      }
    }
  });

  it('every level replays exactly, and its recording stays small', () => {
    const save = createMaxedSave();
    let biggest = 0;
    for (const level of [...LEVELS, ...PRACTICE_LEVELS.filter(l => !l.rules.sandbox)]) {
      mockRecorder = new FightRecorder(7);
      const { state } = simulateRun(level, save, BOTS.novice, 7);
      const rec = JSON.parse(JSON.stringify(mockRecorder.toJSON()));
      mockRecorder = null;
      expect({ level: level.id, ...summary(replayFight(level, save, rec)) }).toEqual({ level: level.id, ...summary(state) });
      biggest = Math.max(biggest, JSON.stringify(rec).length);
    }
    expect(biggest).toBeLessThan(200_000);
  }, 60_000);

  it('buildReplayTimeline replays in a single pass with boardBefore/boardAfter, attached event cards, snapshots, and peakFrameIndex', () => {
    const level = getLevel('1-2');
    const save = createMaxedSave();
    const seed = 4242;
    mockRecorder = new FightRecorder(seed);
    const { state } = simulateRun(level, save, BOTS.average, seed);
    const rec = JSON.parse(JSON.stringify(mockRecorder.toJSON()));
    mockRecorder = null;

    const timeline = buildReplayTimeline(level, save, rec);
    expect(summary(timeline.finalState)).toEqual(summary(state));
    expect(timeline.frames.length).toBeGreaterThan(1);
    expect(timeline.biomeId).toBe(level.biome);
    expect(timeline.totalMs).toBeGreaterThanOrEqual(1000);
    expect(timeline.snapshotsByMoveIndex.size).toBeGreaterThan(0);

    // Verify set action frames attach real Card objects from boardBefore onto hit events
    const setFrame = timeline.frames.find(f => f.isSetAction && f.newEvents.some(e => e.type === 'hit' || e.type === 'rainbow' || e.type === 'surge_hit'));
    expect(setFrame).toBeDefined();
    expect(setFrame!.boardBefore.length).toBeGreaterThanOrEqual(6);
    const leadEv = setFrame!.newEvents.find(e => e.type === 'hit' || e.type === 'rainbow' || e.type === 'surge_hit');
    expect(leadEv?.cards?.length).toBeGreaterThan(0);

    // Peak frame points to the highest damage step
    const peakFrame = timeline.frames[timeline.peakFrameIndex];
    expect(peakFrame).toBeDefined();
    expect(peakFrame.damage).toBeGreaterThan(0);

    // buildPreviewRunState constructs a full strongly-typed RunState from any snapshot
    const firstSnap = [...timeline.snapshotsByMoveIndex.values()][0];
    const preview = buildPreviewRunState(firstSnap);
    expect(preview.fighter).toBe(firstSnap.fighter);
    expect(preview.board).toHaveLength(firstSnap.boardBefore.length);
    expect(preview.synergy).toBeDefined();
    expect(preview.synergy.destruction).toBe(0);
    expect(preview.gear).toBeDefined();
    expect(typeof inflateAction).toBe('function');
  });

  it('parseSocialReplayBundle hydrates recording, level, save, and optional frozen wardrobe cleanly', () => {
    const level = getLevel('1-2');
    const save = createMaxedSave();
    const rec = { format: 1 as const, seed: 99, actions: [{ type: 'TICK' as const, ms: 250, n: 2 }] };

    const parsedWithWardrobe = parseSocialReplayBundle({
      scope: `adventure:${level.id}`,
      mode: 'adventure',
      build: {
        levelId: level.id,
        appearance: {
          wardrobe: {
            hat: 'chef-toque',
            eyeStyle: 'star_eyes',
            swatches: { hat: 'cream' },
          },
        },
      },
      replayBundle: {
        recordingJson: JSON.stringify(rec),
        saveSnapshotJson: JSON.stringify({ selectedFighter: save.selectedFighter }),
      },
    });

    expect(parsedWithWardrobe).not.toBeNull();
    expect(parsedWithWardrobe!.level.id).toBe(level.id);
    expect(parsedWithWardrobe!.frozenWardrobe).not.toBeNull();
    expect(parsedWithWardrobe!.frozenWardrobe!.hat).toBe('chef-toque');
    expect(parsedWithWardrobe!.frozenWardrobe!.eyeStyle).toBe('star_eyes');

    const parsedBare = parseSocialReplayBundle({
      scope: `adventure:${level.id}`,
      mode: 'adventure',
      build: { levelId: level.id },
      replayBundle: {
        recordingJson: JSON.stringify(rec),
      },
    });
    expect(parsedBare).not.toBeNull();
    expect(parsedBare!.frozenWardrobe).toBeNull();
  });
});
