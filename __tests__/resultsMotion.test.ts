import { SCALE } from '@/utils/motion';

describe('results payout timeline', () => {

  it('a slammed star starts big but not so big it reads as broken', () => {
    expect(SCALE.slam).toBeGreaterThan(1.2);
    expect(SCALE.slam).toBeLessThanOrEqual(1.6);
  });
});
