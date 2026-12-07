import { getArmoryWeapon } from '@/adventure/data/armory';
import { getLevel } from '@/adventure/data/levels';
import { FightRecorder, type FightTape } from '@/adventure/engine/replay';
import { battleRecord } from '@/adventure/history';
import { applyLevelResult, createNewSave } from '@/adventure/progress';
import {
  FIGHT_EVENT,
  FIGHT_RATED_EVENT,
  commitAdventureFight,
  commitSpireFight,
  fightEventProps,
  markReplayOpened,
  rateFight,
  stageAdventureFight,
  stageSpireFight,
} from '@/analytics/fightEvent';
import { analyzeFights, normalizePostHogLikeEvent } from '@/analytics/dashboardEngine';
import {
  SESSION_TIMEOUT_MS,
  __enableAnalyticsForTests,
  __resetAnalyticsForTests,
  capture,
  computeJourneyStage,
  distinctId,
  flush,
  getAnalyticsInspectorState,
  identifyPlayer,
  installId,
  playerCode,
  readPlayerProfile,
  resetPlayerIdentity,
  touchSession,
} from '@/analytics/posthog';
import { playSet, startFight, tick, withWeapons } from './testUtils/adventureFight';

const mockMap = new Map<string, string>();
jest.mock('@/utils/storage', () => ({
  storage: {
    getString: (k: string) => mockMap.get(k),
    set: (k: string, v: string) => mockMap.set(k, v),
    remove: (k: string) => mockMap.delete(k),
  },
}));

const fetchMock = jest.fn(async () => ({ ok: true, status: 200 }));
(global as { fetch?: unknown }).fetch = fetchMock;

const makeWonRun = () => {
  const level = getLevel('1-1');
  let run = withWeapons(startFight({ level, features: ['hearts'] }), getArmoryWeapon('clarity-lens')!);
  run = tick(run, 10_000, 1000);
  while (run.status === 'playing') run = playSet(run);
  return { level, run };
};

const makeTape = (
  choices = { offered: ['clarity-lens', 'war-drum'], picked: ['clarity-lens'], bought: [], rerolls: 0 }
): FightTape => ({
  recording: new FightRecorder(4242).toJSON(),
  choices,
  save: createNewSave(),
});

const sentBatches = (): { event: string; distinct_id: string; properties: Record<string, unknown> }[] => {
  const out: { event: string; distinct_id: string; properties: Record<string, unknown> }[] = [];
  for (const call of fetchMock.mock.calls as unknown[][]) {
    const init = call[1] as { body?: string } | undefined;
    if (!init?.body) continue;
    const parsed = JSON.parse(init.body) as { batch?: typeof out };
    if (Array.isArray(parsed.batch)) {
      out.push(...parsed.batch);
    }
  }
  return out;
};

