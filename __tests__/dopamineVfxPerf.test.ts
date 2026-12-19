import { ALL_ARMORY_WEAPON_IDS } from '@/adventure/data/armory';
import {
  DopamineParticleEngine,
  MAX_HIGH_DAMAGE_TTL_MS,
} from '@/adventure/fx/dopamineMax/particleEngine';
import { resolveWeaponDopamineProfile } from '@/adventure/fx/dopamineMax/weaponProfiles';
import type { DopamineBurstPayload, Rect } from '@/adventure/fx/dopamineMax/types';
import { createMockCanvasContext } from './testUtils/mockPresets';

const VIEWPORT_W = 375;
const VIEWPORT_H = 667;
const BOARD_RECT: Rect = { x: 44, y: 210, w: 287, h: 390 };
const FOE_CONTACT = { x: 312, y: 58 };
const SLOTS: readonly Rect[] = Array.from({ length: 12 }, (_, i) => ({
  x: BOARD_RECT.x + (i % 3) * 97,
  y: BOARD_RECT.y + Math.floor(i / 3) * 98,
  w: 91,
  h: 92,
}));

const makeStressBurst = (
  weaponId: string,
  opts: Partial<DopamineBurstPayload> & { slotIndices?: number[] } = {},
): DopamineBurstPayload => {
  const profile = resolveWeaponDopamineProfile(weaponId);
  const slotRects = (opts.slotIndices ?? [0, 4, 8]).map(i => SLOTS[i % SLOTS.length]);
  return {
    id: opts.id ?? `stress-${weaponId}-${opts.seed ?? 1}`,
    profile,
    sourcePoint: opts.sourcePoint === undefined ? { x: 110, y: 168 } : opts.sourcePoint,
    slotRects,
    targetPoint: FOE_CONTACT,
    boardRect: BOARD_RECT,
    step: opts.step ?? 3,
    bigTier: opts.bigTier ?? 4,
    isLeadSet: Boolean(opts.isLeadSet),
    isRainbow: Boolean(opts.isRainbow),
    delayMs: opts.delayMs ?? 0,
    explosionDelayMs: opts.explosionDelayMs ?? 0,
    homingTargetPoint: opts.homingTargetPoint === undefined ? FOE_CONTACT : opts.homingTargetPoint,
    homingCount: opts.homingCount ?? 8,
    damage: opts.damage ?? 1_000_000,
    isDominantOnSlot: opts.isDominantOnSlot ?? true,
    cardDestruction: profile.destruction,
    isFoeOrSour: false,
    isFinishingBlow: Boolean(opts.isFinishingBlow),
    edgeBounce: opts.edgeBounce ?? true,
    seed: opts.seed ?? 1000001,
  };
};

const HYPER_WEAPONS: readonly [string, number[]][] = [
  ['blast-powder', [1, 3, 7]],
  ['prismatic-ray', [3, 4, 5]],
  ['chaos-shard', [2, 6, 11]],
  ['flint-spark', [5, 9]],
  ['pinata', [10, 4]],
  ['glass-sword', [0, 4, 8]],
  ['ice-block', [2, 5, 8]],
  ['fortunes-favor', [0, 3, 6]],
];

