import { SESSION_TIMEOUT_MS,__enableAnalyticsForTests,__resetAnalyticsForTests,computeJourneyStage,readPlayerProfile,touchSession } from '@/analytics/posthog';

const mockMap = new Map<string, string>();
jest.mock('@/utils/storage', () => ({ storage: { getString: (k: string) => mockMap.get(k), set: (k: string, v: string) => mockMap.set(k, v), remove: (k: string) => mockMap.delete(k) } }));
const fetchMock = jest.fn(async () => ({ ok: true, status: 200 }));
(global as { fetch?: unknown }).fetch = fetchMock;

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
});