describe('analytics user journey, sessions & 1-event-per-game staging', () => {
  beforeEach(() => {
    mockMap.clear();
    fetchMock.mockClear();
    __resetAnalyticsForTests();
    __enableAnalyticsForTests();
  });

  it('derives deterministic support playerCode and resets profile cleanly on identity reset', () => {
    const id1 = installId();
    const code1 = playerCode();
    expect(distinctId()).toBe(id1);
    expect(code1).toMatch(/^NSH-[A-Z0-9]{8}$/);
    expect(playerCode()).toBe(code1);

    mockMap.set('analytics_distinct_id', 'linked-user-1');
    expect(distinctId()).toBe('linked-user-1');

    resetPlayerIdentity();
    expect(distinctId()).toBe(installId());
    expect(readPlayerProfile().totalFights).toBe(0);
  });

  it('tracks rolling 30-min sessions, fight index increments, and inactivity rollovers', () => {
    const t0 = 1_700_000_000_000;
    const s1 = touchSession(t0);
    expect(s1.sessionNumber).toBe(1);
    expect(s1.fightIndex).toBe(0);

    const s1Fight1 = touchSession(t0 + 60_000, { incrementFight: true });
    expect(s1Fight1.sessionNumber).toBe(1);
    expect(s1Fight1.fightIndex).toBe(1);

    const s1Fight2 = touchSession(t0 + 25 * 60_000, { incrementFight: true });
    expect(s1Fight2.sessionNumber).toBe(1);
    expect(s1Fight2.fightIndex).toBe(2);

    const s2 = touchSession(t0 + 25 * 60_000 + SESSION_TIMEOUT_MS + 1000, { incrementFight: true });
    expect(s2.sessionNumber).toBe(2);
    expect(s2.fightIndex).toBe(1);
  });

  it('computes player journey_stage accurately across progression milestones', () => {
    const base = readPlayerProfile();
    expect(computeJourneyStage({ ...base, totalFights: 0, highestLevelOrder: 0 })).toBe('new_player');
    expect(computeJourneyStage({ ...base, totalFights: 2, adventureFights: 1, levelsClearedCount: 0 })).toBe('onboarding');
    expect(computeJourneyStage({ ...base, totalFights: 2, adventureFights: 2, levelsClearedCount: 1 })).toBe('early_adventure');
    expect(computeJourneyStage({ ...base, adventureFights: 5, levelsClearedCount: 4, highestLevelOrder: 8 })).toBe('mid_adventure');
    expect(computeJourneyStage({ ...base, adventureFights: 10, levelsClearedCount: 8, highestLevelOrder: 16 })).toBe('late_adventure');
    expect(computeJourneyStage({ ...base, adventureFights: 20, levelsClearedCount: 12, highestWorldUnlocked: 4 })).toBe('veteran');
    expect(computeJourneyStage({ ...base, freePlayFights: 2, adventureFights: 0 })).toBe('free_play_explorer');

    // Spire-only players graduate cleanly out of onboarding across climb milestones (BUG #4)
    expect(computeJourneyStage({ ...base, totalFights: 1, spireFights: 1, totalWins: 0, spireHighestFloor: 1, spireHighestAct: 1 })).toBe('onboarding');
    expect(computeJourneyStage({ ...base, totalFights: 1, spireFights: 1, totalWins: 1, spireHighestFloor: 1, spireHighestAct: 1 })).toBe('early_adventure');
    expect(computeJourneyStage({ ...base, totalFights: 2, spireFights: 2, adventureFights: 0 })).toBe('early_adventure');
    expect(computeJourneyStage({ ...base, totalFights: 5, spireFights: 5, adventureFights: 0 })).toBe('mid_adventure');
    expect(computeJourneyStage({ ...base, totalFights: 8, spireFights: 8, adventureFights: 0 })).toBe('late_adventure');
    expect(computeJourneyStage({ ...base, totalFights: 15, spireFights: 15, adventureFights: 0 })).toBe('veteran');
    expect(computeJourneyStage({ ...base, totalFights: 55, spireFights: 55, adventureFights: 0, spireHighestFloor: 99, spireHighestAct: 11 })).toBe('veteran');

    // Monotonicity: adding a lost Adventure fight after Free Play never regresses stage
    expect(computeJourneyStage({ ...base, totalFights: 3, freePlayFights: 2, adventureFights: 1, levelsClearedCount: 0 })).toBe('free_play_explorer');
  });

  it('merges rating, feedback tags, and replay inspection into ONE wide fight_ended event', async () => {
    const { level, run } = makeWonRun();
    const record = battleRecord(level, run, { at: 1_700_000_100_000 });
    const tape = makeTape();
    const afterSave = applyLevelResult(createNewSave(), level, 3, 10, run).save;

    const fightId = stageAdventureFight(level, run, record, tape, { afterSave });
    expect(getAnalyticsInspectorState().stagedFightId).toBe(fightId);
    expect(sentBatches()).toHaveLength(0);

    const r1 = rateFight(fightId, { funRating: 'up', funTags: ['close_call', 'great_build'] }, { source: 'results' });
    expect(r1.updatedStaged).toBe(true);
    expect(markReplayOpened(fightId)).toBe(true);

    const r2 = rateFight(fightId, { funRating: 'down', funTags: ['unfair_rng', 'too_easy', 'bug_in_game'] }, { source: 'results' });
    expect(r2.updatedStaged).toBe(true);
    expect(sentBatches()).toHaveLength(0);

    expect(commitAdventureFight('next_level')).toBe(true);
    await flush();

    const events = sentBatches();
    expect(events).toHaveLength(1);
    const ev = events[0];
    expect(ev.event).toBe(FIGHT_EVENT);
    expect(ev.properties.fight_id).toBe(fightId);
    expect(ev.properties.fun_rating).toBe('down');
    expect(ev.properties.fun_score).toBe(0);
    expect(ev.properties.fun_tags).toEqual(['unfair_rng', 'too_easy', 'bug_in_game']);
    const normalized = normalizePostHogLikeEvent(ev as unknown as Record<string, unknown>);
    expect(normalized?.funTags).toEqual(['unfair_rng', 'too_easy', 'bug_in_game']);
    const report = analyzeFights(normalized ? [normalized] : []);
    expect(report.enjoyment.tags.find(t => t.tag === 'too_easy')).toMatchObject({ label: 'Too easy', polarity: 'down', count: 1 });
    expect(report.enjoyment.tags.find(t => t.tag === 'bug_in_game')).toMatchObject({ label: 'Bug in game', polarity: 'down', count: 1 });
    expect(ev.properties.replay_opened).toBe(true);
    expect(ev.properties.commit_reason).toBe('next_level');
    expect(ev.properties.weapons_offered).toEqual(['clarity-lens', 'war-drum']);
    expect(ev.properties.weapons_picked).toEqual(['clarity-lens']);
    expect(ev.properties.shop_rerolls).toBe(0);
    expect(ev.properties.session_fight_index).toBe(1);
    expect(ev.properties.journey_stage).toBe('early_adventure');

    expect(ev.properties.$set_once).toBeDefined();
    expect((ev.properties.$set as Record<string, unknown>).total_fights).toBe(1);
    expect((ev.properties.$set as Record<string, unknown>).fun_rate).toBe(0);
    expect((ev.properties.$set as Record<string, unknown>).fun_ratings_count).toBe(1);
  });

  it('falls back to fight_rated when editing an already-committed fight from Camp History', async () => {
    const { level, run } = makeWonRun();
    const record = battleRecord(level, run, { at: 1_700_000_200_000 });
    const fightId = stageAdventureFight(level, run, record, makeTape());
    commitAdventureFight('map');
    await flush();
    expect(sentBatches()).toHaveLength(1);

    const late = rateFight(fightId, { funRating: 'up', funTags: ['fair_challenge'] }, { source: 'history' });
    expect(late.updatedStaged).toBe(false);
    await flush();

    const events = sentBatches();
    expect(events).toHaveLength(2);
    expect(events[1].event).toBe(FIGHT_RATED_EVENT);
    expect(events[1].properties.fight_id).toBe(fightId);
    expect(events[1].properties.fun_rating).toBe('up');
    expect(events[1].properties.source).toBe('history');
  });

  it('emits retrospective fight_rated from results and spire when staged fight_ended was already committed on app_backgrounded', async () => {
    const { level, run } = makeWonRun();
    const record = battleRecord(level, run, { at: 1_700_000_250_000 });
    const fightId = stageAdventureFight(level, run, record, makeTape());

    // App backgrounds while player is viewing Results -> commits & clears staged fight_ended
    expect(commitAdventureFight('app_backgrounded')).toBe(true);
    await flush();
    expect(sentBatches()).toHaveLength(1);
    expect(sentBatches()[0].properties.commit_reason).toBe('app_backgrounded');

    // Player returns to Results and taps thumbs down + "Too easy" -> must still emit fight_rated!
    const lateResults = rateFight(
      fightId,
      { funRating: 'down', funTags: ['too_easy'] },
      { source: 'results' }
    );
    expect(lateResults.updatedStaged).toBe(false);
    await flush();

    const events = sentBatches();
    expect(events).toHaveLength(2);
    expect(events[1].event).toBe(FIGHT_RATED_EVENT);
    expect(events[1].properties.fight_id).toBe(fightId);
    expect(events[1].properties.fun_rating).toBe('down');
    expect(events[1].properties.fun_score).toBe(0);
    expect(events[1].properties.fun_tags).toEqual(['too_easy']);
    expect(events[1].properties.source).toBe('results');

    // Same guarantee for Spire reward screen after app_backgrounded
    const spireFightId = stageSpireFight(level, run, record, makeTape(), {
      spire: {
        runId: 'spire-bg-1',
        act: 1,
        floor: 2,
        ascension: 0,
        endless: false,
        nodeKind: 'skirmish',
        weaponLevels: {},
        parries: 1,
        perfectParries: 0,
      },
    });
    expect(commitSpireFight('app_backgrounded')).toBe(true);
    await flush();
    const lateSpire = rateFight(
      spireFightId,
      { funRating: 'up', funTags: ['close_call'] },
      { source: 'spire' }
    );
    expect(lateSpire.updatedStaged).toBe(false);
    await flush();
    const allEvents = sentBatches();
    expect(allEvents[allEvents.length - 1].event).toBe(FIGHT_RATED_EVENT);
    expect(allEvents[allEvents.length - 1].properties.fight_id).toBe(spireFightId);
    expect(allEvents[allEvents.length - 1].properties.source).toBe('spire');
  });

  it('emits parries & perfect_parries for Adventure fights and gates equipped_evolutions on evolutions feature', () => {
    const level = getLevel('2-8');
    const tape = makeTape();
    const baseRun = withWeapons(
      startFight({ level, features: ['hearts', 'gear'] }),
      getArmoryWeapon('blast-powder')!
    );
    const adventureRunWithParries = {
      ...baseRun,
      parriesLanded: 3,
      perfectParriesLanded: 1,
      equippedEvolutions: { 'blast-powder': 'blast-powder:cluster-charge' },
      unlockedWeaponEvolutions: ['blast-powder:cluster-charge'],
      weaponEvolutions: [],
    };
    const recNoEvo = battleRecord(level, adventureRunWithParries, { at: 1_700_000_260_000 });
    const propsNoEvo = fightEventProps(level, adventureRunWithParries, recNoEvo, tape);
    expect(propsNoEvo.mode).toBe('adventure');
    expect(propsNoEvo.parries).toBe(3);
    expect(propsNoEvo.perfect_parries).toBe(1);
    // Evolutions feature disabled -> equipped_evolutions must stay empty
    expect(propsNoEvo.equipped_evolutions).toEqual({});

    // Evolutions feature enabled with unlocked evo (no explicit equippedEvolutions entry) -> resolves via fallback
    const runWithEvoFeature = {
      ...withWeapons(
        startFight({
          level,
          features: ['hearts', 'gear', 'evolutions'],
          save: {
            equippedEvolutions: {},
            unlockedWeaponEvolutions: ['blast-powder:cluster-charge'],
          },
        }),
        getArmoryWeapon('blast-powder')!
      ),
      parriesLanded: 0,
      perfectParriesLanded: 0,
    };
    const recWithEvo = battleRecord(level, runWithEvoFeature, { at: 1_700_000_270_000 });
    const propsWithEvo = fightEventProps(level, runWithEvoFeature, recWithEvo, tape);
    expect(propsWithEvo.parries).toBe(0);
    expect(propsWithEvo.perfect_parries).toBe(0);
    expect(propsWithEvo.equipped_evolutions).toEqual({
      'blast-powder': 'blast-powder:cluster-charge',
    });
  });

  it('links anonymous installId to an external userId via $identify without duplicating future events', async () => {
    const anon = installId();
    identifyPlayer('account-42', { supporter: true });
    capture('app_opened', { source: 'test' });
    await flush();

    expect(distinctId()).toBe('account-42');
    const batches = sentBatches();
    const idEvent = batches.find(e => e.event === '$identify');
    expect(idEvent).toBeDefined();
    expect(idEvent?.distinct_id).toBe('account-42');
    expect(idEvent?.properties.$anon_distinct_id).toBe(anon);
  });

  it('returns empty choice lists in FightRecorder.choicesJSON() when no mid-fight offers occur', () => {
    const recorder = new FightRecorder(777);
    recorder.record({ type: 'USE_HINT' }, { elapsedMs: 1000, board: [], deck: [] });

    expect(recorder.choicesJSON()).toEqual({
      offered: [],
      picked: [],
      bought: [],
      rerolls: 0,
    });
  });

  it('stages a single wide Starfall Spire fight_ended event, merges thumbs up/down + replay in place, and parses cleanly in dashboardEngine', async () => {
    const { level, run } = makeWonRun();
    const spireLevel = { ...level, id: 'spire-1-3-enc-a1-r2-c0', name: 'Lazy Sloth', isElite: true };
    const record = battleRecord(spireLevel, run, { at: 1_700_000_300_000 });
    const fightId = stageSpireFight(spireLevel, run, record, makeTape(), {
      spire: {
        runId: 'spire-4242-0',
        act: 1,
        floor: 3,
        ascension: 2,
        endless: false,
        nodeKind: 'elite',
        weaponLevels: { 'growth-seed': 2, 'chaos-shard': 3 },
        parries: 2,
        perfectParries: 1,
      },
    });

    // Rating and opening replay merge in place without emitting extra PostHog events
    expect(sentBatches()).toHaveLength(0);
    const rated = rateFight(fightId, { funRating: 'up', funTags: ['great_build', 'satisfying_combos'] }, { source: 'spire' });
    expect(rated.updatedStaged).toBe(true);
    expect(markReplayOpened(fightId)).toBe(true);
    expect(sentBatches()).toHaveLength(0);

    expect(commitSpireFight('spire_reward_continue')).toBe(true);
    await flush();

    const events = sentBatches();
    expect(events).toHaveLength(1);
    const ev = events[0];
    expect(ev.event).toBe(FIGHT_EVENT);
    expect(ev.properties.mode).toBe('spire');
    expect(ev.properties.spire_run_id).toBe('spire-4242-0');
    expect(ev.properties.spire_act).toBe(1);
    expect(ev.properties.spire_floor).toBe(3);
    expect(ev.properties.spire_ascension).toBe(2);
    expect(ev.properties.spire_node_kind).toBe('elite');
    expect(ev.properties.spire_weapon_levels).toEqual({ 'growth-seed': 2, 'chaos-shard': 3 });
    expect(ev.properties.parries).toBe(2);
    expect(ev.properties.perfect_parries).toBe(1);
    expect(ev.properties.fun_rating).toBe('up');
    expect(ev.properties.fun_score).toBe(1);
    expect(ev.properties.fun_tags).toEqual(['great_build', 'satisfying_combos']);
    expect(ev.properties.replay_opened).toBe(true);
    expect((ev.properties.$set as Record<string, unknown>).spire_fights).toBe(1);
    expect((ev.properties.$set as Record<string, unknown>).spire_highest_floor).toBe(3);
    expect((ev.properties.$set as Record<string, unknown>).spire_highest_act).toBe(1);
    expect((ev.properties.$set as Record<string, unknown>).adventure_fights).toBe(0);
    expect(ev.properties.journey_stage).toBe('early_adventure');

    // Deep Endless Summit climb graduates straight to veteran (never stuck in onboarding)
    const deepFightId = stageSpireFight(spireLevel, run, record, makeTape(), {
      spire: {
        runId: 'spire-4242-endless',
        act: 5,
        floor: 42,
        ascension: 1,
        endless: true,
        nodeKind: 'boss',
        weaponLevels: { 'growth-seed': 5 },
        parries: 3,
        perfectParries: 2,
      },
    });
    expect(deepFightId).toBeTruthy();
    expect(commitSpireFight('spire_reward_continue')).toBe(true);
    await flush();
    const afterDeep = sentBatches();
    const deepEv = afterDeep[afterDeep.length - 1];
    expect(deepEv.properties.journey_stage).toBe('veteran');
    expect((deepEv.properties.$set as Record<string, unknown>).spire_highest_floor).toBe(42);
    expect((deepEv.properties.$set as Record<string, unknown>).spire_highest_act).toBe(5);

    // Analytics dashboard normalizer & aggregator recognize mode === 'spire'
    const normalized = normalizePostHogLikeEvent(ev as unknown as Record<string, unknown>);
    expect(normalized?.mode).toBe('spire');
    expect(normalized?.funRating).toBe('up');
    const report = analyzeFights(normalized ? [normalized] : []);
    expect(report.spireFights).toBe(1);
    expect(report.enjoyment.modeBreakdown.find(m => m.mode === 'spire')?.fights).toBe(1);
    expect(report.enjoyment.modeBreakdown.find(m => m.mode === 'spire')?.funRate).toBe(1);
  });
});
