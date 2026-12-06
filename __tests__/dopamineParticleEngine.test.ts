import {
  BOARD_SIGNATURES,
  createSeededRng,
  DopamineParticleEngine,
  MAX_EFFECT_TTL_MS,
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
  it('exposes the exact catalog cardinalities (24 shapes, 18 signatures, 16 destructions, 6 tethers)', () => {
    expect(PARTICLE_SHAPES).toHaveLength(24);
    expect(new Set(PARTICLE_SHAPES).size).toBe(24);
    expect(BOARD_SIGNATURES).toHaveLength(18);
    expect(new Set(BOARD_SIGNATURES).size).toBe(18);
    expect(CARD_DESTRUCTION_STYLES).toHaveLength(16);
    expect(TETHER_STYLES).toHaveLength(6);
    expect(MAX_LIVE_PARTICLES).toBe(260);
    expect(MAX_EFFECT_TTL_MS).toBeLessThanOrEqual(820);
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

  it('spawns and renders all 24 ParticleShapes with dark-ink anti-haze outlines without throwing', () => {
    for (let i = 0; i < PARTICLE_SHAPES.length; i++) {
      const shape: ParticleShape = PARTICLE_SHAPES[i];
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

      expect(engine.getParticles().length).toBeGreaterThan(0);
      expect(engine.getParticles().every(p => p.shape === shape)).toBe(true);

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
});
