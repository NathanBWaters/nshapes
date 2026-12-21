/**
 * Contraption Lab PostHog Telemetry Guardrails (`src/lab/analytics.ts`).
 *
 * Verifies:
 *  - Exactly ONE wide `fight_ended` event (`mode: 'lab'`) is staged per finished floor
 *  - `mode: 'lab'` stays strictly isolated from `adventure` and `spire` in `normalizeMode`
 *  - `rateLabFight` merges `fun_rating` + `fun_tags` in-place before commit/flush
 *  - `playerProfile.labFights` increments cleanly on flush
 *  - Rich `lab_*` rollout, fighter passive, relic, and cascade telemetry fields are emitted
 */
import { storage } from '@/utils/storage';
import {
  __enableAnalyticsForTests,
  __resetAnalyticsForTests,
  flush,
  readPlayerProfile,
} from '@/analytics/posthog';
import { normalizeMode } from '@/analytics/normalizers';
import { allSets } from '@/adventure/engine/sets';
import { createLabRun, resolveLabMatch, startLabFloor } from '@/lab/engine';
import {
  buildLabFightEventProps,
  commitLabFight,
  rateLabFight,
  stageLabFight,
} from '@/lab/analytics';

jest.mock('@/utils/storage', () => {
  const mem = new Map<string, string>();
  return {
    storage: {
      getString: (k: string) => mem.get(k),
      set: (k: string, v: string) => void mem.set(k, v),
      remove: (k: string) => void mem.delete(k),
    },
  };
});

const fetchMock = jest.fn();

beforeAll(() => {
  __enableAnalyticsForTests();
  (global as unknown as { fetch: typeof fetchMock }).fetch = fetchMock;
});

beforeEach(() => {
  __resetAnalyticsForTests();
  storage.remove('analytics_queue');
  storage.remove('analytics_opt_out');
  storage.remove('analytics_player_profile');
  fetchMock.mockReset();
});

describe('Contraption Lab PostHog Telemetry', () => {
  it('isolates mode: "lab" cleanly in normalizeMode so Lab never contaminates Adventure or Summit', () => {
    expect(normalizeMode('lab', 'lab-floor-1')).toBe('lab');
    expect(normalizeMode(undefined, 'lab-floor-3')).toBe('lab');
    expect(normalizeMode('adventure', '1-1')).toBe('adventure');
    expect(normalizeMode('spire', 'spire-1-1')).toBe('spire');
  });

  it('stages one wide fight_ended event, merges enjoyment ratings in-place, and flushes cleanly', async () => {
    fetchMock.mockResolvedValue({ ok: true, status: 200 });

    const base = createLabRun('wildfire_smelter', 404, 'Bandit Raccoon');
    const started = startLabFloor(base);
    const sets = allSets(started.fight.board, started.fight.activeAttributes);
    const afterMatch = resolveLabMatch(started.run, { ...started.fight, elapsedMs: 6200 }, sets[0]);

    const props = buildLabFightEventProps(afterMatch.run, afterMatch.fight, {
      fightId: 'lab-test-fight-1',
      outcome: 'won',
      endReason: 'ko',
    });

    expect(props.mode).toBe('lab');
    expect(props.level_id).toBe('lab-floor-1');
    expect(props.fighter).toBe('Bandit Raccoon');
    expect(props.lab_preset_id).toBe('wildfire_smelter');
    expect(props.lab_fighter_passive_id).toBe('raccoon_cut');
    expect(props.lab_floor).toBe(1);
    expect(props.lab_is_endless).toBe(false);
    expect(props.sets).toBe(1);
    expect(props.damage).toBeGreaterThan(0);
    expect(props.lab_longest_chain_steps).toBeGreaterThanOrEqual(2);
    expect(props.lab_top_chain_sources.length).toBeGreaterThan(0);
    expect(props.fun_rating).toBeNull();

    // Stage -> rate in-place -> commit -> flush: MUST emit exactly ONE `fight_ended` event!
    const stagedId = stageLabFight(afterMatch.run, afterMatch.fight, {
      fightId: 'lab-test-fight-1',
      outcome: 'won',
      endReason: 'ko',
    });
    expect(stagedId).toBe('lab-test-fight-1');

    const rated = rateLabFight(stagedId, { funRating: 'up', funTags: ['great_build', 'satisfying_combos'] });
    expect(rated.updatedStaged).toBe(true);

    expect(commitLabFight('next_floor')).toBe(true);
    await flush();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body.batch).toHaveLength(1);
    expect(body.batch[0].event).toBe('fight_ended');
    expect(body.batch[0].properties).toMatchObject({
      fight_id: 'lab-test-fight-1',
      mode: 'lab',
      fighter: 'Bandit Raccoon',
      lab_preset_id: 'wildfire_smelter',
      lab_fighter_passive_id: 'raccoon_cut',
      fun_rating: 'up',
      fun_score: 1,
      fun_tags: ['great_build', 'satisfying_combos'],
    });
    expect(body.batch[0].properties.$set?.lab_fights).toBe(1);

    const profile = readPlayerProfile();
    expect(profile.labFights).toBe(1);
    expect(profile.adventureFights).toBe(0);
    expect(profile.spireFights).toBe(0);
  });
});
