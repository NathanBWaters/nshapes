/**
 * Bullet-time must be the same flight, only slower. Two things broke that, and paper shivered back and forth:
 * collisions moved positions a fixed amount per FRAME, and some flight paths braked per FRAME.
 */
import {
fxClock,releaseBulletTime,sampleBulletTimeSlow,setBulletTime,TARANTINO_BULLET_TIME_SLOW,
} from '@/fx/clock';
import { DopamineParticleEngine } from '@/fx/dopamineMax/particleEngine';
import { type SoaParticlePool } from '@/fx/dopamineMax/soaPool';
import type { DopamineBurstPayload } from '@/fx/dopamineMax/types';

const FULL_SPEED_MS = 1000 / 60;
const BULLET_TIME_MS = FULL_SPEED_MS / 10;
const BOARD = { x: 44, y: 210, w: 287, h: 390 };
const FOE = { x: 312, y: 58 };

const launch = (payload: DopamineBurstPayload) => {
  const engine = new DopamineParticleEngine();
  engine.setViewport(375, 667);
  engine.setEdgeBounce(true);
  engine.enqueue(payload);
  engine.step(0);
  return { engine, pool: (engine as unknown as { pool: SoaParticlePool }).pool };
};

describe('bullet-time is the same flight, only slower', () => {
  afterEach(() => { setBulletTime(false); jest.restoreAllMocks(); });

  it('lets time rush back at the end instead of jumping 10x in one frame', () => {
    jest.spyOn(performance, 'now').mockReturnValue(1000);
    releaseBulletTime(240);
    expect(sampleBulletTimeSlow(1100)).toBe(1); // nothing to release at full speed
    setBulletTime(true);
    releaseBulletTime(240);
    expect(fxClock.bulletTime).toBe(TARANTINO_BULLET_TIME_SLOW); // still inside the hold
    const speeds = Array.from({ length: 16 }, (_, f) => 1 / sampleBulletTimeSlow(1000 + f * 16));
    expect(speeds[0]).toBeCloseTo(0.1, 5);
    speeds.slice(1).forEach((v, f) => {
      expect(v).toBeGreaterThan(speeds[f]);
      expect(v - speeds[f]).toBeLessThan(0.15);
    });
    expect(sampleBulletTimeSlow(1240)).toBeCloseTo(1, 5);
  });
});
