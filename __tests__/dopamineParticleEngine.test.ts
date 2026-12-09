import {
  ALL_PARTICLE_GEOMETRIES,
  BOARD_SIGNATURES,
  createSeededRng,
  damageCountScale,
  damageDistanceScale,
  damageTtlScale,
  DopamineParticleEngine,
  effectiveVfxDamage,
  FINISHING_BLOW_VFX_DAMAGE_MULT,
  MAX_EFFECT_TTL_MS,
  MAX_HIGH_DAMAGE_TTL_MS,
  MAX_LIVE_PARTICLES,
  PARTICLE_SHAPES,
} from '@/adventure/fx/dopamineMax/particleEngine';
import {
  CARD_DESTRUCTION_STYLES,
  TETHER_STYLES,
  type BoardSignatureKind,
  type DopamineBurstPayload,
  type ParticleBurstPattern,
  type ParticleShape,
  type Rect,
  type TetherStyle,
  type WeaponVfxProfile,
} from '@/adventure/fx/dopamineMax/types';

interface MockCanvasCtx {
  ctx: CanvasRenderingContext2D;
  calls: Record<string, number>;
  strokeStyles: string[];
  fillStyles: string[];
}

function createMockCanvasContext(): MockCanvasCtx {
  const calls: Record<string, number> = {};
  const strokeStyles: string[] = [];
  const fillStyles: string[] = [];

  const bump = (name: string) => {
    calls[name] = (calls[name] ?? 0) + 1;
  };

  let currentStroke = '';
  let currentFill = '';

  const mock: Record<string, unknown> = {
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    get strokeStyle() {
      return currentStroke;
    },
    set strokeStyle(v: string) {
      currentStroke = v;
      strokeStyles.push(v);
    },
    get fillStyle() {
      return currentFill;
    },
    set fillStyle(v: string) {
      currentFill = v;
      fillStyles.push(v);
    },
    clearRect: jest.fn(() => bump('clearRect')),
    save: jest.fn(() => bump('save')),
    restore: jest.fn(() => bump('restore')),
    translate: jest.fn(() => bump('translate')),
    rotate: jest.fn(() => bump('rotate')),
    scale: jest.fn(() => bump('scale')),
    setTransform: jest.fn(() => bump('setTransform')),
    beginPath: jest.fn(() => bump('beginPath')),
    closePath: jest.fn(() => bump('closePath')),
    moveTo: jest.fn(() => bump('moveTo')),
    lineTo: jest.fn(() => bump('lineTo')),
    quadraticCurveTo: jest.fn(() => bump('quadraticCurveTo')),
    bezierCurveTo: jest.fn(() => bump('bezierCurveTo')),
    arc: jest.fn(() => bump('arc')),
    ellipse: jest.fn(() => bump('ellipse')),
    fill: jest.fn(() => bump('fill')),
    stroke: jest.fn(() => bump('stroke')),
    fillRect: jest.fn(() => bump('fillRect')),
    strokeRect: jest.fn(() => bump('strokeRect')),
  };

  return {
    ctx: mock as unknown as CanvasRenderingContext2D,
    calls,
    strokeStyles,
    fillStyles,
  };
}

const SAMPLE_SLOTS: Rect[] = [
  { x: 60, y: 180, w: 84, h: 112 },
  { x: 164, y: 180, w: 84, h: 112 },
  { x: 268, y: 180, w: 84, h: 112 },
];

const SAMPLE_BOARD: Rect = { x: 40, y: 160, w: 332, h: 380 };

function makeProfile(overrides: Partial<WeaponVfxProfile> = {}): WeaponVfxProfile {
  return {
    primaryColor: '#FF6B1A',
    secondaryColor: '#FFD60A',
    coreColor: '#FFFDF5',
    inkColor: '#161412',
    destruction: 'shatter-blast',
    signature: 'blast-crater',
    tether: 'beam',
    particles: {
      primary: 'shard',
      secondary: 'spark',
      count: 14,
      pattern: 'radial',
      speedMin: 140,
      speedMax: 320,
      gravity: 420,
      drag: 0.94,
      sizeMin: 6,
      sizeMax: 12,
      ttlMs: 520,
    },
    ...overrides,
  };
}

