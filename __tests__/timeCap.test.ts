/**
 * Tests for round requirement and max round time helpers (`src/game/rounds.ts`).
 */
import { getMaxRoundTime, getRunRoundRequirement } from '@/game/rounds';
import { DEFAULT_PLAYER_STATS } from '@/utils/gameDefinitions';

describe('rounds', () => {
  it('returns configured requirements for standard and endless rounds', () => {
    const round1 = getRunRoundRequirement(1);
    const round12 = getRunRoundRequirement(12);

    expect(round1.time).toBeGreaterThan(0);
    expect(round1.targetScore).toBeGreaterThan(0);
    expect(round12.time).toBeGreaterThan(0);
    expect(round12.targetScore).toBeGreaterThan(round1.targetScore);
  });

  it('adds player startingTime bonus on top of the round base time', () => {
    const base = getRunRoundRequirement(5).time;
    expect(getMaxRoundTime(5, { ...DEFAULT_PLAYER_STATS, startingTime: 0 })).toBe(base);
    expect(getMaxRoundTime(5, { ...DEFAULT_PLAYER_STATS, startingTime: 15 })).toBe(base + 15);
    expect(getMaxRoundTime(5, { ...DEFAULT_PLAYER_STATS, startingTime: 30 })).toBe(base + 30);
  });
});
