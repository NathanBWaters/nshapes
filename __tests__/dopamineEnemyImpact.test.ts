/**
 * Act 1 -> Act 2 -> Act 3 Dopamine Max synchronization, universal weapon-specific
 * homing particle volleys, slot dominance, and HUD-safe enemy contact impact bursts.
 */
import { DopamineParticleEngine,ENEMY_IMPACT_MAX_RADIUS_PX,ENEMY_IMPACT_MAX_TTL_MS,HOMING_FLIGHT_MAX_MS,HOMING_FLIGHT_MIN_MS,HOMING_SCATTER_RATIO } from '@/fx/dopamineMax/particleEngine';
import { WEAPON_DOPAMINE_PROFILES } from '@/fx/dopamineMax/weaponProfiles';
import { type DopamineBurstPayload } from '@/fx/dopamineMax/types';
import { type Point,type Rect } from '@/fx/types';

import type { AnchorName } from '@/fx/types';
import { createMockCanvasContext } from './testUtils/mockPresets';
import { makeStubAnchors,mkCard } from './testUtils/audioFxTestHarness';

jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgTags());
jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconText());

/** The burst waits for the cards to land. */
const ACT1_EXPLOSION_DELAY_MS = 85;
const FOE_RECT: Rect = { x: 264, y: 54, w: 74, h: 74 };
const EXPECTED_FOE_CONTACT: Point = { x: FOE_RECT.x + FOE_RECT.w * 0.16, y: FOE_RECT.y + FOE_RECT.h * 0.46 };
const DEFAULT_RECTS: Partial<Record<AnchorName, Rect>> = {
  board: { x: 16, y: 200, w: 343, h: 420 }, foe: FOE_RECT, fighter: { x: 24, y: 54, w: 74, h: 74 },
  'slot:0': { x: 22, y: 212, w: 96, h: 96 }, 'slot:1': { x: 138, y: 212, w: 96, h: 96 },
  'slot:4': { x: 138, y: 322, w: 96, h: 96 }, 'slot:8': { x: 254, y: 432, w: 96, h: 96 },
};
const makeAnchors = (extra: Partial<Record<AnchorName, Rect>> = {}) => makeStubAnchors({ ...DEFAULT_RECTS, ...extra });
const sampleCard = (id: string) => mkCard(id, 'diamond', 'red', 2);

const makeBurst = (overrides: Partial<DopamineBurstPayload> = {}): DopamineBurstPayload => ({
  id: 'homing-test-1', profile: WEAPON_DOPAMINE_PROFILES['ice-block'], sourcePoint: { x: 110, y: 150 },
  slotRects: [DEFAULT_RECTS['slot:0']!, DEFAULT_RECTS['slot:4']!, DEFAULT_RECTS['slot:8']!],
  targetPoint: EXPECTED_FOE_CONTACT, boardRect: DEFAULT_RECTS.board!, step: 1, bigTier: 1, isLeadSet: false,
  isRainbow: false, delayMs: 0, explosionDelayMs: ACT1_EXPLOSION_DELAY_MS, homingTargetPoint: EXPECTED_FOE_CONTACT,
  homingCount: 8, seed: 20261206, ...overrides,
});

const expectDelayedHoming = (burst: DopamineBurstPayload, minCount = 6) => {
  expect(burst).toMatchObject({ explosionDelayMs: 85, homingTargetPoint: EXPECTED_FOE_CONTACT });
  expect(burst.homingCount).toBeGreaterThanOrEqual(minCount);
};

