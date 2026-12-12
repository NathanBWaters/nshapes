import { LEVELS, MAIN_LEVELS } from '@/adventure/data/levels';
import { TOGGLE_CHALLENGES_DEBUT_LEVEL, levelChallengesOf } from '@/adventure/data/levelChallenges';
import { MECHANICS } from '@/adventure/data/mechanics';
import type { MechanicDef } from '@/adventure/types';

const textOf = (m: MechanicDef): string[] => [
  ...m.body,
  ...(m.fightTips ?? []).map(t => t.text),
  ...(m.lessons ?? []).flatMap(l => l.body),
];

describe('tutorial text and Optional Challenges stay aligned with the campaign', () => {
  it('contains zero stale 1/2/3-star wording in mechanic lessons and fight tips', () => {
    for (const [id, m] of Object.entries(MECHANICS)) {
      for (const line of textOf(m)) {
        expect({ id, line }).not.toEqual(
          expect.objectContaining({ line: expect.stringMatching(/third star|second star|survive for ★/i) })
        );
      }
    }
  });

  it('gives every campaign level a Main Objective and 1–5★ Optional Challenges, with toggles debuting at 1-8', () => {
    const earlyIds = new Set(['1-1', '1-2', '1-3', '1-4', '1-5', '1-6', '1-7']);
    for (const level of LEVELS) {
      expect(level.mainObjective).toBeTruthy();
      const chs = levelChallengesOf(level);
      expect(chs.length).toBeGreaterThanOrEqual(1);
      for (const ch of chs) {
        expect(ch.stars).toBeGreaterThanOrEqual(1);
        expect(ch.stars).toBeLessThanOrEqual(5);
        if (earlyIds.has(level.id)) {
          expect(ch.mode).toBe('always_on');
          expect(ch.stars).toBe(1);
        }
      }
    }
    const debutLevel = MAIN_LEVELS.find(l => l.id === TOGGLE_CHALLENGES_DEBUT_LEVEL)!;
    expect(levelChallengesOf(debutLevel).some(c => c.mode === 'toggle')).toBe(true);
  });
});
