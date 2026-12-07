/**
 * Comprehensive unit & integration tests for Act 1 -> Act 2 -> Act 3 Dopamine Max
 * synchronization, universal weapon-specific homing particle volleys, and HUD-safe
 * enemy contact impact bursts.
 */
import React from 'react';
import { render } from '@testing-library/react-native';
import { ALL_ARMORY_WEAPON_IDS, armoryBaseWeapon } from '@/adventure/data/armory';
import { scriptFor } from '@/adventure/fx';
import type { Anchors } from '@/adventure/fx/anchors';
import {
  ACT1_EXPLOSION_DELAY_MS,
  buildDopamineBursts,
  DopamineMaxLayer,
  DopamineParticleEngine,
  ENEMY_IMPACT_MAX_RADIUS_PX,
  ENEMY_IMPACT_MAX_TTL_MS,
  foeContactEdgeOf,
  HOMING_FLIGHT_MAX_MS,
  HOMING_FLIGHT_MIN_MS,
  HOMING_SCATTER_RATIO,
  isFoeOrSourBeat,
  MAX_EFFECT_TTL_MS,
  MAX_LIVE_PARTICLES,
  weaponStampBeatsOf,
  WEAPON_DOPAMINE_PROFILES,
  type DopamineBurstPayload,
  type Point,
  type Rect,
  type WeaponVfxProfile,
} from '@/adventure/fx/dopamineMax';
import {
  dominantBeatForSlot,
  resolveSlotDominantBeats,
  slotRectKey,
} from '@/adventure/fx/dopamineMax/DopamineMaxLayer';
import type { AnchorName, Beat } from '@/adventure/fx/types';
import type { RunEvent, RunEventType } from '@/adventure/types';
import type { Card } from '@/types';

jest.mock('react-native-svg', () => ({
  __esModule: true,
  default: 'Svg',
  Svg: 'Svg',
  Circle: 'Circle',
  Ellipse: 'Ellipse',
  G: 'G',
  Path: 'Path',
  Polygon: 'Polygon',
  Polyline: 'Polyline',
  Line: 'Line',
  Rect: 'Rect',
  Defs: 'Defs',
  Pattern: 'Pattern',
  LinearGradient: 'LinearGradient',
  RadialGradient: 'RadialGradient',
  Stop: 'Stop',
}));

jest.mock('@/components/Icon', () => {
  const mockReact = require('react');
  const { Text: RNText } = require('react-native');
  return function MockIcon({ name }: { name: string }) {
    return mockReact.createElement(RNText, null, name);
  };
});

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

const FOE_RECT: Rect = { x: 264, y: 54, w: 74, h: 74 };
const EXPECTED_FOE_CONTACT: Point = {
  x: FOE_RECT.x + FOE_RECT.w * 0.16,
  y: FOE_RECT.y + FOE_RECT.h * 0.46,
};

const DEFAULT_RECTS: Partial<Record<AnchorName, Rect>> = {
  board: { x: 16, y: 200, w: 343, h: 420 },
  foe: FOE_RECT,
  fighter: { x: 24, y: 54, w: 74, h: 74 },
  'slot:0': { x: 22, y: 212, w: 96, h: 96 },
  'slot:1': { x: 138, y: 212, w: 96, h: 96 },
  'slot:4': { x: 138, y: 322, w: 96, h: 96 },
  'slot:8': { x: 254, y: 432, w: 96, h: 96 },
};

const makeAnchors = (extra: Partial<Record<AnchorName, Rect>> = {}): Anchors => {
  const merged = { ...DEFAULT_RECTS, ...extra };
  return {
    ref: () => () => {},
    rootRef: () => {},
    rect: name => merged[name] ?? null,
    measure: () => {},
    bump: () => {},
    onBump: () => () => {},
  };
};

const sampleCard = (id: string): Card => ({
  id,
  shape: 'diamond',
  color: 'red',
  number: 2,
  shading: 'solid',
  selected: false,
});

const beatsOf = (
  events: RunEvent[],
  weapons: readonly { id: string; name: string }[] = []
): Beat[] =>
  scriptFor(events, { weapons }).segments.flatMap(s => (s.kind === 'beats' ? s.beats : []));

function makeBurst(overrides: Partial<DopamineBurstPayload> = {}): DopamineBurstPayload {
  const profile: WeaponVfxProfile = WEAPON_DOPAMINE_PROFILES['ice-block'];
  return {
    id: 'homing-test-1',
    profile,
    sourcePoint: { x: 110, y: 150 },
    slotRects: [DEFAULT_RECTS['slot:0']!, DEFAULT_RECTS['slot:4']!, DEFAULT_RECTS['slot:8']!],
    targetPoint: EXPECTED_FOE_CONTACT,
    boardRect: DEFAULT_RECTS.board!,
    step: 1,
    bigTier: 1,
    isLeadSet: false,
    isRainbow: false,
    delayMs: 0,
    explosionDelayMs: ACT1_EXPLOSION_DELAY_MS,
    homingTargetPoint: EXPECTED_FOE_CONTACT,
    homingCount: 8,
    seed: 20261206,
    ...overrides,
  };
}

