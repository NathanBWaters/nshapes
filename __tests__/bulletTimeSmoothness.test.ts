/**
 * Bullet-time must be the same flight, only slower. Two things broke that, and paper shivered back and forth:
 * collisions moved positions a fixed amount per FRAME, and some flight paths braked per FRAME.
 */
import {
  fxClock, releaseBulletTime, sampleBulletTimeSlow, setBulletTime, TARANTINO_BULLET_TIME_SLOW,
} from '@/adventure/fx/clock';
import { DopamineParticleEngine } from '@/adventure/fx/dopamineMax/particleEngine';
import { KIND_CARD_SHARD, KIND_HOMING, KIND_IMPACT, type SoaParticlePool } from '@/adventure/fx/dopamineMax/soaPool';
import type { DopamineBurstPayload } from '@/adventure/fx/dopamineMax/types';
import { resolveWeaponDopamineProfile, WEAPON_DOPAMINE_PROFILES } from '@/adventure/fx/dopamineMax/weaponProfiles';

const FULL_SPEED_MS = 1000 / 60;
const BULLET_TIME_MS = FULL_SPEED_MS / 10;
const BOARD = { x: 44, y: 210, w: 287, h: 390 };
const FOE = { x: 312, y: 58 };

const burst = (weaponId: string, over: Partial<DopamineBurstPayload> = {}): DopamineBurstPayload => {
  const profile = resolveWeaponDopamineProfile(weaponId);
  return {
    id: weaponId, profile, sourcePoint: { x: 110, y: 168 }, targetPoint: FOE, boardRect: BOARD,
    slotRects: [0, 4, 8].map(i => ({ x: BOARD.x + (i % 3) * 97, y: BOARD.y + Math.floor(i / 3) * 98, w: 91, h: 92 })),
    step: 3, bigTier: 3, isLeadSet: true, isRainbow: false, delayMs: 0, explosionDelayMs: 0,
    homingTargetPoint: FOE, homingCount: 8, damage: 1_000_000, isDominantOnSlot: true, cardDestruction: profile.destruction,
    isFoeOrSour: false, isFinishingBlow: true, edgeBounce: true, seed: 4242, ...over,
  };
};

const launch = (payload: DopamineBurstPayload) => {
  const engine = new DopamineParticleEngine();
  engine.setViewport(375, 667);
  engine.setEdgeBounce(true);
  engine.enqueue(payload);
  engine.step(0);
  return { engine, pool: (engine as unknown as { pool: SoaParticlePool }).pool };
};

/** Share (%) of visible moves that point back against the piece's previous move, over `simMs` of flight. */
const backtrackPct = (weaponId: string, dtMs: number, simMs: number): number => {
  const { engine, pool } = launch(burst(weaponId));
  let ids = Array.from({ length: pool.count }, (_, i) => i);
  let nextId = ids.length;
  const swapPop = pool.swapPop.bind(pool);
  pool.swapPop = (i: number) => { ids[i] = ids[pool.count - 1]; swapPop(i); ids.length = pool.count; };
  const last = new Map<number, readonly number[]>();
  let moves = 0;
  let back = 0;
  for (let t = 0; t < simMs; t += dtMs) {
    engine.step(dtMs);
    while (ids.length < pool.count) ids.push(nextId++);
    ids = ids.slice(0, pool.count);
    for (let i = 0; i < pool.count; i++) {
      if (pool.kind[i] === KIND_HOMING || pool.kind[i] === KIND_IMPACT || pool.delayMs[i] > 0) continue;
      const prev = last.get(ids[i]);
      const dx = prev ? pool.x[i] - prev[0] : 0;
      const dy = prev ? pool.y[i] - prev[1] : 0;
      if (prev) {
        moves += 1;
        if (Math.hypot(dx, dy) > 0.12 && Math.hypot(prev[2], prev[3]) > 0.12 && dx * prev[2] + dy * prev[3] < 0) back += 1;
      }
      last.set(ids[i], [pool.x[i], pool.y[i], dx, dy]);
    }
  }
  return (100 * back) / Math.max(1, moves);
};

/** How far the burst has opened up after `simMs`: mean distance of its pieces from their own card. */
const spread = (weaponId: string, dtMs: number, simMs: number): number => {
  const { engine, pool } = launch(burst(weaponId, { damage: 200, isFinishingBlow: false, edgeBounce: false }));
  for (let k = 0; k < Math.round(simMs / dtMs); k++) engine.step(dtMs);
  let sum = 0;
  let n = 0;
  for (let i = 0; i < pool.count; i++) {
    if (pool.kind[i] === KIND_HOMING || pool.kind[i] === KIND_IMPACT || pool.delayMs[i] > 0) continue;
    sum += Math.hypot(pool.x[i] - pool.originX[i], pool.y[i] - pool.originY[i]);
    n += 1;
  }
  return sum / Math.max(1, n);
};

describe('bullet-time is the same flight, only slower', () => {
  afterEach(() => { setBulletTime(false); jest.restoreAllMocks(); });

  it('never shivers: on a 1M finisher, at most 1% of any weapon\'s slow-motion moves go backwards (it was up to 55%)', () => {
    const shivering = Object.keys(WEAPON_DOPAMINE_PROFILES)
      .map(id => [id, Number(backtrackPct(id, BULLET_TIME_MS, 180).toFixed(2))] as const)
      .filter(([, pct]) => pct > 1);
    expect(shivering).toEqual([]);
  });

  it('opens every weapon\'s burst as far at 0.1x as at full speed after the same flight time', () => {
    const off = Object.keys(WEAPON_DOPAMINE_PROFILES)
      .map(id => [id, Number((spread(id, BULLET_TIME_MS, 200) / spread(id, FULL_SPEED_MS, 200)).toFixed(2))] as const)
      .filter(([, ratio]) => ratio < 0.85 || ratio > 1.15);
    expect(off).toEqual([]);
  });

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

  it('sends a few torn pieces of a finishing blow at the lens, and none on an ordinary hit', () => {
    const looming = (finisher: boolean) => {
      const { pool } = launch(burst('glass-sword', { isFinishingBlow: finisher }));
      return Array.from({ length: pool.count }, (_, i) => i).filter(i => pool.loom[i] > 0).map(i => pool.kind[i]);
    };
    expect(looming(false)).toEqual([]);
    expect(looming(true).length).toBeGreaterThan(2);
    expect(looming(true).length).toBeLessThanOrEqual(7);
    expect(new Set(looming(true))).toEqual(new Set([KIND_CARD_SHARD]));
  });
});