describe('Dopamine Max 1,000,000-Damage VFX Stress & Performance Guardrails', () => {
  it('simulates a 1,000,000-damage 8-weapon hyper-cascade with edge bounce, finite physics, and clean calm-at-rest return', () => {
    const engine = new DopamineParticleEngine();
    engine.setViewport(VIEWPORT_W, VIEWPORT_H);
    engine.setEdgeBounce(true);

    HYPER_WEAPONS.forEach(([weaponId, slotIndices], idx) => {
      engine.enqueue(
        makeStressBurst(weaponId, {
          id: `1m-hyper-${idx}`,
          slotIndices,
          damage: 1_000_000,
          step: idx + 1,
          bigTier: 4,
          isLeadSet: idx === 0,
          isRainbow: idx === 0 || idx === 4,
          isFinishingBlow: idx === 0,
          edgeBounce: true,
          seed: 900_000 + idx * 97,
        }),
      );
    });

    const mock = createMockCanvasContext();
    let peakParticles = 0;
    let nonFiniteCount = 0;

    // Step 150 frames (~2.5s @ 60Hz) and verify finite coordinates + viewport reflections + collisions.
    // Measure actual process CPU time (not wall-clock time) across physics stepping so OS scheduling
    // preemption from parallel Jest workers on busy 2-vCPU CI runners never causes false failures
    // while still catching any O(N^2) step regression immediately.
    const useCpuTime = typeof process !== 'undefined' && typeof process.cpuUsage === 'function';
    let stepElapsedMs = 0;
    for (let f = 0; f < 150; f++) {
      if (useCpuTime) {
        const cpuStart = process.cpuUsage();
        engine.step(16.6667);
        const cpuDelta = process.cpuUsage(cpuStart);
        stepElapsedMs += (cpuDelta.user + cpuDelta.system) / 1000;
      } else {
        const stepStart = performance.now();
        engine.step(16.6667);
        stepElapsedMs += performance.now() - stepStart;
      }
      const stats = engine.getStats();
      if (stats.particles > peakParticles) peakParticles = stats.particles;
      if (f % 10 === 0) {
        const live = engine.getParticles();
        for (let i = 0; i < live.length; i++) {
          const p = live[i];
          if (!Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.vx) || !Number.isFinite(p.vy)) {
            nonFiniteCount += 1;
          }
        }
      }
      if (f % 15 === 0) {
        engine.render(mock.ctx, VIEWPORT_W, VIEWPORT_H);
      }
    }
    const metrics = engine.getPerfMetrics();

    expect(nonFiniteCount).toBe(0);
    expect(peakParticles).toBeGreaterThanOrEqual(500);
    expect(metrics.bounces).toBeGreaterThan(0);
    expect(metrics.collisions).toBeGreaterThan(0);
    expect(mock.calls.save).toBe(mock.calls.restore);
    // 150 frames of 1M-damage physics + spatial-hash collision + 4-wall bounce must stay fast even on slow CI CPUs
    expect(stepElapsedMs).toBeLessThan(2000);

    // Finish draining to guaranteed calm-at-rest
    for (let elapsed = 0; elapsed <= MAX_HIGH_DAMAGE_TTL_MS + 400; elapsed += 25) {
      engine.step(25);
    }
    expect(engine.isIdle()).toBe(true);
    expect(engine.getStats().particles).toBe(0);
  });

  it('produces identical deterministic 1,000,000-damage bounce snapshots across two independent engine runs', () => {
    const runOnce = () => {
      const eng = new DopamineParticleEngine();
      eng.setViewport(VIEWPORT_W, VIEWPORT_H);
      eng.setEdgeBounce(true);
      eng.enqueue(
        makeStressBurst('blast-powder', {
          id: 'det-1m',
          slotIndices: [0, 4, 8],
          damage: 1_000_000,
          isFinishingBlow: true,
          edgeBounce: true,
          seed: 13371337,
        }),
      );
      for (let f = 0; f < 30; f++) eng.step(16.6667);
      return {
        stats: eng.getStats(),
        sample: eng.getParticles().slice(0, 16).map(p => ({
          x: Math.round(p.x * 100),
          y: Math.round(p.y * 100),
          vx: Math.round(p.vx * 100),
          vy: Math.round(p.vy * 100),
          shape: p.shape,
        })),
      };
    };

    expect(runOnce()).toEqual(runOnce());
  });

  it('runs every single Armory weapon at 1,000,000 damage with edge bounce without NaNs, throws, or unbalanced save/restore', () => {
    const mock = createMockCanvasContext();
    ALL_ARMORY_WEAPON_IDS.forEach((weaponId, idx) => {
      const engine = new DopamineParticleEngine();
      engine.setViewport(VIEWPORT_W, VIEWPORT_H);
      engine.setEdgeBounce(true);
      engine.enqueue(
        makeStressBurst(weaponId, {
          id: `armory-1m-${weaponId}`,
          slotIndices: [idx % 12, (idx + 4) % 12],
          damage: 1_000_000,
          edgeBounce: true,
          seed: 55_000 + idx * 31,
        }),
      );
      engine.step(16.6667);
      engine.step(80);
      expect(() => engine.render(mock.ctx, VIEWPORT_W, VIEWPORT_H)).not.toThrow();
      const live = engine.getParticles();
      expect(live.length).toBeGreaterThan(0);
      for (let i = 0; i < live.length; i++) {
        const p = live[i];
        expect(Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.rotation)).toBe(true);
      }
    });
    expect(mock.calls.save).toBe(mock.calls.restore);
  });
});