function makeBurst(overrides: Partial<DopamineBurstPayload> = {}): DopamineBurstPayload {
  return {
    id: 'burst-1',
    profile: makeProfile(),
    sourcePoint: { x: 120, y: 80 },
    slotRects: SAMPLE_SLOTS,
    targetPoint: { x: 320, y: 90 },
    boardRect: SAMPLE_BOARD,
    step: 0,
    bigTier: 0,
    isLeadSet: false,
    isRainbow: false,
    delayMs: 0,
    seed: 133742,
    ...overrides,
  };
}

describe('DopamineParticleEngine', () => {
  it('exposes the exact catalog cardinalities (24 weapon shapes + card-shard = 25 geometries, 18 signatures, 16 destructions, 6 tethers)', () => {
    expect(PARTICLE_SHAPES).toHaveLength(24);
    expect(new Set(PARTICLE_SHAPES).size).toBe(24);
    expect(ALL_PARTICLE_GEOMETRIES).toHaveLength(25);
    expect(ALL_PARTICLE_GEOMETRIES).toContain('card-shard');
    expect(new Set(ALL_PARTICLE_GEOMETRIES).size).toBe(25);
    expect(BOARD_SIGNATURES).toHaveLength(18);
    expect(new Set(BOARD_SIGNATURES).size).toBe(18);
    expect(CARD_DESTRUCTION_STYLES).toHaveLength(16);
    expect(TETHER_STYLES).toHaveLength(6);
    expect(MAX_LIVE_PARTICLES).toBe(260);
    expect(MAX_EFFECT_TTL_MS).toBeLessThanOrEqual(820);
    expect(MAX_HIGH_DAMAGE_TTL_MS).toBe(MAX_EFFECT_TTL_MS * 3);
  });

  it('produces deterministic seeded RNG streams and byte-identical simulation snapshots', () => {
    const rngA = createSeededRng(987654321);
    const rngB = createSeededRng(987654321);
    const rngC = createSeededRng(123456789);

    const seqA = Array.from({ length: 16 }, () => rngA());
    const seqB = Array.from({ length: 16 }, () => rngB());
    const seqC = Array.from({ length: 16 }, () => rngC());

    expect(seqA).toEqual(seqB);
    expect(seqA).not.toEqual(seqC);
    for (const v of seqA) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }

    const engineA = new DopamineParticleEngine();
    const engineB = new DopamineParticleEngine();
    const burst = makeBurst({ seed: 20261206, isLeadSet: true, step: 3, bigTier: 2 });

    engineA.enqueue(burst);
    engineB.enqueue(burst);

    for (let f = 0; f < 10; f++) {
      engineA.step(16.6667);
      engineB.step(16.6667);
    }

    expect(engineA.getParticles().length).toBeGreaterThan(0);
    expect(engineA.getParticles()).toEqual(engineB.getParticles());
    expect(engineA.getStats()).toEqual(engineB.getStats());
  });

  it('spawns and renders all 25 ParticleShape geometries (24 weapon shapes + card-shard) with dark-ink anti-haze outlines without throwing', () => {
    for (let i = 0; i < ALL_PARTICLE_GEOMETRIES.length; i++) {
      const shape: ParticleShape = ALL_PARTICLE_GEOMETRIES[i];
      const engine = new DopamineParticleEngine();
      const mock = createMockCanvasContext();

      engine.enqueue(
        makeBurst({
          id: `shape-${shape}`,
          seed: 5000 + i,
          slotRects: [SAMPLE_SLOTS[0]],
          sourcePoint: null,
          profile: makeProfile({
            particles: {
              primary: shape,
              count: 10,
              pattern: 'radial',
              speedMin: 120,
              speedMax: 260,
              gravity: shape === 'ember' || shape === 'smoke' || shape === 'bubble' ? -180 : 320,
              sizeMin: 7,
              sizeMax: 13,
              ttlMs: 480,
            },
          }),
        })
      );

      const burstParticles = engine.getParticles().filter(p => p.kind === 'burst');
      expect(burstParticles.length).toBeGreaterThan(0);
      expect(burstParticles.every(p => p.shape === shape)).toBe(true);

      // Render frame 0, mid-flight, and late fade
      for (const dt of [0, 80, 180, 180]) {
        engine.step(dt);
        expect(() => engine.render(mock.ctx, 420, 740)).not.toThrow();
      }

      expect(mock.calls.stroke ?? 0).toBeGreaterThan(0);
      expect(mock.strokeStyles).toContain('#161412');
    }
  });

  it('spawns and renders all 18 BoardSignatureKinds across single and multi-slot bursts without throwing', () => {
    for (let i = 0; i < BOARD_SIGNATURES.length; i++) {
      const signature: BoardSignatureKind = BOARD_SIGNATURES[i];
      for (const rects of [[SAMPLE_SLOTS[0]], SAMPLE_SLOTS]) {
        const engine = new DopamineParticleEngine();
        const mock = createMockCanvasContext();

        engine.enqueue(
          makeBurst({
            id: `sig-${signature}-${rects.length}`,
            seed: 9000 + i * 17 + rects.length,
            slotRects: rects,
            sourcePoint: null,
            profile: makeProfile({
              signature,
              particles: {
                primary: 'spark',
                count: 4,
                pattern: 'ring',
                speedMin: 100,
                speedMax: 200,
                gravity: 0,
                sizeMin: 6,
                sizeMax: 9,
                ttlMs: 360,
              },
            }),
          })
        );

        expect(engine.getStats().signatures).toBe(1);

        // Step through flash -> core -> follow-through -> dissipation
        for (const dt of [0, 24, 120, 160, 140]) {
          engine.step(dt);
          expect(() => engine.render(mock.ctx, 420, 740)).not.toThrow();
        }
        expect(mock.calls.stroke ?? 0).toBeGreaterThan(0);
        expect(mock.calls.save).toBe(mock.calls.restore);
      }
    }
  });

  it('spawns and decays all 6 Belt-to-Board Tethers, Lead Set Triad Web (normal + rainbow), and Chain Fever escalation', () => {
    for (let i = 0; i < TETHER_STYLES.length; i++) {
      const tether: TetherStyle = TETHER_STYLES[i];
      const engine = new DopamineParticleEngine();
      const mock = createMockCanvasContext();

      engine.enqueue(
        makeBurst({
          id: `tether-${tether}`,
          seed: 777 + i,
          sourcePoint: { x: 88, y: 64 },
          slotRects: SAMPLE_SLOTS,
          isLeadSet: true,
          isRainbow: i % 2 === 1,
          step: 4,
          bigTier: 3,
          profile: makeProfile({ tether }),
        })
      );

      const initial = engine.getStats();
      expect(initial.tethers).toBe(3);
      expect(initial.triads).toBe(1);
      expect(initial.speedLines).toBe(1);
      expect(initial.prismPulses).toBe(1);

      engine.step(60);
      expect(() => engine.render(mock.ctx, 420, 740)).not.toThrow();
      expect(mock.calls.save).toBe(mock.calls.restore);

      // Step 320 ms total -> tethers (<= 260 ms), speed-lines (260 ms), prism pulse (280 ms) all decay cleanly
      engine.step(280);
      const afterShort = engine.getStats();
      expect(afterShort.tethers).toBe(0);
      expect(afterShort.speedLines).toBe(0);
      expect(afterShort.prismPulses).toBe(0);

      // Step another 100 ms -> triad web (360 ms) decays cleanly
      engine.step(100);
      expect(engine.getStats().triads).toBe(0);
    }
  });

  it('supports all 6 particle launch patterns without NaN physics', () => {
    const patterns: ParticleBurstPattern[] = ['radial', 'fountain', 'slash', 'swirl', 'rain', 'ring'];
    for (let i = 0; i < patterns.length; i++) {
      const pattern = patterns[i];
      const engine = new DopamineParticleEngine();
      engine.enqueue(
        makeBurst({
          id: `pat-${pattern}`,
          seed: 31415 + i,
          slotRects: [SAMPLE_SLOTS[1]],
          profile: makeProfile({
            particles: {
              primary: 'coin',
              secondary: 'star4',
              count: 12,
              pattern,
              speedMin: 120,
              speedMax: 280,
              gravity: pattern === 'fountain' ? 520 : pattern === 'swirl' ? 0 : 240,
              sizeMin: 6,
              sizeMax: 11,
              ttlMs: 500,
            },
          }),
        })
      );

      engine.step(100);
      const live = engine.getParticles();
      expect(live.length).toBeGreaterThan(0);
      for (const p of live) {
        expect(Number.isFinite(p.x)).toBe(true);
        expect(Number.isFinite(p.y)).toBe(true);
        expect(Number.isFinite(p.vx)).toBe(true);
        expect(Number.isFinite(p.vy)).toBe(true);
        expect(Number.isFinite(p.rotation)).toBe(true);
      }
    }
  });

  it('strictly enforces MAX_LIVE_PARTICLES cap even under 50 rapid bursts', () => {
    const engine = new DopamineParticleEngine();
    for (let i = 0; i < 50; i++) {
      engine.enqueue(
        makeBurst({
          id: `flood-${i}`,
          seed: 10000 + i,
          step: i % 6,
          bigTier: i % 4,
          isLeadSet: i % 5 === 0,
          profile: makeProfile({
            particles: {
              primary: PARTICLE_SHAPES[i % PARTICLE_SHAPES.length],
              secondary: PARTICLE_SHAPES[(i + 7) % PARTICLE_SHAPES.length],
              count: 24,
              pattern: 'radial',
              speedMin: 150,
              speedMax: 360,
              gravity: 300,
              sizeMin: 6,
              sizeMax: 12,
              ttlMs: 780,
            },
          }),
        })
      );
      expect(engine.getParticles().length).toBeLessThanOrEqual(MAX_LIVE_PARTICLES);
    }

    expect(engine.getParticles().length).toBe(MAX_LIVE_PARTICLES);

    // Renders cleanly at max cap without throwing
    const mock = createMockCanvasContext();
    engine.step(16);
    expect(() => engine.render(mock.ctx, 420, 740)).not.toThrow();
  });

  it('guarantees Calm-at-Rest: stepping 1200 ms after any burst returns isIdle() === true with 0 live items', () => {
    const engine = new DopamineParticleEngine();

    // Enqueue a kitchen-sink maximal burst with huge TTL clamped by engine + fever + triad + tether
    engine.enqueue(
      makeBurst({
        id: 'calm-test',
        seed: 424242,
        step: 5,
        bigTier: 4,
        isLeadSet: true,
        isRainbow: true,
        delayMs: 0,
        profile: makeProfile({
          signature: 'abyss-vortex',
          tether: 'lightning',
          particles: {
            primary: 'rune',
            secondary: 'ember',
            count: 20,
            pattern: 'swirl',
            speedMin: 140,
            speedMax: 300,
            gravity: -60,
            sizeMin: 7,
            sizeMax: 14,
            // Even if caller passes an overly large TTL, engine clamps <= MAX_EFFECT_TTL_MS (820 ms)
            ttlMs: 2500,
          },
        }),
      })
    );

    expect(engine.isIdle()).toBe(false);

    // Step in realistic 20 ms frames up to 1200 ms total
    for (let elapsed = 0; elapsed < 1200; elapsed += 20) {
      engine.step(20);
    }

    expect(engine.isIdle()).toBe(true);
    expect(engine.getStats()).toEqual({
      pendingBursts: 0,
      particles: 0,
      signatures: 0,
      tethers: 0,
      triads: 0,
      speedLines: 0,
      prismPulses: 0,
    });

    // Final render when idle clears canvas cleanly and does zero draw calls
    const mock = createMockCanvasContext();
    engine.render(mock.ctx, 420, 740);
    expect(mock.calls.clearRect).toBe(1);
    expect(mock.calls.stroke ?? 0).toBe(0);
    expect(mock.calls.fill ?? 0).toBe(0);
  });

  it('holds delayed bursts until delayMs elapses, then spawns and decays cleanly to idle', () => {
    const engine = new DopamineParticleEngine();
    engine.enqueue(makeBurst({ id: 'delayed', delayMs: 120, seed: 808 }));

    expect(engine.isIdle()).toBe(false);
    expect(engine.getStats().pendingBursts).toBe(1);
    expect(engine.getStats().particles).toBe(0);

    engine.step(100);
    expect(engine.getStats().pendingBursts).toBe(1);
    expect(engine.getStats().particles).toBe(0);

    engine.step(25);
    expect(engine.getStats().pendingBursts).toBe(0);
    expect(engine.getStats().particles).toBeGreaterThan(0);

    for (let i = 0; i < 60; i++) {
      engine.step(20);
    }
    expect(engine.isIdle()).toBe(true);
  });

  it('keeps Chain Fever speed-lines strictly outside the center 75% of boardRect', () => {
    const engine = new DopamineParticleEngine();
    const movePoints: { x: number; y: number }[] = [];
    const mock = createMockCanvasContext();
    (mock.ctx.moveTo as jest.Mock).mockImplementation((x: number, y: number) => {
      movePoints.push({ x, y });
    });

    engine.enqueue(
      makeBurst({
        id: 'fever-bounds',
        seed: 999111,
        slotRects: [SAMPLE_SLOTS[0]],
        sourcePoint: null,
        targetPoint: null,
        boardRect: SAMPLE_BOARD,
        step: 3,
        bigTier: 2,
      })
    );

    expect(engine.getStats().speedLines).toBe(1);

    engine.step(40);
    engine.render(mock.ctx, 420, 740);
    // Layer 1 (speed-lines) renders first: count = min(36, 22 + 3*2 + 2*2) = 32 tips
    expect(movePoints.length).toBeGreaterThanOrEqual(32);

    const cx = SAMPLE_BOARD.x + SAMPLE_BOARD.w * 0.5;
    const cy = SAMPLE_BOARD.y + SAMPLE_BOARD.h * 0.5;
    const rx = SAMPLE_BOARD.w * 0.5;
    const ry = SAMPLE_BOARD.h * 0.5;

    for (const pt of movePoints.slice(0, 32)) {
      // Normalized elliptical distance from board center must stay >= 0.75 (center 75% clear)
      const normDist = Math.hypot((pt.x - cx) / rx, (pt.y - cy) / ry);
      expect(normDist).toBeGreaterThanOrEqual(0.75);
    }
  });

  it('computes exact logarithmic damageTtlScale, damageDistanceScale, and damageCountScale anchors', () => {
    // damageTtlScale exact anchors: 30->1.0, 100->1.0, 1000->2.0, 10000->3.0, 100000->3.0
    expect(damageTtlScale(undefined)).toBe(1.0);
    expect(damageTtlScale(0)).toBe(1.0);
    expect(damageTtlScale(30)).toBe(1.0);
    expect(damageTtlScale(100)).toBe(1.0);
    expect(damageTtlScale(1000)).toBeCloseTo(2.0, 5);
    expect(damageTtlScale(10000)).toBeCloseTo(3.0, 5);
    expect(damageTtlScale(100000)).toBe(3.0);

    // damageDistanceScale monotonicity & exact anchors: 30->1.00, 100->1.41, 1000->2.19, 10000->2.97, 20000+->3.20
    const d0 = damageDistanceScale(0);
    const d30 = damageDistanceScale(30);
    const d100 = damageDistanceScale(100);
    const d1000 = damageDistanceScale(1000);
    const d10000 = damageDistanceScale(10000);
    const d50000 = damageDistanceScale(50000);

    expect(d0).toBeCloseTo(0.9, 5);
    expect(d30).toBeCloseTo(1.0, 5);
    expect(d100).toBeCloseTo(1.41, 2);
    expect(d1000).toBeCloseTo(2.19, 2);
    expect(d10000).toBeCloseTo(2.97, 2);
    expect(d50000).toBe(3.2);
    expect(d0).toBeLessThan(d30);
    expect(d30).toBeLessThan(d100);
    expect(d100).toBeLessThan(d1000);
    expect(d1000).toBeLessThan(d10000);
    expect(d10000).toBeLessThan(d50000);

    // damageCountScale anchors
    expect(damageCountScale(0)).toBe(1.0);
    expect(damageCountScale(30)).toBe(1.0);
    expect(damageCountScale(100)).toBeCloseTo(1.19, 2);
    expect(damageCountScale(1000)).toBeCloseTo(1.55, 2);
    expect(damageCountScale(10000)).toBeCloseTo(1.91, 2);
    expect(damageCountScale(100000)).toBe(1.95);
  });

  it('scales real particle displacement & on-screen lifetime across 30 -> 100 -> 1,000 -> 10,000 damage and still returns cleanly to idle', () => {
    const slot = SAMPLE_SLOTS[1];
    const originX = slot.x + slot.w * 0.5;
    const originY = slot.y + slot.h * 0.5;

    const simulate = (damage: number) => {
      const engine = new DopamineParticleEngine();
      const mock = createMockCanvasContext();
      engine.enqueue(
        makeBurst({
          id: `dmg-${damage}`,
          seed: 77742,
          slotRects: [slot],
          sourcePoint: null,
          targetPoint: null,
          damage,
          profile: makeProfile({
            particles: {
              primary: 'shard',
              secondary: 'spark',
              count: 10,
              pattern: 'radial',
              speedMin: 160,
              speedMax: 260,
              gravity: 160,
              drag: 0.94,
              sizeMin: 6,
              sizeMax: 11,
              ttlMs: 600,
            },
          }),
        })
      );

      let maxRadialDist = 0;
      let lastAliveMs = 0;
      const initialStats = engine.getStats();

      for (let elapsed = 20; elapsed <= MAX_HIGH_DAMAGE_TTL_MS + 100; elapsed += 20) {
        engine.step(20);
        const live = engine.getParticles();
        if (live.length > 0) {
          lastAliveMs = elapsed;
          for (const p of live) {
            const d = Math.hypot(p.x - originX, p.y - originY);
            if (d > maxRadialDist) maxRadialDist = d;
          }
        }
        if (elapsed === 120 || elapsed === 400) {
          expect(() => engine.render(mock.ctx, 420, 740)).not.toThrow();
        }
      }

      expect(engine.isIdle()).toBe(true);
      expect(mock.calls.save).toBe(mock.calls.restore);
      return { maxRadialDist, lastAliveMs, initialStats };
    };

    const r30 = simulate(30);
    const r100 = simulate(100);
    const r1000 = simulate(1000);
    const r10000 = simulate(10000);

    // Distance shoots dramatically further with damage: 30 < 100 < 1,000 < 10,000
    expect(r30.maxRadialDist).toBeLessThan(r100.maxRadialDist);
    expect(r100.maxRadialDist).toBeLessThan(r1000.maxRadialDist);
    expect(r1000.maxRadialDist).toBeLessThan(r10000.maxRadialDist);
    expect(r10000.maxRadialDist).toBeGreaterThan(r30.maxRadialDist * 3.5);

    // On-screen lifetime: 100 stays <= 820 ms, 1,000 lasts ~2x, 10,000 lasts ~3x (and <= MAX_HIGH_DAMAGE_TTL_MS)
    expect(r100.lastAliveMs).toBeLessThanOrEqual(MAX_EFFECT_TTL_MS);
    expect(r1000.lastAliveMs).toBeGreaterThan(r100.lastAliveMs * 1.7);
    expect(r10000.lastAliveMs).toBeGreaterThan(r100.lastAliveMs * 2.5);
    expect(r10000.lastAliveMs).toBeLessThanOrEqual(MAX_HIGH_DAMAGE_TTL_MS);

    // High-damage 1,000+ / 10,000+ bursts trigger outer speed-lines & prism flare
    expect(r30.initialStats.speedLines).toBe(0);
    expect(r1000.initialStats.speedLines).toBe(1);
    expect(r10000.initialStats.speedLines).toBe(1);
    expect(r10000.initialStats.prismPulses).toBe(1);
  });

  it('spawns deterministic flying torn card-shard particles across all 16 CardDestructionStyles while enforcing MAX_LIVE_PARTICLES = 260', () => {
    for (let i = 0; i < CARD_DESTRUCTION_STYLES.length; i++) {
      const style = CARD_DESTRUCTION_STYLES[i];
      const engineA = new DopamineParticleEngine();
      const engineB = new DopamineParticleEngine();
      const mock = createMockCanvasContext();

      const burst = makeBurst({
        id: `card-shard-${style}`,
        seed: 88000 + i,
        slotRects: [SAMPLE_SLOTS[0]],
        sourcePoint: null,
        damage: 1000,
        cardDestruction: style,
        profile: makeProfile({ destruction: style }),
      });

      engineA.enqueue(burst);
      engineB.enqueue(burst);

      const shards = engineA.getCardShardParticles();
      expect(shards.length).toBeGreaterThanOrEqual(2);
      expect(shards.length).toBeLessThanOrEqual(6);
      expect(shards.every(p => p.shape === 'card-shard' && p.kind === 'card-shard')).toBe(true);

      if (style === 'inferno-char') {
        expect(shards.every(p => p.gravity < 0 && p.variant === 3)).toBe(true);
      }

      for (let f = 0; f < 5; f++) {
        engineA.step(40);
        engineB.step(40);
        expect(() => engineA.render(mock.ctx, 420, 740)).not.toThrow();
      }
      expect(engineA.getParticles()).toEqual(engineB.getParticles());
      expect(mock.calls.save).toBe(mock.calls.restore);
      expect(mock.strokeStyles).toContain('#161412');
      if (style === 'inferno-char') {
        expect(mock.strokeStyles).toContain('#FF7A1A');
      }
    }

    // Non-dominant and foe/sour bursts do NOT spawn torn card shards
    const suppressed = new DopamineParticleEngine();
    suppressed.enqueue(makeBurst({ id: 'non-dom', isDominantOnSlot: false }));
    suppressed.enqueue(makeBurst({ id: 'foe-burst', isFoeOrSour: true }));
    expect(suppressed.getCardShardParticles()).toHaveLength(0);

    // Under heavy burst flood, generic 'burst' particles are evicted before 'card-shard' particles
    const flood = new DopamineParticleEngine();
    flood.enqueue(makeBurst({ id: 'shards-first', slotRects: [SAMPLE_SLOTS[0]], seed: 101 }));
    const initialShardCount = flood.getCardShardParticles().length;
    expect(initialShardCount).toBeGreaterThan(0);

    for (let i = 0; i < 30; i++) {
      flood.enqueue(
        makeBurst({
          id: `generic-flood-${i}`,
          isDominantOnSlot: false,
          seed: 500 + i,
          profile: makeProfile({
            particles: {
              primary: 'spark',
              count: 16,
              pattern: 'radial',
              speedMin: 120,
              speedMax: 240,
              gravity: 200,
              sizeMin: 5,
              sizeMax: 9,
              ttlMs: 500,
            },
          }),
        })
      );
      expect(flood.getParticles().length).toBeLessThanOrEqual(MAX_LIVE_PARTICLES);
    }
    expect(flood.getCardShardParticles().length).toBe(initialShardCount);
  });

  it('scales simulated VFX damage by 5× on finishing blows (TTL, velocity/distance, count, and high-tier flares)', () => {
    expect(FINISHING_BLOW_VFX_DAMAGE_MULT).toBe(5);
    expect(effectiveVfxDamage(undefined, false)).toBe(0);
    expect(effectiveVfxDamage(undefined, true)).toBe(0);
    expect(effectiveVfxDamage(50, false)).toBe(50);
    expect(effectiveVfxDamage(50, true)).toBe(250);
    expect(effectiveVfxDamage(500, true)).toBe(2500);
    expect(effectiveVfxDamage(2000, true)).toBe(10000);

    // 500 dmg finishing blow produces byte-identical particles & stats to a 2,500 dmg regular burst
    const finisherEngine = new DopamineParticleEngine();
    const scaledDmgEngine = new DopamineParticleEngine();
    const normalEngine = new DopamineParticleEngine();

    const baseBurst = makeBurst({
      id: 'finisher-parity',
      seed: 424242,
      slotRects: [SAMPLE_SLOTS[0]],
      sourcePoint: null,
      cardDestruction: 'shatter-blast',
      profile: makeProfile({
        particles: {
          primary: 'spark',
          count: 14,
          pattern: 'radial',
          speedMin: 140,
          speedMax: 240,
          gravity: 220,
          sizeMin: 6,
          sizeMax: 11,
          ttlMs: 520,
        },
      }),
    });

    finisherEngine.enqueue({ ...baseBurst, damage: 500, isFinishingBlow: true });
    scaledDmgEngine.enqueue({ ...baseBurst, damage: 2500, isFinishingBlow: false });
    normalEngine.enqueue({ ...baseBurst, damage: 500, isFinishingBlow: false });

    expect(finisherEngine.getParticles()).toEqual(scaledDmgEngine.getParticles());
    expect(finisherEngine.getStats()).toEqual(scaledDmgEngine.getStats());

    // Finisher 500 dmg strictly beats normal 500 dmg in speed, lifetime, count, AND unlocks outer speed-lines (at simulated 1000 dmg)
    const finParts = finisherEngine.getParticles().filter(p => p.kind === 'burst');
    const normParts = normalEngine.getParticles().filter(p => p.kind === 'burst');
    const avg = (arr: number[]) => arr.reduce((a, b) => a + b, 0) / Math.max(1, arr.length);

    expect(finParts.length).toBeGreaterThanOrEqual(normParts.length);
    expect(avg(finParts.map(p => p.ttlMs))).toBeGreaterThan(avg(normParts.map(p => p.ttlMs)) * 1.12);
    expect(avg(finParts.map(p => Math.hypot(p.vx, p.vy)))).toBeGreaterThan(
      avg(normParts.map(p => Math.hypot(p.vx, p.vy))) * 1.08,
    );
    expect(normalEngine.getStats().speedLines).toBe(0);
    expect(finisherEngine.getStats().speedLines).toBe(1);
  });

  it('reflects particles and torn card shards cleanly off all 4 viewport edges when edgeBounce is enabled', () => {
    const W = 360;
    const H = 640;

    // 1. With edgeBounce OFF, high-damage radial burst particles fly past viewport boundaries
    const offEngine = new DopamineParticleEngine();
    offEngine.setViewport(W, H);
    offEngine.setEdgeBounce(false);
    offEngine.enqueue(
      makeBurst({
        id: 'bounce-off',
        seed: 777001,
        slotRects: [{ x: 140, y: 260, w: 80, h: 110 }],
        sourcePoint: null,
        damage: 10000,
        cardDestruction: 'shatter-blast',
        profile: makeProfile({
          particles: {
            primary: 'spark',
            count: 24,
            pattern: 'radial',
            speedMin: 420,
            speedMax: 520,
            gravity: 0,
            sizeMin: 5,
            sizeMax: 8,
            ttlMs: 560,
          },
        }),
      }),
    );

    let offEscaped = false;
    for (let f = 0; f < 35; f++) {
      offEngine.step(16.67);
      if (offEngine.getParticles().some(p => p.x < -10 || p.x > W + 10 || p.y < -10 || p.y > H + 10)) {
        offEscaped = true;
      }
    }
    expect(offEscaped).toBe(true);

    // 2. With edgeBounce ON, particles & torn card shards bounce off left, right, top, AND bottom edges without escaping!
    const onEngine = new DopamineParticleEngine();
    onEngine.setViewport(W, H);
    onEngine.setEdgeBounce(true);
    onEngine.enqueue(
      makeBurst({
        id: 'bounce-on',
        seed: 777001,
        slotRects: [{ x: 140, y: 260, w: 80, h: 110 }],
        sourcePoint: null,
        damage: 10000,
        cardDestruction: 'shatter-blast',
        profile: makeProfile({
          particles: {
            primary: 'spark',
            count: 28,
            pattern: 'radial',
            speedMin: 500,
            speedMax: 620,
            gravity: 0,
            sizeMin: 5,
            sizeMax: 8,
            ttlMs: 600,
          },
        }),
      }),
    );

    const initial = onEngine.getParticles();
    expect(initial.every(p => (p.bouncesLeft ?? 0) >= 2)).toBe(true);
    const initialShards = onEngine.getCardShardParticles();
    expect(initialShards.length).toBeGreaterThanOrEqual(2);
    expect(initialShards.every(p => (p.bouncesLeft ?? 0) >= 3)).toBe(true);

    let hitLeft = false;
    let hitRight = false;
    let hitTop = false;
    let hitBottom = false;
    let anyBounceConsumed = false;

    for (let f = 0; f < 60; f++) {
      onEngine.step(16.67);
      for (const p of onEngine.getParticles()) {
        if ((p.bouncesLeft ?? 0) < 2) anyBounceConsumed = true;
        if (p.x <= p.size + 4 && p.vx > 0) hitLeft = true;
        if (p.x >= W - p.size - 4 && p.vx < 0) hitRight = true;
        if (p.y <= p.size + 4 && p.vy > 0) hitTop = true;
        if (p.y >= H - p.size - 4 && p.vy < 0) hitBottom = true;
        // While bounces remain, particles stay inside viewport bounds
        if ((p.bouncesLeft ?? 0) > 0) {
          expect(p.x).toBeGreaterThanOrEqual(0);
          expect(p.x).toBeLessThanOrEqual(W);
          expect(p.y).toBeGreaterThanOrEqual(0);
          expect(p.y).toBeLessThanOrEqual(H);
        }
      }
    }

    expect(anyBounceConsumed).toBe(true);
    expect(hitLeft).toBe(true);
    expect(hitRight).toBe(true);
    expect(hitTop).toBe(true);
    expect(hitBottom).toBe(true);
  });
});
