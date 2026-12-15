import { getArmoryWeapon } from '@/adventure/data/armory';
import { getLevel } from '@/adventure/data/levels';
import { FightRecorder, type FightTape } from '@/adventure/engine/replay';
import { battleRecord } from '@/adventure/history';
import { applyLevelResult, createNewSave } from '@/adventure/progress';
import { FIGHT_EVENT, FIGHT_RATED_EVENT, commitAdventureFight, commitSpireFight, fightEventProps, markReplayOpened, rateFight, stageAdventureFight, stageSpireFight } from '@/analytics/fightEvent';
import { analyzeFights, normalizePostHogLikeEvent } from '@/analytics/dashboardEngine';
import { SESSION_TIMEOUT_MS, __enableAnalyticsForTests, __resetAnalyticsForTests, capture, computeJourneyStage, distinctId, flush, getAnalyticsInspectorState, identifyPlayer, installId, playerCode, readPlayerProfile, resetPlayerIdentity, touchSession } from '@/analytics/posthog';
import { playSet, startFight, tick, withWeapons } from './testUtils/adventureFight';

const mockMap = new Map<string, string>();
jest.mock('@/utils/storage', () => ({ storage: { getString: (k: string) => mockMap.get(k), set: (k: string, v: string) => mockMap.set(k, v), remove: (k: string) => mockMap.delete(k) } }));
const fetchMock = jest.fn(async () => ({ ok: true, status: 200 }));
(global as { fetch?: unknown }).fetch = fetchMock;

const makeWonRun = () => {
  const level = getLevel('1-1');
  let run = tick(withWeapons(startFight({ level, features: ['hearts'] }), getArmoryWeapon('clarity-lens')!), 10_000, 1000);
  while (run.status === 'playing') run = playSet(run);
  return { level, run };
};
const makeTape = (choices = { offered: ['clarity-lens', 'war-drum'], picked: ['clarity-lens'], bought: [], rerolls: 0 }): FightTape =>
  ({ recording: new FightRecorder(4242).toJSON(), choices, save: createNewSave() });

const sentBatches = (): { event: string; distinct_id: string; properties: Record<string, unknown> }[] => {
  const out: { event: string; distinct_id: string; properties: Record<string, unknown> }[] = [];
  for (const call of fetchMock.mock.calls as unknown[][]) {
    const body = (call[1] as { body?: string } | undefined)?.body;
    if (!body) continue;
    const parsed = JSON.parse(body) as { batch?: typeof out };
    if (Array.isArray(parsed.batch)) out.push(...parsed.batch);
  }
  return out;
};