describe('Act 1 -> Act 2 -> Act 3 Dopamine Max Enemy Homing & Impact Bursts', () => {

  it('holds delayed explosionDelayMs bursts cleanly in pendingBursts before erupting Act 2 + Act 3', () => {
    const [engine, mock] = [new DopamineParticleEngine(), createMockCanvasContext()];
    engine.enqueue(makeBurst({ explosionDelayMs: 85, delayMs: 0 }));
    expect([engine.isIdle(), engine.getStats().pendingBursts, engine.getStats().particles, engine.getStats().signatures]).toEqual([false, 1, 0, 0]);
    engine.render(mock.ctx, 375, 700);
    expect([mock.calls.clearRect, mock.calls.stroke ?? 0]).toEqual([1, 0]);
    engine.step(70);
    expect([engine.getStats().pendingBursts, engine.getStats().particles]).toEqual([1, 0]);
    engine.step(20);
    expect([engine.getStats().pendingBursts, engine.getStats().signatures, engine.getHomingParticles().length, engine.getStats().particles > 8]).toEqual([0, 1, 8, true]);
  });

  it('executes 0..22% scatter anticipation -> curved Bezier homing -> compact HUD-safe enemy impact burst', () => {
    const engine = new DopamineParticleEngine();
    const profile = WEAPON_DOPAMINE_PROFILES['ice-block'];
    const slotRect = DEFAULT_RECTS['slot:4']!;
    const slotCenter = { x: slotRect.x + slotRect.w * 0.5, y: slotRect.y + slotRect.h * 0.5 };
    engine.enqueue(makeBurst({ profile, slotRects: [slotRect], explosionDelayMs: 0, seed: 777123 }));

    const initialHoming = engine.getHomingParticles();
    const allowedShapes = new Set([profile.particles.primary, profile.particles.secondary].filter(Boolean));
    expect([initialHoming.length, new Set(initialHoming.map(p => p.ttlMs)).size >= 4]).toEqual([8, true]);
    for (const hp of initialHoming) {
      expect(allowedShapes.has(hp.shape) && hp.ttlMs >= HOMING_FLIGHT_MIN_MS && hp.ttlMs <= HOMING_FLIGHT_MAX_MS && hp.homing?.scatterRatio === HOMING_SCATTER_RATIO).toBe(true);
    }

    const leadTtl = initialHoming[0].ttlMs;
    const scatterMs = Math.round(leadTtl * HOMING_SCATTER_RATIO);
    engine.step(scatterMs);
    const midScatter = engine.getHomingParticles();
    expect([midScatter.length, midScatter.filter(p => Math.hypot(p.x - slotCenter.x, p.y - slotCenter.y) >= 16).length >= 6, engine.getImpactRings().length, engine.getImpactParticles().length]).toEqual([8, true, 0, 0]);

    engine.step(leadTtl - scatterMs + 8);
    const rings = engine.getImpactRings();
    expect(rings).toHaveLength(1);
    expect(rings[0].x).toBeCloseTo(EXPECTED_FOE_CONTACT.x, 3);
    expect(rings[0].y).toBeCloseTo(EXPECTED_FOE_CONTACT.y, 3);
    expect(rings[0].primaryColor === profile.primaryColor && rings[0].maxRadius <= ENEMY_IMPACT_MAX_RADIUS_PX && rings[0].ttlMs <= ENEMY_IMPACT_MAX_TTL_MS).toBe(true);

    const impacts = engine.getImpactParticles();
    expect(impacts.length >= 6 && impacts.length <= 10).toBe(true);
    for (const ip of impacts) expect(allowedShapes.has(ip.shape) && ip.ttlMs <= ENEMY_IMPACT_MAX_TTL_MS && Math.hypot(ip.x - EXPECTED_FOE_CONTACT.x, ip.y - EXPECTED_FOE_CONTACT.y) <= 10).toBe(true);

    const mock = createMockCanvasContext();
    engine.step(20);
    expect(() => engine.render(mock.ctx, 375, 700)).not.toThrow();
    expect([mock.calls.save === mock.calls.restore, (mock.calls.quadraticCurveTo ?? 0) > 0]).toEqual([true, true]);
    expect(mock.strokeStyles).toEqual(expect.arrayContaining([profile.inkColor, profile.primaryColor]));
  });
});
