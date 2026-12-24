import { ALL_ATLAS_PARTICLE_SHAPES,createSeededRng,damageCountScale,damageDistanceScale,damageTtlScale,DopamineParticleEngine,MAX_EFFECT_TTL_MS,MAX_HIGH_DAMAGE_TTL_MS } from '@/fx/dopamineMax/particleEngine';
import { FLIGHT_PATH_KINDS,PAPER_FLIP_MODES,PARTICLE_BURST_PATTERNS,type ParticleBurstPattern,type WeaponVfxProfile } from '@/fx/dopamineMax/types';
import { createMockCanvasContext } from './testUtils/mockPresets';
import { makeDopamineBurst,makeDopamineProfile,SAMPLE_DOPAMINE_BOARD,SAMPLE_DOPAMINE_SLOTS } from './testUtils/audioFxTestHarness';

const makeParticles = (over: Partial<WeaponVfxProfile['particles']> = {}): WeaponVfxProfile['particles'] => ({
  primary: 'shard', secondary: 'spark', count: 14, pattern: 'radial', speedMin: 140, speedMax: 320,
  gravity: 420, drag: 0.94, sizeMin: 6, sizeMax: 12, ttlMs: 520, ...over,
});

describe('DopamineParticleEngine', () => {

  it('produces deterministic seeded RNG streams and byte-identical simulation snapshots', () => {
    const [rngA, rngB, rngC] = [createSeededRng(987654321), createSeededRng(987654321), createSeededRng(123456789)];
    const [seqA, seqB, seqC] = [rngA, rngB, rngC].map(r => Array.from({ length: 16 }, () => r()));
    expect(seqA).toEqual(seqB);
    expect(seqA).not.toEqual(seqC);
    expect(seqA.every(v => v >= 0 && v < 1)).toBe(true);

    const [engineA, engineB] = [new DopamineParticleEngine(), new DopamineParticleEngine()];
    const burst = makeDopamineBurst({ seed: 20261206, isLeadSet: true, step: 3, bigTier: 2 });
    engineA.enqueue(burst); engineB.enqueue(burst);
    for (let f = 0; f < 10; f++) { engineA.step(16.6667); engineB.step(16.6667); }
    expect(engineA.getParticles().length).toBeGreaterThan(0);
    expect([engineA.getParticles(), engineA.getStats()]).toEqual([engineB.getParticles(), engineB.getStats()]);
  });

  it('supports all 6 particle launch patterns without NaN physics', () => {
    (['radial', 'fountain', 'slash', 'swirl', 'rain', 'ring'] as ParticleBurstPattern[]).forEach((pattern, i) => {
      const engine = new DopamineParticleEngine();
      engine.enqueue(makeDopamineBurst({
        id: `pat-${pattern}`, seed: 31415 + i, slotRects: [SAMPLE_DOPAMINE_SLOTS[1]],
        profile: makeDopamineProfile({ particles: makeParticles({ primary: 'coin', secondary: 'star4', count: 12, pattern, speedMin: 120, speedMax: 280, gravity: pattern === 'fountain' ? 520 : pattern === 'swirl' ? 0 : 240, drag: undefined, sizeMax: 11, ttlMs: 500 }) }),
      }));
      engine.step(100);
      const live = engine.getParticles();
      expect(live.length > 0 && live.every(p => [p.x, p.y, p.vx, p.vy, p.rotation].every(Number.isFinite))).toBe(true);
    });
  });

  it('guarantees Calm-at-Rest: stepping 1200 ms after any burst returns isIdle() === true with 0 live items', () => {
    const engine = new DopamineParticleEngine();
    engine.enqueue(makeDopamineBurst({
      id: 'calm-test', seed: 424242, step: 5, bigTier: 4, isLeadSet: true, isRainbow: true,
      profile: makeDopamineProfile({ signature: 'abyss-vortex', tether: 'lightning', particles: makeParticles({ primary: 'rune', secondary: 'ember', count: 20, pattern: 'swirl', speedMax: 300, gravity: -60, drag: undefined, sizeMin: 7, sizeMax: 14, ttlMs: 2500 }) }),
    }));
    expect(engine.isIdle()).toBe(false);
    for (let elapsed = 0; elapsed < 1200; elapsed += 20) engine.step(20);
    expect(engine.isIdle()).toBe(true);
    expect(engine.getStats()).toEqual({ pendingBursts: 0, particles: 0, signatures: 0, tethers: 0, triads: 0, speedLines: 0, prismPulses: 0 });
    const mock = createMockCanvasContext();
    engine.render(mock.ctx, 420, 740);
    expect([mock.calls.clearRect, mock.calls.stroke ?? 0, mock.calls.fill ?? 0]).toEqual([1, 0, 0]);
  });

  it('holds delayed bursts until delayMs elapses, then spawns and decays cleanly to idle', () => {
    const engine = new DopamineParticleEngine();
    engine.enqueue(makeDopamineBurst({ id: 'delayed', delayMs: 120, seed: 808 }));
    expect([engine.isIdle(), engine.getStats().pendingBursts, engine.getStats().particles]).toEqual([false, 1, 0]);
    engine.step(100);
    expect([engine.getStats().pendingBursts, engine.getStats().particles]).toEqual([1, 0]);
    engine.step(25);
    expect(engine.getStats().pendingBursts).toBe(0);
    expect(engine.getStats().particles).toBeGreaterThan(0);
    for (let i = 0; i < 60; i++) engine.step(20);
    expect(engine.isIdle()).toBe(true);
  });

  it('keeps Chain Fever speed-lines strictly outside the center 75% of boardRect', () => {
    const engine = new DopamineParticleEngine();
    const movePoints: { x: number; y: number }[] = [];
    const mock = createMockCanvasContext();
    (mock.ctx.moveTo as jest.Mock).mockImplementation((x: number, y: number) => { movePoints.push({ x, y }); });
    engine.enqueue(makeDopamineBurst({ id: 'fever-bounds', seed: 999111, slotRects: [SAMPLE_DOPAMINE_SLOTS[0]], sourcePoint: null, targetPoint: null, step: 3, bigTier: 2 }));
    expect(engine.getStats().speedLines).toBe(1);
    engine.step(40);
    engine.render(mock.ctx, 420, 740);
    expect(movePoints.length).toBeGreaterThanOrEqual(32);
    const [cx, cy, rx, ry] = [SAMPLE_DOPAMINE_BOARD.x + SAMPLE_DOPAMINE_BOARD.w * 0.5, SAMPLE_DOPAMINE_BOARD.y + SAMPLE_DOPAMINE_BOARD.h * 0.5, SAMPLE_DOPAMINE_BOARD.w * 0.5, SAMPLE_DOPAMINE_BOARD.h * 0.5];
    for (const pt of movePoints.slice(0, 32)) expect(Math.hypot((pt.x - cx) / rx, (pt.y - cy) / ry)).toBeGreaterThanOrEqual(0.75);
  });

  it('computes exact logarithmic damageTtlScale, damageDistanceScale, and damageCountScale anchors', () => {
    expect([damageTtlScale(undefined), damageTtlScale(0), damageTtlScale(30), damageTtlScale(100), damageTtlScale(100000)]).toEqual([1, 1, 1, 1, 3]);
    expect(damageTtlScale(1000)).toBeCloseTo(2.0, 5);
    expect(damageTtlScale(10000)).toBeCloseTo(3.0, 5);

    const ds = [0, 30, 100, 1000, 10000, 50000].map(damageDistanceScale);
    [0.9, 1.0, 1.41, 2.19, 2.97, 3.2].forEach((exp, i) => expect(ds[i]).toBeCloseTo(exp, i < 2 ? 5 : 2));
    for (let i = 1; i < ds.length; i++) expect(ds[i - 1]).toBeLessThan(ds[i]);

    expect([damageCountScale(0), damageCountScale(30), damageCountScale(100000)]).toEqual([1, 1, 1.95]);
    expect(damageCountScale(100)).toBeCloseTo(1.19, 2);
    expect(damageCountScale(1000)).toBeCloseTo(1.55, 2);
    expect(damageCountScale(10000)).toBeCloseTo(1.91, 2);
  });

  it('scales real particle displacement & on-screen lifetime across 30 -> 100 -> 1,000 -> 10,000 damage and still returns cleanly to idle', () => {
    const slot = SAMPLE_DOPAMINE_SLOTS[1];
    const [originX, originY] = [slot.x + slot.w * 0.5, slot.y + slot.h * 0.5];
    const simulate = (damage: number) => {
      const engine = new DopamineParticleEngine();
      const mock = createMockCanvasContext();
      engine.enqueue(makeDopamineBurst({
        id: `dmg-${damage}`, seed: 77742, slotRects: [slot], sourcePoint: null, targetPoint: null, damage,
        profile: makeDopamineProfile({ particles: makeParticles({ count: 10, speedMin: 160, speedMax: 260, gravity: 160, sizeMax: 11, ttlMs: 600 }) }),
      }));
      let [maxRadialDist, lastAliveMs] = [0, 0];
      const initialStats = engine.getStats();
      for (let elapsed = 20; elapsed <= MAX_HIGH_DAMAGE_TTL_MS + 100; elapsed += 20) {
        engine.step(20);
        const live = engine.getParticles();
        if (live.length > 0) {
          lastAliveMs = elapsed;
          for (const p of live) maxRadialDist = Math.max(maxRadialDist, Math.hypot(p.x - originX, p.y - originY));
        }
        if (elapsed === 120 || elapsed === 400) expect(() => engine.render(mock.ctx, 420, 740)).not.toThrow();
      }
      expect([engine.isIdle(), mock.calls.save === mock.calls.restore]).toEqual([true, true]);
      return { maxRadialDist, lastAliveMs, initialStats };
    };
    const [r30, r100, r1000, r10000] = [30, 100, 1000, 10000].map(simulate);
    expect(r30.maxRadialDist < r100.maxRadialDist && r100.maxRadialDist < r1000.maxRadialDist && r1000.maxRadialDist < r10000.maxRadialDist && r10000.maxRadialDist > r30.maxRadialDist * 3.5).toBe(true);
    expect(r100.lastAliveMs <= MAX_EFFECT_TTL_MS && r1000.lastAliveMs > r100.lastAliveMs * 1.7 && r10000.lastAliveMs > r100.lastAliveMs * 2.5 && r10000.lastAliveMs <= MAX_HIGH_DAMAGE_TTL_MS).toBe(true);
    expect([r30.initialStats.speedLines, r1000.initialStats.speedLines, r10000.initialStats.speedLines, r10000.initialStats.prismPulses]).toEqual([0, 1, 1, 1]);
  });

  it('reflects particles and torn card shards cleanly off all 4 viewport edges when edgeBounce is enabled', () => {
    const [W, H] = [360, 640];
    const mkBounceEngine = (bounce: boolean, count: number, speedMin: number, speedMax: number, ttlMs: number) => {
      const e = new DopamineParticleEngine();
      e.setViewport(W, H);
      e.setEdgeBounce(bounce);
      e.enqueue(makeDopamineBurst({
        id: `bounce-${bounce}`, seed: 777001, slotRects: [{ x: 140, y: 260, w: 80, h: 110 }], sourcePoint: null, damage: 10000, cardDestruction: 'shatter-blast',
        profile: makeDopamineProfile({ particles: makeParticles({ primary: 'spark', secondary: undefined, count, speedMin, speedMax, gravity: 0, drag: undefined, sizeMin: 5, sizeMax: 8, ttlMs }) }),
      }));
      return e;
    };

    const offEngine = mkBounceEngine(false, 24, 420, 520, 560);
    let offEscaped = false;
    for (let f = 0; f < 35; f++) {
      offEngine.step(16.67);
      if (offEngine.getParticles().some(p => p.x < -10 || p.x > W + 10 || p.y < -10 || p.y > H + 10)) offEscaped = true;
    }
    expect(offEscaped).toBe(true);

    const onEngine = mkBounceEngine(true, 28, 500, 620, 600);
    expect(onEngine.getParticles().every(p => (p.bouncesLeft ?? 0) >= 2)).toBe(true);
    const shards = onEngine.getCardShardParticles();
    expect(shards.length >= 2 && shards.every(p => (p.bouncesLeft ?? 0) >= 3)).toBe(true);

    let [hitL, hitR, hitT, hitB, consumed] = [false, false, false, false, false];
    for (let f = 0; f < 60; f++) {
      onEngine.step(16.67);
      for (const p of onEngine.getParticles()) {
        if ((p.bouncesLeft ?? 0) < 2) consumed = true;
        if (p.x <= p.size + 4 && p.vx > 0) hitL = true;
        if (p.x >= W - p.size - 4 && p.vx < 0) hitR = true;
        if (p.y <= p.size + 4 && p.vy > 0) hitT = true;
        if (p.y >= H - p.size - 4 && p.vy < 0) hitB = true;
        if ((p.bouncesLeft ?? 0) > 0) expect(p.x >= 0 && p.x <= W && p.y >= 0 && p.y <= H).toBe(true);
      }
    }
    expect([consumed, hitL, hitR, hitT, hitB]).toEqual([true, true, true, true, true]);
  });

  it('supports all 49 extended paper shapes, 24 launch patterns, 16 flight paths, 6 3D flip modes, waveStaggerMs, and secondaryPop cleanly', () => {
    expect([ALL_ATLAS_PARTICLE_SHAPES.length, PARTICLE_BURST_PATTERNS.length, FLIGHT_PATH_KINDS.length, PAPER_FLIP_MODES.length]).toEqual([49, 24, 16, 6]);

    ALL_ATLAS_PARTICLE_SHAPES.forEach((shape, i) => {
      const engine = new DopamineParticleEngine();
      const mock = createMockCanvasContext();
      engine.enqueue(makeDopamineBurst({
        id: `ext-shape-${shape}`, seed: 61000 + i, slotRects: [SAMPLE_DOPAMINE_SLOTS[0]], sourcePoint: null,
        profile: makeDopamineProfile({
          particles: makeParticles({
            primary: shape, secondary: undefined, count: 6,
            pattern: PARTICLE_BURST_PATTERNS[i % PARTICLE_BURST_PATTERNS.length],
            path: FLIGHT_PATH_KINDS[i % FLIGHT_PATH_KINDS.length],
            flipMode: PAPER_FLIP_MODES[i % PAPER_FLIP_MODES.length],
            flutterAmp: 24, flutterFreq: 11, restitution: 0.85, waveStaggerMs: 40, secondaryPop: i % 4 === 0,
            speedMin: 140, speedMax: 280, gravity: 180, sizeMin: 6, sizeMax: 12, ttlMs: 460,
          }),
        }),
      }));
      for (let f = 0; f < 12; f++) engine.step(25);
      const live = engine.getParticles();
      expect(live.every(p => [p.x, p.y, p.vx, p.vy, p.rotation].every(Number.isFinite))).toBe(true);
      expect(() => engine.render(mock.ctx, 420, 740)).not.toThrow();
      expect(mock.calls.save).toBe(mock.calls.restore);
      for (let f = 0; f < 40; f++) engine.step(25);
      expect(engine.isIdle()).toBe(true);
    });
  });
});
