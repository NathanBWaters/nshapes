import {
  ALL_ATLAS_PARTICLE_SHAPES, ALL_PARTICLE_GEOMETRIES, BOARD_SIGNATURES, createSeededRng, damageCountScale, damageDistanceScale,
  damageTtlScale, DopamineParticleEngine, effectiveVfxDamage, FINISHING_BLOW_VFX_DAMAGE_MULT,
  MAX_EFFECT_TTL_MS, MAX_HIGH_DAMAGE_TTL_MS, MAX_LIVE_PARTICLES, MAX_MEGA_LIVE_PARTICLES, PARTICLE_SHAPES,
} from '@/adventure/fx/dopamineMax/particleEngine';
import {
  CARD_DESTRUCTION_STYLES, FLIGHT_PATH_KINDS, PAPER_FLIP_MODES, PARTICLE_BURST_PATTERNS, TETHER_STYLES,
  type ParticleBurstPattern, type WeaponVfxProfile,
} from '@/adventure/fx/dopamineMax/types';
import { createMockCanvasContext } from './testUtils/mockPresets';
import { makeDopamineBurst, makeDopamineProfile, SAMPLE_DOPAMINE_BOARD, SAMPLE_DOPAMINE_SLOTS } from './testUtils/audioFxTestHarness';

const makeParticles = (over: Partial<WeaponVfxProfile['particles']> = {}): WeaponVfxProfile['particles'] => ({
  primary: 'shard', secondary: 'spark', count: 14, pattern: 'radial', speedMin: 140, speedMax: 320,
  gravity: 420, drag: 0.94, sizeMin: 6, sizeMax: 12, ttlMs: 520, ...over,
});