describe('Act 1 -> Act 2 -> Act 3 Dopamine Max Enemy Homing & Impact Bursts', () => {
  it('computes the exact HUD-safe foe contact edge and syncs explosionDelayMs = 85 on non-lead player weapon procs', () => {
    expect(foeContactEdgeOf(FOE_RECT)).toEqual(EXPECTED_FOE_CONTACT);
    expect(ACT1_EXPLOSION_DELAY_MS).toBe(85);

    const anchors = makeAnchors();
    const events: RunEvent[] = [
      // Lead Set throw -> explosionDelayMs = 0, still sends homing volley
      { id: 1, type: 'hit', amount: 18, slots: [0, 4, 8], cards: [sampleCard('c0'), sampleCard('c4'), sampleCard('c8')] },
      // Non-lead player weapon proc with icon -> explosionDelayMs = 85 + homing volley
      { id: 2, type: 'fire', amount: 0, slots: [4], source: 'weapon:flint-spark' },
      // Foe attack -> explosionDelayMs = 0 + NO homing volley
      { id: 3, type: 'foe_strike', text: 'Bite', amount: 1 },
    ];
    const beats = beatsOf(events, [{ id: 'flint-spark', name: 'Flint Spark' }]);
    const { bursts } = buildDopamineBursts(beats, anchors);

    expect(bursts).toHaveLength(3);
    const [leadBurst, fireBurst, foeBurst] = bursts;

    expect(leadBurst.isLeadSet).toBe(true);
    expect(leadBurst.explosionDelayMs).toBe(0);
    expect(leadBurst.homingTargetPoint).toEqual(EXPECTED_FOE_CONTACT);
    expect(leadBurst.homingCount).toBeGreaterThanOrEqual(6);

    expect(fireBurst.isLeadSet).toBe(false);
    expect(fireBurst.explosionDelayMs).toBe(85);
    expect(fireBurst.homingTargetPoint).toEqual(EXPECTED_FOE_CONTACT);
    expect(fireBurst.homingCount).toBeGreaterThanOrEqual(6);

    expect(foeBurst.explosionDelayMs).toBe(0);
    expect(foeBurst.homingTargetPoint).toBeNull();
    expect(foeBurst.homingCount).toBeUndefined();
  });

  it('holds delayed explosionDelayMs bursts cleanly in pendingBursts before erupting Act 2 + Act 3', () => {
    const engine = new DopamineParticleEngine();
    const mock = createMockCanvasContext();

    engine.enqueue(makeBurst({ explosionDelayMs: 85, delayMs: 0 }));

    // During Act 1 (0..84 ms), canvas stays unobstructed so WeaponIconStamp reads cleanly
    expect(engine.isIdle()).toBe(false);
    expect(engine.getStats().pendingBursts).toBe(1);
    expect(engine.getStats().particles).toBe(0);
    expect(engine.getStats().signatures).toBe(0);

    engine.render(mock.ctx, 375, 700);
    expect(mock.calls.clearRect).toBe(1);
    expect(mock.calls.stroke ?? 0).toBe(0);

    engine.step(70);
    expect(engine.getStats().pendingBursts).toBe(1);
    expect(engine.getStats().particles).toBe(0);

    // Crossing 85 ms triggers Act 2 explosion + Act 3 homing volley simultaneously
    engine.step(20);
    expect(engine.getStats().pendingBursts).toBe(0);
    expect(engine.getStats().signatures).toBe(1);
    expect(engine.getHomingParticles()).toHaveLength(8);
    expect(engine.getStats().particles).toBeGreaterThan(8);
  });

  it('executes 0..22% scatter anticipation -> curved Bezier homing -> compact HUD-safe enemy impact burst', () => {
    const engine = new DopamineParticleEngine();
    const profile = WEAPON_DOPAMINE_PROFILES['ice-block'];
    const slotRect = DEFAULT_RECTS['slot:4']!;
    const slotCenter = { x: slotRect.x + slotRect.w * 0.5, y: slotRect.y + slotRect.h * 0.5 };

    engine.enqueue(
      makeBurst({
        profile,
        slotRects: [slotRect],
        explosionDelayMs: 0,
        homingTargetPoint: EXPECTED_FOE_CONTACT,
        homingCount: 8,
        bigTier: 1,
        seed: 777123,
      })
    );

    const initialHoming = engine.getHomingParticles();
    expect(initialHoming).toHaveLength(8);

    // Verify staggered flight durations within 155..255 ms and weapon-specific shapes
    const allowedShapes = new Set([profile.particles.primary, profile.particles.secondary].filter(Boolean));
    for (const hp of initialHoming) {
      expect(allowedShapes.has(hp.shape)).toBe(true);
      expect(hp.ttlMs).toBeGreaterThanOrEqual(HOMING_FLIGHT_MIN_MS);
      expect(hp.ttlMs).toBeLessThanOrEqual(HOMING_FLIGHT_MAX_MS);
      expect(hp.homing?.scatterRatio).toBe(HOMING_SCATTER_RATIO);
    }
    expect(new Set(initialHoming.map(p => p.ttlMs)).size).toBeGreaterThanOrEqual(4);

    // Phase 1 (u ≈ 0.22): particles have scattered outward off the direct chord to target
    const leadTtl = initialHoming[0].ttlMs;
    const scatterStepMs = Math.round(leadTtl * HOMING_SCATTER_RATIO);
    engine.step(scatterStepMs);

    const midScatter = engine.getHomingParticles();
    expect(midScatter.length).toBe(8);
    const scatteredAway = midScatter.filter(
      p => Math.hypot(p.x - slotCenter.x, p.y - slotCenter.y) >= 16
    );
    expect(scatteredAway.length).toBeGreaterThanOrEqual(6);

    // Before arrival: no enemy impact ring yet
    expect(engine.getImpactRings()).toHaveLength(0);
    expect(engine.getImpactParticles()).toHaveLength(0);

    // Step across lead particle arrival (still well before slowest particle finishes)
    engine.step(leadTtl - scatterStepMs + 8);

    // Arrival automatically triggers compact HUD-safe radial weapon-specific impact burst!
    const rings = engine.getImpactRings();
    expect(rings).toHaveLength(1);
    expect(rings[0].x).toBeCloseTo(EXPECTED_FOE_CONTACT.x, 3);
    expect(rings[0].y).toBeCloseTo(EXPECTED_FOE_CONTACT.y, 3);
    expect(rings[0].primaryColor).toBe(profile.primaryColor);
    expect(rings[0].maxRadius).toBeLessThanOrEqual(ENEMY_IMPACT_MAX_RADIUS_PX);
    expect(rings[0].ttlMs).toBeLessThanOrEqual(ENEMY_IMPACT_MAX_TTL_MS);

    const impacts = engine.getImpactParticles();
    expect(impacts.length).toBeGreaterThanOrEqual(6);
    expect(impacts.length).toBeLessThanOrEqual(10);
    for (const ip of impacts) {
      expect(allowedShapes.has(ip.shape)).toBe(true);
      expect(ip.ttlMs).toBeLessThanOrEqual(ENEMY_IMPACT_MAX_TTL_MS);
      expect(Math.hypot(ip.x - EXPECTED_FOE_CONTACT.x, ip.y - EXPECTED_FOE_CONTACT.y)).toBeLessThanOrEqual(10);
    }

    // Renders homing trails + enemy impact ring + miniature impact particles cleanly onto Canvas2D
    const mock = createMockCanvasContext();
    engine.step(20);
    expect(() => engine.render(mock.ctx, 375, 700)).not.toThrow();
    expect(mock.calls.save).toBe(mock.calls.restore);
    expect(mock.calls.quadraticCurveTo ?? 0).toBeGreaterThan(0);
    expect(mock.strokeStyles).toContain(profile.inkColor);
    expect(mock.strokeStyles).toContain(profile.primaryColor);
  });

  it('sends weapon-specific homing volleys + enemy impacts for 0-damage utility/buff/fire/echo/link/coin/time AND tier-0 weapons', () => {
    const anchors = makeAnchors();
    const zeroAndLowDamageCases: { weaponId: string; event: RunEvent }[] = [
      { weaponId: 'flint-spark', event: { id: 101, type: 'fire', slots: [4], source: 'weapon:flint-spark' } },
      { weaponId: 'fortunes-favor', event: { id: 102, type: 'coins', amount: 8, source: 'weapon:fortunes-favor' } },
      { weaponId: 'time-drop', event: { id: 103, type: 'time_gain', amount: 4, source: 'weapon:time-drop' } },
      { weaponId: 'war-drum', event: { id: 104, type: 'empowered', amount: 4, source: 'weapon:war-drum' } },
      { weaponId: 'echo-stone', event: { id: 105, type: 'echo', slots: [0, 4], source: 'weapon:echo-stone' } },
      { weaponId: 'connector', event: { id: 106, type: 'link', slots: [0, 8], source: 'weapon:connector' } },
      { weaponId: 'mending-charm', event: { id: 107, type: 'heal', amount: 1, source: 'weapon:mending-charm' } },
      { weaponId: 'magnet', event: { id: 108, type: 'rule', text: 'Magnet!', slots: [4], source: 'weapon:magnet' } },
      { weaponId: 'mirror-shard', event: { id: 109, type: 'rule', text: 'Mirror!', amount: 4, source: 'weapon:mirror-shard' } },
      // Tier-0 low-damage hits (previously blocked by `beat.tier >= 1`)
      { weaponId: 'blast-powder', event: { id: 110, type: 'blast', amount: 6, slots: [4], source: 'weapon:blast-powder' } },
      { weaponId: 'glass-sword', event: { id: 111, type: 'hit', text: 'Glass Sword', amount: 7, slots: [4], source: 'weapon:glass-sword' } },
      { weaponId: 'pinata', event: { id: 112, type: 'pinata', slots: [8], source: 'weapon:pinata' } },
    ];

    for (const { weaponId, event } of zeroAndLowDamageCases) {
      const beats = beatsOf([event], [{ id: weaponId, name: weaponId }]);
      expect(beats).toHaveLength(1);
      const { bursts } = buildDopamineBursts(beats, anchors);
      expect(bursts).toHaveLength(1);

      const burst = bursts[0];
      const expectedProfile = WEAPON_DOPAMINE_PROFILES[weaponId];
      expect(burst.explosionDelayMs).toBe(85);
      expect(burst.homingTargetPoint).toEqual(EXPECTED_FOE_CONTACT);
      expect(burst.homingCount).toBeGreaterThanOrEqual(6);
      expect(burst.homingCount).toBeLessThanOrEqual(10);
      expect(burst.profile.particles.primary).toBe(expectedProfile.particles.primary);

      const engine = new DopamineParticleEngine();
      engine.enqueue(burst);
      // Step past 85ms Act 1 hold
      engine.step(90);
      const homing = engine.getHomingParticles();
      expect(homing.length).toBe(burst.homingCount);
      expect(homing.some(p => p.shape === expectedProfile.particles.primary)).toBe(true);

      // Step through arrival so impact burst triggers at enemy contact edge
      let sawImpactRing = false;
      let sawImpactParticles = false;
      for (let t = 0; t < 400; t += 20) {
        engine.step(20);
        if (engine.getImpactRings().length > 0) sawImpactRing = true;
        if (engine.getImpactParticles().length > 0) sawImpactParticles = true;
      }
      expect(sawImpactRing).toBe(true);
      expect(sawImpactParticles).toBe(true);
    }
  });

  it('triggers Act 3 weapon-specific homing volleys + enemy impact bursts for ALL Armory weapons', () => {
    expect(ALL_ARMORY_WEAPON_IDS.length).toBeGreaterThanOrEqual(60);
    const anchors = makeAnchors();

    for (let i = 0; i < ALL_ARMORY_WEAPON_IDS.length; i++) {
      const weaponId = ALL_ARMORY_WEAPON_IDS[i];
      const weaponDef = armoryBaseWeapon(weaponId);
      // Rust's sour penalty literally starts with "Rust" in SOUR_CALLS; its positive payoff is "Golden!"
      const positiveText = weaponId === 'rust' ? 'Golden!' : (weaponDef?.name ?? weaponId);
      const beats = beatsOf(
        [{ id: 500 + i, type: 'rule', text: positiveText, amount: 8, slots: [4], source: `weapon:${weaponId}` }],
        [{ id: weaponId, name: weaponDef?.name ?? weaponId }]
      );
      expect(beats).toHaveLength(1);

      const { bursts } = buildDopamineBursts(beats, anchors);
      expect(bursts).toHaveLength(1);

      const burst = bursts[0];
      expect(burst.explosionDelayMs).toBe(85);
      expect(burst.homingTargetPoint).toEqual(EXPECTED_FOE_CONTACT);
      expect(burst.homingCount).toBeGreaterThanOrEqual(6);

      const engine = new DopamineParticleEngine();
      const mock = createMockCanvasContext();
      engine.enqueue(burst);

      // Step past Act 1 hold (85 ms)
      engine.step(90);
      const homing = engine.getHomingParticles();
      expect(homing.length).toBeGreaterThanOrEqual(6);
      expect(homing[0].shape).toBe(burst.profile.particles.primary);

      // Step through flight -> enemy impact -> calm return
      let impacted = false;
      for (let elapsed = 0; elapsed < 1100; elapsed += 25) {
        engine.step(25);
        if (engine.getImpactRings().length > 0) {
          impacted = true;
          expect(engine.getImpactRings()[0].maxRadius).toBeLessThanOrEqual(ENEMY_IMPACT_MAX_RADIUS_PX);
          expect(engine.getImpactRings()[0].ttlMs).toBeLessThanOrEqual(ENEMY_IMPACT_MAX_TTL_MS);
        }
        if (elapsed === 125 || elapsed === 225) {
          expect(() => engine.render(mock.ctx, 375, 700)).not.toThrow();
        }
      }

      expect(impacted).toBe(true);
      expect(engine.isIdle()).toBe(true);
      expect(mock.calls.save).toBe(mock.calls.restore);
    }
  });

  it('sends homing volleys for fighter passive procs too', () => {
    const anchors = makeAnchors();
    const passiveEvents: RunEvent[] = [
      { id: 801, type: 'hot_streak_hit', amount: 2 },
      { id: 802, type: 'freeze' },
      { id: 803, type: 'redeal' },
      { id: 804, type: 'fetch', slots: [4] },
      { id: 805, type: 'tidal_counter', amount: 12 },
      { id: 806, type: 'nine_lives' },
      { id: 807, type: 'thick_hide' },
      { id: 808, type: 'cairn_shatter', slots: [0, 4] },
    ];
    const beats = beatsOf(passiveEvents);
    const { bursts } = buildDopamineBursts(beats, anchors);

    expect(bursts).toHaveLength(passiveEvents.length);
    for (const b of bursts) {
      expect(b.explosionDelayMs).toBe(85);
      expect(b.homingTargetPoint).toEqual(EXPECTED_FOE_CONTACT);
      expect(b.homingCount).toBeGreaterThanOrEqual(6);
    }
  });

  it('NEVER sends homing volleys or Act-1 delays for foe attacks or sour drawbacks', () => {
    const anchors = makeAnchors();
    const foeEventTypes: RunEventType[] = [
      'foe_strike',
      'hurt',
      'dud',
      'trap_placed',
      'trap_sprung',
      'shuffle',
      'face_down',
      'bomb',
      'triple',
      'card_removed',
      'attr_shift',
      'time_stolen',
      'inactivity',
      'felony_bust',
      'storm_backlash',
      'viper_overextend',
      'cairn_crumble',
      'ember_ash',
      'ladder_repeat',
      'shell_snap',
      'beat_miss',
      'parry_skipped',
    ];

    const events: RunEvent[] = foeEventTypes.map((type, idx) => ({
      id: 900 + idx,
      type,
      slots: [4],
      amount: 1,
    }));
    // Also include sour trick-weapon drawbacks (`beat.sour === true`)
    events.push(
      {
        id: 998,
        type: 'rule',
        text: 'Glass Sword shattered',
        amount: -1,
        slots: [4],
        source: 'weapon:glass-sword',
      },
      {
        id: 999,
        type: 'rule',
        text: 'Rust',
        amount: -1,
        slots: [4],
        source: 'weapon:rust',
      }
    );

    // Evaluate individually so FX_TIMING.maxSteps (14) never quiets later events in the batch
    const weapons = [
      { id: 'glass-sword', name: 'Glass Sword' },
      { id: 'rust', name: 'Rust' },
    ];
    for (const event of events) {
      const beats = beatsOf([event], weapons);
      expect(beats).toHaveLength(1);
      expect(isFoeOrSourBeat(beats[0])).toBe(true);

      const { bursts } = buildDopamineBursts(beats, anchors);
      expect(bursts).toHaveLength(1);

      const b = bursts[0];
      expect(b.explosionDelayMs).toBe(0);
      expect(b.homingTargetPoint).toBeNull();
      expect(b.homingCount).toBeUndefined();

      const engine = new DopamineParticleEngine();
      engine.enqueue(b);
      expect(engine.getHomingParticles()).toHaveLength(0);
      for (let t = 0; t < 400; t += 25) {
        engine.step(25);
        expect(engine.getHomingParticles()).toHaveLength(0);
        expect(engine.getImpactRings()).toHaveLength(0);
      }
    }
  });

  it('keeps homing simulations 100% deterministic, capped at MAX_LIVE_PARTICLES = 260, and calm-at-rest', () => {
    const engineA = new DopamineParticleEngine();
    const engineB = new DopamineParticleEngine();
    const burst = makeBurst({ seed: 42424242, explosionDelayMs: 85, homingCount: 9 });

    engineA.enqueue(burst);
    engineB.enqueue(burst);

    for (let f = 0; f < 16; f++) {
      engineA.step(20);
      engineB.step(20);
    }
    expect(engineA.getParticles()).toEqual(engineB.getParticles());
    expect(engineA.getImpactRings()).toEqual(engineB.getImpactRings());

    // Stress cap across 50 rapid bursts WITH homing volleys & arrival impacts
    const flood = new DopamineParticleEngine();
    for (let i = 0; i < 50; i++) {
      const weaponId = ALL_ARMORY_WEAPON_IDS[i % ALL_ARMORY_WEAPON_IDS.length];
      flood.enqueue(
        makeBurst({
          id: `flood-homing-${i}`,
          profile: WEAPON_DOPAMINE_PROFILES[weaponId],
          explosionDelayMs: i % 3 === 0 ? 85 : 0,
          homingCount: 9,
          seed: 30000 + i,
        })
      );
      flood.step(16);
      expect(flood.getParticles().length).toBeLessThanOrEqual(MAX_LIVE_PARTICLES);
    }

    // Step 1200 ms in 20 ms frames -> guaranteed Calm-at-Rest (0% CPU)
    for (let elapsed = 0; elapsed < 1200; elapsed += 20) {
      flood.step(20);
      expect(flood.getParticles().length).toBeLessThanOrEqual(MAX_LIVE_PARTICLES);
    }

    expect(flood.isIdle()).toBe(true);
    expect(flood.getParticles()).toHaveLength(0);
    expect(flood.getImpactRings()).toHaveLength(0);
    expect(flood.getStats()).toEqual({
      pendingBursts: 0,
      particles: 0,
      signatures: 0,
      tethers: 0,
      triads: 0,
      speedLines: 0,
      prismPulses: 0,
    });
    expect(MAX_EFFECT_TTL_MS).toBe(820);
  });

  it('exports weaponStampBeatsOf(beats, anchors) cleanly and deduplicates overlapping weapon stamps by highest damage', () => {
    const anchors = makeAnchors();
    const events: RunEvent[] = [
      // Lead Set (excluded from weaponStampBeatsOf, supplies fallback lead slots)
      { id: 1, type: 'hit', amount: 15, slots: [0, 4, 8], cards: [sampleCard('c0'), sampleCard('c4'), sampleCard('c8')] },
      // Breaking weapon on slot 4 (has 1 breaking ghost on slot 4, 1 non-ghost on slot 8; 18 dmg)
      { id: 2, type: 'blast', amount: 18, slots: [4, 8], cards: [sampleCard('g4'), null], source: 'weapon:blast-powder' },
      // Non-breaking utility weapon omitting slots (falls back to center lead slot 4; 0 dmg -> superseded by Blast Powder on slot 4)
      { id: 3, type: 'coins', amount: 10, source: 'weapon:fortunes-favor' },
      // Non-overlapping weapon on slot 0 (keeps its own slot!)
      { id: 4, type: 'heal', amount: 1, slots: [0], source: 'weapon:mending-charm' },
      // Foe attack (excluded)
      { id: 5, type: 'dud', slots: [1] },
    ];
    const beats = beatsOf(events, [
      { id: 'blast-powder', name: 'Blast Powder' },
      { id: 'fortunes-favor', name: "Fortune's Favor" },
      { id: 'mending-charm', name: 'Mending Charm' },
    ]);

    const stamps = weaponStampBeatsOf(beats, anchors);
    // Blast Powder wins slot 4 & slot 8 (deduplicating Fortune's Favor on slot 4); Mending Charm wins slot 0
    expect(stamps).toHaveLength(2);

    const [blastStamp, mendingStamp] = stamps;
    expect(blastStamp.weaponName).toBe('Blast Powder');
    expect(blastStamp.icon).toBe(WEAPON_DOPAMINE_PROFILES['blast-powder'].icon);
    expect(blastStamp.explosionDelayMs).toBe(85);
    expect(blastStamp.slotRects).toEqual([DEFAULT_RECTS['slot:4'], DEFAULT_RECTS['slot:8']]);
    expect(blastStamp.nonGhostSlotRects).toEqual([DEFAULT_RECTS['slot:8']]);

    expect(mendingStamp.weaponName).toBe('Mending Charm');
    expect(mendingStamp.icon).toBe(WEAPON_DOPAMINE_PROFILES['mending-charm'].icon);
    expect(mendingStamp.slotRects).toEqual([DEFAULT_RECTS['slot:0']]);

    // When Fortune's Favor fires without another weapon competing on slot 4, it falls back to center lead slot 4 cleanly
    const soloUtilityBeats = beatsOf(
      [
        { id: 10, type: 'hit', amount: 15, slots: [0, 4, 8], cards: [sampleCard('c0'), sampleCard('c4'), sampleCard('c8')] },
        { id: 11, type: 'coins', amount: 10, source: 'weapon:fortunes-favor' },
      ],
      [{ id: 'fortunes-favor', name: "Fortune's Favor" }]
    );
    const soloStamps = weaponStampBeatsOf(soloUtilityBeats, anchors);
    expect(soloStamps).toHaveLength(1);
    expect(soloStamps[0].weaponName).toBe("Fortune's Favor");
    expect(soloStamps[0].icon).toBe(WEAPON_DOPAMINE_PROFILES['fortunes-favor'].icon);
    expect(soloStamps[0].slotRects).toEqual([DEFAULT_RECTS['slot:4']]);
    expect(soloStamps[0].nonGhostSlotRects).toEqual([DEFAULT_RECTS['slot:4']]);
  });

  it('elects the highest-damage beat per card slot via dominantBeatForSlot and resolveSlotDominantBeats', () => {
    const anchors = makeAnchors();
    const events: RunEvent[] = [
      // Lead Set: 14 dmg across slots 0, 4, 8
      { id: 1, type: 'hit', amount: 14, slots: [0, 4, 8], cards: [sampleCard('c0'), sampleCard('c4'), sampleCard('c8')] },
      // Flint Spark burn hit: 8 dmg on slot 4
      { id: 2, type: 'hit', text: 'Flint Spark', amount: 8, slots: [4], source: 'weapon:flint-spark' },
      // Glass Sword: 1,200 dmg on slot 4 -> undisputed dominant beat on slot 4!
      { id: 3, type: 'hit', text: 'Glass Sword', amount: 1200, slots: [4], source: 'weapon:glass-sword' },
      // Foe attack on slot 4 must NEVER steal player card leadership
      { id: 4, type: 'dud', slots: [4], amount: 9999 },
    ];
    const beats = beatsOf(events, [
      { id: 'flint-spark', name: 'Flint Spark' },
      { id: 'glass-sword', name: 'Glass Sword' },
    ]);
    const [leadBeat, flintBeat, glassBeat] = beats;

    // Pure slot-index helper (`dominantBeatForSlot`)
    expect(dominantBeatForSlot(beats, 4)?.key).toBe(glassBeat.key);
    expect(dominantBeatForSlot(beats, 0)?.key).toBe(leadBeat.key);
    expect(dominantBeatForSlot(beats, 8)?.key).toBe(leadBeat.key);
    expect(dominantBeatForSlot(beats, 1)).toBeNull();

    // Anchor-resolved dominance (`resolveSlotDominantBeats`)
    const dominance = resolveSlotDominantBeats(beats, anchors);
    expect(dominance.dominantBeatKeyBySlotKey.get(slotRectKey(DEFAULT_RECTS['slot:4']!))).toBe(glassBeat.key);
    expect(dominance.dominantBeatKeyBySlotKey.get(slotRectKey(DEFAULT_RECTS['slot:0']!))).toBe(leadBeat.key);
    expect(dominance.dominantBeatKeyBySlotKey.get(slotRectKey(DEFAULT_RECTS['slot:8']!))).toBe(leadBeat.key);
    expect(dominance.dominantBeatKeys.has(glassBeat.key)).toBe(true);
    expect(dominance.dominantBeatKeys.has(leadBeat.key)).toBe(true);
    expect(dominance.dominantBeatKeys.has(flintBeat.key)).toBe(false);

    // `buildDopamineBursts` forwards `damage` & `isDominantOnSlot` accurately
    const { bursts } = buildDopamineBursts(beats, anchors);
    const leadBurst = bursts.find(b => b.id === leadBeat.key)!;
    const flintBurst = bursts.find(b => b.id === flintBeat.key)!;
    const glassBurst = bursts.find(b => b.id === glassBeat.key)!;
    expect(leadBurst.damage).toBe(14);
    expect(leadBurst.isDominantOnSlot).toBe(true); // owns slots 0 and 8
    expect(flintBurst.damage).toBe(8);
    expect(flintBurst.isDominantOnSlot).toBe(false); // superseded by Glass Sword on its only slot (4)
    expect(flintBurst.homingTargetPoint).toEqual(EXPECTED_FOE_CONTACT); // still sends homing volley!
    expect(glassBurst.damage).toBe(1200);
    expect(glassBurst.isDominantOnSlot).toBe(true); // undisputed leader on slot 4

    // Tie-breaking: equal damage prefers bespoke non-lead weapon over plain Lead Set
    const tiedBeats = beatsOf(
      [
        { id: 20, type: 'hit', amount: 25, slots: [4], cards: [sampleCard('t4')] },
        { id: 21, type: 'blast', amount: 25, slots: [4], source: 'weapon:blast-powder' },
      ],
      [{ id: 'blast-powder', name: 'Blast Powder' }]
    );
    expect(dominantBeatForSlot(tiedBeats, 4)?.key).toBe(tiedBeats[1].key);
  });

  it('mounts dopamine-icon-top-layer ABOVE DopamineCanvas for BOTH breaking ghost and non-ghost slots and deduplicates competing slot icons', () => {
    const anchors = makeAnchors();
    const events: RunEvent[] = [
      // Breaking Ghost on slot 4 + non-ghost on slot 8 (Blast Powder 18 dmg)
      { id: 1, type: 'blast', amount: 18, slots: [4, 8], cards: [sampleCard('g4'), null], source: 'weapon:blast-powder' },
      // Higher-damage weapon competing on slot 4 (Glass Sword 1,200 dmg beats Blast Powder on slot 4!)
      { id: 2, type: 'hit', text: 'Glass Sword', amount: 1200, slots: [4], cards: [sampleCard('g4b')], source: 'weapon:glass-sword' },
      // Lower-damage weapon competing on slot 4 (Flint Spark 8 dmg -> deduplicated out)
      { id: 3, type: 'fire', amount: 8, slots: [4], source: 'weapon:flint-spark' },
    ];
    const beats = beatsOf(events, [
      { id: 'blast-powder', name: 'Blast Powder' },
      { id: 'glass-sword', name: 'Glass Sword' },
      { id: 'flint-spark', name: 'Flint Spark' },
    ]);

    const view = render(
      React.createElement(DopamineMaxLayer, {
        beats,
        anchors,
        width: 375,
        height: 700,
        active: true,
        reduced: false,
      })
    );

    const canvasNode = view.getByTestId('dopamine-max-canvas');
    const iconTopLayer = view.getByTestId('dopamine-icon-top-layer');

    // `dopamine-icon-top-layer` is mounted AFTER (above) `DopamineCanvas` with zIndex: 26
    const tree = view.toJSON();
    expect(tree && !Array.isArray(tree)).toBe(true);
    const hostChildren =
      tree && !Array.isArray(tree) && Array.isArray(tree.children) ? tree.children : [];
    const childTestIds: (string | undefined)[] = [];
    for (const child of hostChildren) {
      if (typeof child !== 'string') {
        childTestIds.push(child.props.testID as string | undefined);
      }
    }
    expect(childTestIds.indexOf('dopamine-max-canvas')).toBeGreaterThanOrEqual(0);
    expect(childTestIds.indexOf('dopamine-icon-top-layer')).toBeGreaterThan(
      childTestIds.indexOf('dopamine-max-canvas')
    );
    expect(canvasNode).toBeTruthy();
    expect(iconTopLayer.props.style).toMatchObject({ zIndex: 26 });

    // Exactly 2 stamps rendered inside top overlay using the weapons' real <WeaponArtwork> SVGs:
    // - slot 4 (breaking Ghost slot!) -> Glass Sword (1,200 dmg winner over Blast Powder & Flint Spark)
    // - slot 8 (non-ghost slot!) -> Blast Powder
    const stamps = view.getAllByTestId('dopamine-weapon-icon-stamp');
    expect(stamps).toHaveLength(2);
    expect(view.getAllByTestId('dopamine-weapon-icon-stamp-weapon-artwork')).toHaveLength(2);
    expect(view.getByLabelText('Glass Sword')).toBeTruthy();
    expect(view.getByLabelText('Blast Powder')).toBeTruthy();
    expect(view.queryByLabelText('Flint Spark')).toBeNull();
  });

  it('renders native/Jest homing impact bursts for 0-damage weapons and omits them for foe moves', () => {
    const anchors = makeAnchors();
    const playerBeats = beatsOf(
      [
        { id: 1, type: 'coins', amount: 12, slots: [4], source: 'weapon:fortunes-favor' },
        { id: 2, type: 'fire', slots: [8], source: 'weapon:flint-spark' },
      ],
      [
        { id: 'fortunes-favor', name: "Fortune's Favor" },
        { id: 'flint-spark', name: 'Flint Spark' },
      ]
    );

    const playerView = render(
      React.createElement(DopamineMaxLayer, {
        beats: playerBeats,
        anchors,
        width: 375,
        height: 700,
        active: true,
        reduced: false,
      })
    );
    expect(playerView.getAllByTestId('dopamine-native-homing-impact')).toHaveLength(2);
    expect(playerView.getAllByTestId('dopamine-weapon-icon-stamp')).toHaveLength(2);

    const foeBeats = beatsOf([
      { id: 3, type: 'foe_strike', text: 'Claw', amount: 1 },
      { id: 4, type: 'dud', slots: [4] },
    ]);

    const foeView = render(
      React.createElement(DopamineMaxLayer, {
        beats: foeBeats,
        anchors,
        width: 375,
        height: 700,
        active: true,
        reduced: false,
      })
    );
    expect(foeView.queryByTestId('dopamine-native-homing-impact')).toBeNull();
    expect(foeView.queryByTestId('dopamine-weapon-icon-stamp')).toBeNull();
  });

  it('keeps flat sibling keys for WeaponIconStamp so pruning earlier beats never remounts surviving stamps', () => {
    const anchors = makeAnchors();
    const beats = beatsOf(
      [
        { id: 1, type: 'coins', amount: 12, slots: [0, 4], source: 'weapon:fortunes-favor' },
        { id: 2, type: 'heal', amount: 2, slots: [8], source: 'weapon:mending-charm' },
      ],
      [
        { id: 'fortunes-favor', name: "Fortune's Favor" },
        { id: 'mending-charm', name: 'Mending Charm' },
      ]
    );

    const view = render(
      React.createElement(DopamineMaxLayer, {
        beats,
        anchors,
        width: 375,
        height: 700,
        active: true,
        reduced: false,
      })
    );
    const beforeStamps = view.getAllByTestId('dopamine-weapon-icon-stamp');
    expect(beforeStamps).toHaveLength(3);
    const mendingNodeBefore = beforeStamps[2];

    // Prune the first beat (simulating useFightFx retiring an earlier cascade step)
    view.rerender(
      React.createElement(DopamineMaxLayer, {
        beats: [beats[1]],
        anchors,
        width: 375,
        height: 700,
        active: true,
        reduced: false,
      })
    );
    const afterStamps = view.getAllByTestId('dopamine-weapon-icon-stamp');
    expect(afterStamps).toHaveLength(1);
    // Flat sibling keys keep the exact mounted Fiber instance intact (zero zombie replay)
    expect(afterStamps[0]).toBe(mendingNodeBefore);
  });

  it('never retroactively mounts a late weapon stamp on a slot vacated when an earlier higher-damage beat expires', () => {
    const anchors = makeAnchors();
    const beats = beatsOf(
      [
        // Higher-damage Blast Powder (24 dmg) owns slot 4 initially
        { id: 1, type: 'blast', amount: 24, slots: [4], source: 'weapon:blast-powder' },
        // Lower-damage Prismatic Ray (22 dmg) shares slot 4 + owns slot 8
        { id: 2, type: 'laser', amount: 22, slots: [4, 8], source: 'weapon:prismatic-ray' },
      ],
      [
        { id: 'blast-powder', name: 'Blast Powder' },
        { id: 'prismatic-ray', name: 'Prismatic Ray' },
      ]
    );

    const view = render(
      React.createElement(DopamineMaxLayer, {
        beats,
        anchors,
        width: 375,
        height: 700,
        active: true,
        reduced: false,
      })
    );
    // Initial: slot 4 = Blast Powder, slot 8 = Prismatic Ray
    expect(view.getAllByTestId('dopamine-weapon-icon-stamp')).toHaveLength(2);
    expect(view.getAllByLabelText('Prismatic Ray')).toHaveLength(1);

    // Blast Powder expires from `beats` while Prismatic Ray lingers for a few frames:
    // Prismatic Ray must keep ONLY its originally owned slot 8 — never spawning a late ghost stamp on slot 4!
    view.rerender(
      React.createElement(DopamineMaxLayer, {
        beats: [beats[1]],
        anchors,
        width: 375,
        height: 700,
        active: true,
        reduced: false,
      })
    );
    expect(view.getAllByTestId('dopamine-weapon-icon-stamp')).toHaveLength(1);
    expect(view.getAllByLabelText('Prismatic Ray')).toHaveLength(1);
  });
});
