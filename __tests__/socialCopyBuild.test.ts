import {
samplePaceHpPct,
sanitizePaceTrace
} from '@/social/protocol';

describe('Social protocol & Copy Build engine', () => {

  it('samples pace traces smoothly at arbitrary fight timestamps', () => {
    const trace = sanitizePaceTrace([
      { tMs: 0, foeHpPct: 1, dmg: 0 },
      { tMs: 10000, foeHpPct: 0.5, dmg: 100 },
      { tMs: 20000, foeHpPct: 0, dmg: 200 },
    ]);
    expect(samplePaceHpPct(trace, 0)).toBeCloseTo(1);
    expect(samplePaceHpPct(trace, 5000)).toBeCloseTo(0.75);
    expect(samplePaceHpPct(trace, 15000)).toBeCloseTo(0.25);
    expect(samplePaceHpPct(trace, 25000)).toBeCloseTo(0);
  });
});