describe('DopamineParticleEngine', () => {
  it('exposes the exact catalog cardinalities (24 weapon shapes + card-shard = 25 geometries, 18 signatures, 16 destructions, 6 tethers)', () => {
    expect([
      PARTICLE_SHAPES.length, new Set(PARTICLE_SHAPES).size, ALL_PARTICLE_GEOMETRIES.length, new Set(ALL_PARTICLE_GEOMETRIES).size,
      ALL_PARTICLE_GEOMETRIES.includes('card-shard'), BOARD_SIGNATURES.length, new Set(BOARD_SIGNATURES).size,
      CARD_DESTRUCTION_STYLES.length, TETHER_STYLES.length, MAX_LIVE_PARTICLES, MAX_HIGH_DAMAGE_TTL_MS,
    ]).toEqual([24, 24, 25, 25, true, 18, 18, 16, 6, 260, MAX_EFFECT_TTL_MS * 3]);
    expect(MAX_EFFECT_TTL_MS).toBeLessThanOrEqual(820);
  });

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

  it('spawns and renders all 25 ParticleShape geometries (24 weapon shapes + card-shard) with dark-ink anti-haze outlines without throwing', () => {
    ALL_PARTICLE_GEOMETRIES.forEach((shape, i) => {
      const engine = new DopamineParticleEngine();
      const mock = createMockCanvasContext();
      engine.enqueue(makeDopamineBurst({
        id: `shape-${shape}`, seed: 5000 + i, slotRects: [SAMPLE_DOPAMINE_SLOTS[0]], sourcePoint: null,
        profile: makeDopamineProfile({ particles: makeParticles({ primary: shape, secondary: undefined, count: 10, speedMin: 120, speedMax: 260, gravity: ['ember', 'smoke', 'bubble'].includes(shape) ? -180 : 320, drag: undefined, sizeMin: 7, sizeMax: 13, ttlMs: 480 }) }),
      }));
      const burstParts = engine.getParticles().filter(p => p.kind === 'burst');
      expect(burstParts.length > 0 && burstParts.every(p => p.shape === shape)).toBe(true);
      for (const dt of [0, 80, 180, 180]) { engine.step(dt); expect(() => engine.render(mock.ctx, 420, 740)).not.toThrow(); }
      expect(mock.calls.stroke ?? 0).toBeGreaterThan(0);
      expect(mock.strokeStyles).toContain('#161412');
    });
  });

  it('spawns and renders all 18 BoardSignatureKinds across single and multi-slot bursts without throwing', () => {
    BOARD_SIGNATURES.forEach((signature, i) => {
      for (const rects of [[SAMPLE_DOPAMINE_SLOTS[0]], SAMPLE_DOPAMINE_SLOTS]) {
        const engine = new DopamineParticleEngine();
        const mock = createMockCanvasContext();
        engine.enqueue(makeDopamineBurst({
          id: `sig-${signature}-${rects.length}`, seed: 9000 + i * 17 + rects.length, slotRects: rects, sourcePoint: null,
          profile: makeDopamineProfile({ signature, particles: makeParticles({ primary: 'spark', secondary: undefined, count: 4, pattern: 'ring', speedMin: 100, speedMax: 200, gravity: 0, drag: undefined, sizeMin: 6, sizeMax: 9, ttlMs: 360 }) }),
        }));
        expect(engine.getStats().signatures).toBe(1);
        for (const dt of [0, 24, 120, 160, 140]) { engine.step(dt); expect(() => engine.render(mock.ctx, 420, 740)).not.toThrow(); }
        expect((mock.calls.stroke ?? 0) > 0 && mock.calls.save === mock.calls.restore).toBe(true);
      }
    });
  });

  it('spawns and decays all 6 Belt-to-Board Tethers, Lead Set Triad Web (normal + rainbow), and Chain Fever escalation', () => {
    TETHER_STYLES.forEach((tether, i) => {
      const engine = new DopamineParticleEngine();
      const mock = createMockCanvasContext();
      engine.enqueue(makeDopamineBurst({
        id: `tether-${tether}`, seed: 777 + i, sourcePoint: { x: 88, y: 64 }, isLeadSet: true, isRainbow: i % 2 === 1, step: 4, bigTier: 3,
        profile: makeDopamineProfile({ tether }),
      }));
      expect(engine.getStats()).toMatchObject({ tethers: 3, triads: 1, speedLines: 1, prismPulses: 1 });
      engine.step(60);
      expect(() => engine.render(mock.ctx, 420, 740)).not.toThrow();
      expect(mock.calls.save).toBe(mock.calls.restore);
      engine.step(280);
      expect(engine.getStats()).toMatchObject({ tethers: 0, speedLines: 0, prismPulses: 0 });
      engine.step(100);
      expect(engine.getStats().triads).toBe(0);
    });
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

  it('strictly enforces MAX_LIVE_PARTICLES cap even under 50 rapid bursts', () => {
    const engine = new DopamineParticleEngine();
    for (let i = 0; i < 50; i++) {
      engine.enqueue(makeDopamineBurst({
        id: `flood-${i}`, seed: 10000 + i, step: i % 6, bigTier: i % 4, isLeadSet: i % 5 === 0,
        profile: makeDopamineProfile({ particles: makeParticles({ primary: PARTICLE_SHAPES[i % PARTICLE_SHAPES.length], secondary: PARTICLE_SHAPES[(i + 7) % PARTICLE_SHAPES.length], count: 24, speedMin: 150, speedMax: 360, gravity: 300, drag: undefined, ttlMs: 780 }) }),
      }));
      expect(engine.getParticles().length).toBeLessThanOrEqual(MAX_LIVE_PARTICLES);
    }
    expect(engine.getParticles()).toHaveLength(MAX_LIVE_PARTICLES);
    const mock = createMockCanvasContext();
    engine.step(16);
    expect(() => engine.render(mock.ctx, 420, 740)).not.toThrow();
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

  it('spawns deterministic flying torn card-shard particles across all 16 CardDestructionStyles while enforcing MAX_LIVE_PARTICLES = 260', () => {
    CARD_DESTRUCTION_STYLES.forEach((style, i) => {
      const [engineA, engineB] = [new DopamineParticleEngine(), new DopamineParticleEngine()];
      const mock = createMockCanvasContext();
      const burst = makeDopamineBurst({ id: `card-shard-${style}`, seed: 88000 + i, slotRects: [SAMPLE_DOPAMINE_SLOTS[0]], sourcePoint: null, damage: 1000, cardDestruction: style, profile: makeDopamineProfile({ destruction: style }) });
      engineA.enqueue(burst); engineB.enqueue(burst);
      const shards = engineA.getCardShardParticles();
      expect(shards.length >= 2 && shards.length <= 6 && shards.every(p => p.shape === 'card-shard' && p.kind === 'card-shard')).toBe(true);
      if (style === 'inferno-char') expect(shards.every(p => p.gravity < 0 && p.variant === 3)).toBe(true);
      for (let f = 0; f < 5; f++) { engineA.step(40); engineB.step(40); expect(() => engineA.render(mock.ctx, 420, 740)).not.toThrow(); engineB.setViewport(420, 740); }
      expect(engineA.getParticles()).toEqual(engineB.getParticles());
      expect(mock.calls.save).toBe(mock.calls.restore);
      expect(mock.strokeStyles).toContain('#161412');
      if (style === 'inferno-char') expect(mock.strokeStyles).toContain('#FF7A1A');
    });

    const suppressed = new DopamineParticleEngine();
    suppressed.enqueue(makeDopamineBurst({ id: 'non-dom', isDominantOnSlot: false }));
    suppressed.enqueue(makeDopamineBurst({ id: 'foe-burst', isFoeOrSour: true }));
    expect(suppressed.getCardShardParticles()).toHaveLength(0);

    const flood = new DopamineParticleEngine();
    flood.enqueue(makeDopamineBurst({ id: 'shards-first', slotRects: [SAMPLE_DOPAMINE_SLOTS[0]], seed: 101 }));
    const initialShardCount = flood.getCardShardParticles().length;
    expect(initialShardCount).toBeGreaterThan(0);
    for (let i = 0; i < 30; i++) {
      flood.enqueue(makeDopamineBurst({ id: `generic-flood-${i}`, isDominantOnSlot: false, seed: 500 + i, profile: makeDopamineProfile({ particles: makeParticles({ primary: 'spark', secondary: undefined, count: 16, speedMin: 120, speedMax: 240, gravity: 200, drag: undefined, sizeMin: 5, sizeMax: 9, ttlMs: 500 }) }) }));
      expect(flood.getParticles().length).toBeLessThanOrEqual(MAX_LIVE_PARTICLES);
    }
    expect(flood.getCardShardParticles()).toHaveLength(initialShardCount);
  });

  it('scales simulated VFX damage by 5× on finishing blows (TTL, velocity/distance, count, and high-tier flares)', () => {
    expect([
      FINISHING_BLOW_VFX_DAMAGE_MULT, effectiveVfxDamage(undefined, false), effectiveVfxDamage(undefined, true),
      effectiveVfxDamage(50, false), effectiveVfxDamage(50, true), effectiveVfxDamage(500, true), effectiveVfxDamage(2000, true),
    ]).toEqual([5, 0, 0, 50, 250, 2500, 10000]);

    const [finEng, scaledEng, normEng] = [new DopamineParticleEngine(), new DopamineParticleEngine(), new DopamineParticleEngine()];
    const base = makeDopamineBurst({
      id: 'finisher-parity', seed: 424242, slotRects: [SAMPLE_DOPAMINE_SLOTS[0]], sourcePoint: null, cardDestruction: 'shatter-blast',
      profile: makeDopamineProfile({ particles: makeParticles({ primary: 'spark', secondary: undefined, speedMax: 240, gravity: 220, drag: undefined, sizeMax: 11 }) }),
    });
    finEng.enqueue({ ...base, damage: 500, isFinishingBlow: true });
    scaledEng.enqueue({ ...base, damage: 2500, isFinishingBlow: false });
    normEng.enqueue({ ...base, damage: 500, isFinishingBlow: false });
    expect([finEng.getParticles(), finEng.getStats()]).toEqual([scaledEng.getParticles(), scaledEng.getStats()]);

    const [finParts, normParts] = [finEng, normEng].map(e => e.getParticles().filter(p => p.kind === 'burst'));
    const avg = (arr: number[]) => arr.reduce((a, b) => a + b, 0) / Math.max(1, arr.length);
    expect(finParts.length).toBeGreaterThanOrEqual(normParts.length);
    expect(avg(finParts.map(p => p.ttlMs))).toBeGreaterThan(avg(normParts.map(p => p.ttlMs)) * 1.12);
    expect(avg(finParts.map(p => Math.hypot(p.vx, p.vy)))).toBeGreaterThan(avg(normParts.map(p => Math.hypot(p.vx, p.vy))) * 1.08);
    expect([normEng.getStats().speedLines, finEng.getStats().speedLines]).toEqual([0, 1]);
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

  it('unleashes a deterministic, high-speed 1,000,000-damage colliding & 4-wall bouncing paper swarm and settles cleanly to idle', () => {
    const [W, H] = [375, 667];
    const runMega = () => {
      const engine = new DopamineParticleEngine();
      engine.setViewport(W, H);
      engine.setEdgeBounce(true);
      for (let w = 0; w < 6; w++) {
        engine.enqueue(makeDopamineBurst({
          id: `mega-1m-${w}`,
          seed: 990001 + w * 31,
          slotRects: SAMPLE_DOPAMINE_SLOTS,
          sourcePoint: null,
          damage: 1_000_000,
          edgeBounce: true,
          cardDestruction: CARD_DESTRUCTION_STYLES[w % CARD_DESTRUCTION_STYLES.length],
          profile: makeDopamineProfile({
            particles: makeParticles({
              primary: ALL_ATLAS_PARTICLE_SHAPES[w * 3],
              secondary: ALL_ATLAS_PARTICLE_SHAPES[w * 3 + 1],
              tertiary: ALL_ATLAS_PARTICLE_SHAPES[w * 3 + 2],
              count: 24,
              pattern: PARTICLE_BURST_PATTERNS[w % PARTICLE_BURST_PATTERNS.length],
              path: FLIGHT_PATH_KINDS[w % FLIGHT_PATH_KINDS.length],
              restitution: 0.88,
              speedMin: 220,
              speedMax: 440,
              gravity: 120,
              sizeMin: 6,
              sizeMax: 12,
              ttlMs: 640,
            }),
          }),
        }));
      }
      const initialCount = engine.getStats().particles;
      for (let f = 0; f < 90; f++) {
        engine.step(16.67);
      }
      const midSnap = engine.getParticles().slice(0, 12);
      const metrics = { ...engine.getPerfMetrics() };
      for (let f = 0; f < 100; f++) {
        engine.step(20);
      }
      return { initialCount, metrics, idle: engine.isIdle(), midSnap };
    };

    const a = runMega();
    const b = runMega();
    expect(a.initialCount).toBeGreaterThan(MAX_LIVE_PARTICLES);
    expect(a.initialCount).toBeLessThanOrEqual(MAX_MEGA_LIVE_PARTICLES);
    expect(a.metrics.peakParticles).toBeGreaterThan(MAX_LIVE_PARTICLES);
    expect(a.metrics.collisions).toBeGreaterThan(20);
    expect(a.metrics.bounces).toBeGreaterThan(50);
    expect(a.idle).toBe(true);
    // 100% deterministic across runs even with spatial-hash collision & 1M mega-swarm
    expect(a.metrics).toEqual(b.metrics);
    expect(a.midSnap).toEqual(b.midSnap);
  });
});