describe('analytics user journey, sessions & 1-event-per-game staging', () => {
  beforeEach(() => { mockMap.clear(); fetchMock.mockClear(); __resetAnalyticsForTests(); __enableAnalyticsForTests(); });

  it('derives deterministic support playerCode and resets profile cleanly on identity reset', () => {
    const id1 = installId(), code1 = playerCode();
    expect(distinctId()).toBe(id1);
    expect(code1).toMatch(/^TRIO-[A-Z0-9]{8}$/);
    expect(playerCode()).toBe(code1);
    mockMap.set('analytics_distinct_id', 'linked-user-1');
    expect(distinctId()).toBe('linked-user-1');
    resetPlayerIdentity();
    expect([distinctId(), readPlayerProfile().totalFights]).toEqual([installId(), 0]);
  });

  it('tracks rolling 30-min sessions, fight index increments, and inactivity rollovers', () => {
    const t0 = 1_700_000_000_000;
    const s1 = touchSession(t0);
    const s1f1 = touchSession(t0 + 60_000, { incrementFight: true });
    const s1f2 = touchSession(t0 + 25 * 60_000, { incrementFight: true });
    const s2 = touchSession(t0 + 25 * 60_000 + SESSION_TIMEOUT_MS + 1000, { incrementFight: true });
    expect([[s1.sessionNumber, s1.fightIndex], [s1f1.sessionNumber, s1f1.fightIndex], [s1f2.sessionNumber, s1f2.fightIndex], [s2.sessionNumber, s2.fightIndex]]).toEqual([[1, 0], [1, 1], [1, 2], [2, 1]]);
  });

  it('computes player journey_stage accurately across progression milestones', () => {
    const base = readPlayerProfile();
    const cases: [Partial<typeof base>, string][] = [
      [{ totalFights: 0, highestLevelOrder: 0 }, 'new_player'],
      [{ totalFights: 2, adventureFights: 1, levelsClearedCount: 0 }, 'onboarding'],
      [{ totalFights: 2, adventureFights: 2, levelsClearedCount: 1 }, 'early_adventure'],
      [{ adventureFights: 5, levelsClearedCount: 4, highestLevelOrder: 8 }, 'mid_adventure'],
      [{ adventureFights: 10, levelsClearedCount: 8, highestLevelOrder: 16 }, 'late_adventure'],
      [{ adventureFights: 20, levelsClearedCount: 12, highestWorldUnlocked: 4 }, 'veteran'],
      [{ freePlayFights: 2, adventureFights: 0 }, 'free_play_explorer'],
      [{ totalFights: 1, spireFights: 1, totalWins: 0, spireHighestFloor: 1, spireHighestAct: 1 }, 'onboarding'],
      [{ totalFights: 1, spireFights: 1, totalWins: 1, spireHighestFloor: 1, spireHighestAct: 1 }, 'early_adventure'],
      [{ totalFights: 2, spireFights: 2, adventureFights: 0 }, 'early_adventure'],
      [{ totalFights: 5, spireFights: 5, adventureFights: 0 }, 'mid_adventure'],
      [{ totalFights: 8, spireFights: 8, adventureFights: 0 }, 'late_adventure'],
      [{ totalFights: 15, spireFights: 15, adventureFights: 0 }, 'veteran'],
      [{ totalFights: 55, spireFights: 55, adventureFights: 0, spireHighestFloor: 99, spireHighestAct: 11 }, 'veteran'],
      [{ totalFights: 3, freePlayFights: 2, adventureFights: 1, levelsClearedCount: 0 }, 'free_play_explorer'],
    ];
    for (const [patch, expected] of cases) expect(computeJourneyStage({ ...base, ...patch })).toBe(expected);
  });

  it('merges rating, feedback tags, and replay inspection into ONE wide fight_ended event', async () => {
    const { level, run } = makeWonRun();
    const afterSave = applyLevelResult(createNewSave(), level, 3, 10, run).save;
    const fightId = stageAdventureFight(level, run, battleRecord(level, run, { at: 1_700_000_100_000 }), makeTape(), { afterSave });
    expect([getAnalyticsInspectorState().stagedFightId, sentBatches().length]).toEqual([fightId, 0]);
    expect(rateFight(fightId, { funRating: 'up', funTags: ['close_call', 'great_build'] }, { source: 'results' }).updatedStaged).toBe(true);
    expect(markReplayOpened(fightId)).toBe(true);
    expect(rateFight(fightId, { funRating: 'down', funTags: ['unfair_rng', 'too_easy', 'bug_in_game'] }, { source: 'results' }).updatedStaged).toBe(true);
    expect(sentBatches()).toHaveLength(0);
    expect(commitAdventureFight('next_level')).toBe(true);
    await flush();

    const events = sentBatches();
    expect(events).toHaveLength(1);
    const ev = events[0];
    expect(ev.event).toBe(FIGHT_EVENT);
    expect(ev.properties).toMatchObject({
      fight_id: fightId, fun_rating: 'down', fun_score: 0, fun_tags: ['unfair_rng', 'too_easy', 'bug_in_game'],
      replay_opened: true, commit_reason: 'next_level', weapons_offered: ['clarity-lens', 'war-drum'], weapons_picked: ['clarity-lens'],
      shop_rerolls: 0, session_fight_index: 1, journey_stage: 'early_adventure',
    });
    const normalized = normalizePostHogLikeEvent(ev as unknown as Record<string, unknown>);
    expect(normalized?.funTags).toEqual(['unfair_rng', 'too_easy', 'bug_in_game']);
    const report = analyzeFights(normalized ? [normalized] : []);
    expect(report.enjoyment.tags.find(t => t.tag === 'too_easy')).toMatchObject({ label: 'Too easy', polarity: 'down', count: 1 });
    expect(report.enjoyment.tags.find(t => t.tag === 'bug_in_game')).toMatchObject({ label: 'Bug in game', polarity: 'down', count: 1 });
    expect(ev.properties.$set_once).toBeDefined();
    expect(ev.properties.$set).toMatchObject({ total_fights: 1, fun_rate: 0, fun_ratings_count: 1 });
  });

  it('falls back to fight_rated when editing an already-committed fight from Camp History', async () => {
    const { level, run } = makeWonRun();
    const fightId = stageAdventureFight(level, run, battleRecord(level, run, { at: 1_700_000_200_000 }), makeTape());
    commitAdventureFight('map');
    await flush();
    expect(sentBatches()).toHaveLength(1);
    expect(rateFight(fightId, { funRating: 'up', funTags: ['fair_challenge'] }, { source: 'history' }).updatedStaged).toBe(false);
    await flush();
    const events = sentBatches();
    expect(events).toHaveLength(2);
    expect(events[1].event).toBe(FIGHT_RATED_EVENT);
    expect(events[1].properties).toMatchObject({ fight_id: fightId, fun_rating: 'up', source: 'history' });
  });

  it('emits retrospective fight_rated from results and spire when staged fight_ended was already committed on app_backgrounded', async () => {
    const { level, run } = makeWonRun();
    const record = battleRecord(level, run, { at: 1_700_000_250_000 });
    const fightId = stageAdventureFight(level, run, record, makeTape());
    expect(commitAdventureFight('app_backgrounded')).toBe(true);
    await flush();
    expect(sentBatches()).toHaveLength(1);
    expect(sentBatches()[0].properties.commit_reason).toBe('app_backgrounded');

    expect(rateFight(fightId, { funRating: 'down', funTags: ['too_easy'] }, { source: 'results' }).updatedStaged).toBe(false);
    await flush();
    const events = sentBatches();
    expect(events).toHaveLength(2);
    expect(events[1].event).toBe(FIGHT_RATED_EVENT);
    expect(events[1].properties).toMatchObject({ fight_id: fightId, fun_rating: 'down', fun_score: 0, fun_tags: ['too_easy'], source: 'results' });

    const spireFightId = stageSpireFight(level, run, record, makeTape(), { spire: { runId: 'spire-bg-1', act: 1, floor: 2, ascension: 0, endless: false, nodeKind: 'skirmish', weaponLevels: {}, parries: 1, perfectParries: 0 } });
    expect(commitSpireFight('app_backgrounded')).toBe(true);
    await flush();
    expect(rateFight(spireFightId, { funRating: 'up', funTags: ['close_call'] }, { source: 'spire' }).updatedStaged).toBe(false);
    await flush();
    const last = sentBatches().slice(-1)[0];
    expect(last.event).toBe(FIGHT_RATED_EVENT);
    expect(last.properties).toMatchObject({ fight_id: spireFightId, source: 'spire' });
  });

  it('emits parries & perfect_parries for Adventure fights and gates equipped_evolutions on evolutions feature', () => {
    const level = getLevel('2-8'), tape = makeTape();
    const advRun = {
      ...withWeapons(startFight({ level, features: ['hearts', 'gear'] }), getArmoryWeapon('blast-powder')!),
      parriesLanded: 3, perfectParriesLanded: 1, equippedEvolutions: { 'blast-powder': 'blast-powder:cluster-charge' },
      unlockedWeaponEvolutions: ['blast-powder:cluster-charge'], weaponEvolutions: [],
    };
    const propsNoEvo = fightEventProps(level, advRun, battleRecord(level, advRun, { at: 1_700_000_260_000 }), tape);
    expect([propsNoEvo.mode, propsNoEvo.parries, propsNoEvo.perfect_parries, propsNoEvo.equipped_evolutions]).toEqual(['adventure', 3, 1, {}]);

    const evoRun = {
      ...withWeapons(startFight({ level, features: ['hearts', 'gear', 'evolutions'], save: { equippedEvolutions: {}, unlockedWeaponEvolutions: ['blast-powder:cluster-charge'] } }), getArmoryWeapon('blast-powder')!),
      parriesLanded: 0, perfectParriesLanded: 0,
    };
    const propsWithEvo = fightEventProps(level, evoRun, battleRecord(level, evoRun, { at: 1_700_000_270_000 }), tape);
    expect([propsWithEvo.parries, propsWithEvo.perfect_parries, propsWithEvo.equipped_evolutions]).toEqual([0, 0, { 'blast-powder': 'blast-powder:cluster-charge' }]);
  });

  it('links anonymous installId to an external userId via $identify without duplicating future events', async () => {
    const anon = installId();
    identifyPlayer('account-42', { supporter: true });
    capture('app_opened', { source: 'test' });
    await flush();
    expect(distinctId()).toBe('account-42');
    const idEvent = sentBatches().find(e => e.event === '$identify');
    expect(idEvent).toBeDefined();
    expect([idEvent?.distinct_id, idEvent?.properties.$anon_distinct_id]).toEqual(['account-42', anon]);
  });

  it('returns empty choice lists in FightRecorder.choicesJSON() when no mid-fight offers occur', () => {
    const recorder = new FightRecorder(777);
    recorder.record({ type: 'USE_HINT' }, { elapsedMs: 1000, board: [], deck: [] });
    expect(recorder.choicesJSON()).toEqual({ offered: [], picked: [], bought: [], rerolls: 0 });
  });

  it('stages a single wide Starfall Spire fight_ended event, merges thumbs up/down + replay in place, and parses cleanly in dashboardEngine', async () => {
    const { level, run } = makeWonRun();
    const spireLevel = { ...level, id: 'spire-1-3-enc-a1-r2-c0', name: 'Lazy Sloth', isElite: true };
    const record = battleRecord(spireLevel, run, { at: 1_700_000_300_000 });
    const fightId = stageSpireFight(spireLevel, run, record, makeTape(), {
      spire: { runId: 'spire-4242-0', act: 1, floor: 3, ascension: 2, endless: false, nodeKind: 'elite', weaponLevels: { 'growth-seed': 2, 'chaos-shard': 3 }, parries: 2, perfectParries: 1 },
    });
    expect(sentBatches()).toHaveLength(0);
    expect(rateFight(fightId, { funRating: 'up', funTags: ['great_build', 'satisfying_combos'] }, { source: 'spire' }).updatedStaged).toBe(true);
    expect(markReplayOpened(fightId)).toBe(true);
    expect(sentBatches()).toHaveLength(0);
    expect(commitSpireFight('spire_reward_continue')).toBe(true);
    await flush();

    const events = sentBatches();
    expect(events).toHaveLength(1);
    const ev = events[0];
    expect(ev.event).toBe(FIGHT_EVENT);
    expect(ev.properties).toMatchObject({
      mode: 'spire', spire_run_id: 'spire-4242-0', spire_act: 1, spire_floor: 3, spire_ascension: 2, spire_node_kind: 'elite',
      spire_weapon_levels: { 'growth-seed': 2, 'chaos-shard': 3 }, parries: 2, perfect_parries: 1, fun_rating: 'up', fun_score: 1,
      fun_tags: ['great_build', 'satisfying_combos'], replay_opened: true, journey_stage: 'early_adventure',
    });
    expect(ev.properties.$set).toMatchObject({ spire_fights: 1, spire_highest_floor: 3, spire_highest_act: 1, adventure_fights: 0 });

    const deepFightId = stageSpireFight(spireLevel, run, record, makeTape(), {
      spire: { runId: 'spire-4242-endless', act: 5, floor: 42, ascension: 1, endless: true, nodeKind: 'boss', weaponLevels: { 'growth-seed': 5 }, parries: 3, perfectParries: 2 },
    });
    expect(deepFightId).toBeTruthy();
    expect(commitSpireFight('spire_reward_continue')).toBe(true);
    await flush();
    const deepEv = sentBatches().slice(-1)[0];
    expect(deepEv.properties.journey_stage).toBe('veteran');
    expect(deepEv.properties.$set).toMatchObject({ spire_highest_floor: 42, spire_highest_act: 5 });

    const normalized = normalizePostHogLikeEvent(ev as unknown as Record<string, unknown>);
    expect([normalized?.mode, normalized?.funRating]).toEqual(['spire', 'up']);
    const report = analyzeFights(normalized ? [normalized] : []);
    expect(report.spireFights).toBe(1);
    expect(report.enjoyment.modeBreakdown.find(m => m.mode === 'spire')).toMatchObject({ fights: 1, funRate: 1 });
  });
});
