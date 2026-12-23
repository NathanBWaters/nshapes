/**
 * Act 1 -> Act 2 -> Act 3 Dopamine Max synchronization, universal weapon-specific
 * homing particle volleys, slot dominance, and HUD-safe enemy contact impact bursts.
 */
import React from 'react';
import { render } from '@testing-library/react-native';
import { ALL_ARMORY_WEAPON_IDS, armoryBaseWeapon } from '@/adventure/data/armory';
import { scriptFor } from '@/adventure/fx';
import {
  ACT1_EXPLOSION_DELAY_MS, buildDopamineBursts, DopamineMaxLayer, DopamineParticleEngine,
  ENEMY_IMPACT_MAX_RADIUS_PX, ENEMY_IMPACT_MAX_TTL_MS, foeContactEdgeOf, HOMING_FLIGHT_MAX_MS,
  HOMING_FLIGHT_MIN_MS, HOMING_SCATTER_RATIO, isFoeOrSourBeat, MAX_EFFECT_TTL_MS, MAX_LIVE_PARTICLES,
  weaponStampBeatsOf, WEAPON_DOPAMINE_PROFILES, type DopamineBurstPayload, type Point, type Rect,
} from '@/adventure/fx/dopamineMax';
import { dominantBeatForSlot, resolveSlotDominantBeats, slotRectKey } from '@/adventure/fx/dopamineMax/DopamineMaxLayer';
import { BLAST_POP } from '@/utils/motion';
import type { AnchorName, Beat } from '@/adventure/fx/types';
import type { RunEvent, RunEventType } from '@/adventure/types';
import { createMockCanvasContext } from './testUtils/mockPresets';
import { makeStubAnchors, mkCard } from './testUtils/audioFxTestHarness';

jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgTags());
jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconText());

const FOE_RECT: Rect = { x: 264, y: 54, w: 74, h: 74 };
const EXPECTED_FOE_CONTACT: Point = { x: FOE_RECT.x + FOE_RECT.w * 0.16, y: FOE_RECT.y + FOE_RECT.h * 0.46 };
const DEFAULT_RECTS: Partial<Record<AnchorName, Rect>> = {
  board: { x: 16, y: 200, w: 343, h: 420 }, foe: FOE_RECT, fighter: { x: 24, y: 54, w: 74, h: 74 },
  'slot:0': { x: 22, y: 212, w: 96, h: 96 }, 'slot:1': { x: 138, y: 212, w: 96, h: 96 },
  'slot:4': { x: 138, y: 322, w: 96, h: 96 }, 'slot:8': { x: 254, y: 432, w: 96, h: 96 },
};
const makeAnchors = (extra: Partial<Record<AnchorName, Rect>> = {}) => makeStubAnchors({ ...DEFAULT_RECTS, ...extra });
const sampleCard = (id: string) => mkCard(id, 'diamond', 'red', 2);
const beatsOf = (events: RunEvent[], weapons: readonly { id: string; name: string }[] = []): Beat[] =>
  scriptFor(events, { weapons }).segments.flatMap(s => (s.kind === 'beats' ? s.beats : []));
const layerEl = (beats: Beat[], anchors = makeAnchors()) =>
  React.createElement(DopamineMaxLayer, { beats, anchors, width: 375, height: 700, active: true, reduced: false });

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
  it('computes the exact HUD-safe foe contact edge and syncs explosionDelayMs = 85 on non-lead player weapon procs', () => {
    expect([foeContactEdgeOf(FOE_RECT), ACT1_EXPLOSION_DELAY_MS]).toEqual([EXPECTED_FOE_CONTACT, 85]);
    const events: RunEvent[] = [
      { id: 1, type: 'hit', amount: 18, slots: [0, 4, 8], cards: [sampleCard('c0'), sampleCard('c4'), sampleCard('c8')] },
      { id: 2, type: 'fire', amount: 0, slots: [4], source: 'weapon:flint-spark' },
      { id: 3, type: 'foe_strike', text: 'Bite', amount: 1 },
    ];
    const { bursts } = buildDopamineBursts(beatsOf(events, [{ id: 'flint-spark', name: 'Flint Spark' }]), makeAnchors());
    expect(bursts).toHaveLength(3);
    const [lead, fire, foe] = bursts;
    expect(lead).toMatchObject({ isLeadSet: true, explosionDelayMs: 0, homingTargetPoint: EXPECTED_FOE_CONTACT });
    expect(lead.homingCount).toBeGreaterThanOrEqual(6);
    expect(fire).toMatchObject({ isLeadSet: false });
    expectDelayedHoming(fire);
    expect(foe).toMatchObject({ explosionDelayMs: 0, homingTargetPoint: null, homingCount: undefined });
  });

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

  it('sends weapon-specific homing volleys + enemy impacts for 0-damage utility/buff/fire/echo/link/coin/time AND tier-0 weapons', () => {
    const anchors = makeAnchors();
    const cases: [string, Omit<RunEvent, 'id' | 'source'>][] = [
      ['flint-spark', { type: 'fire', slots: [4] }], ['fortunes-favor', { type: 'coins', amount: 8 }],
      ['time-drop', { type: 'time_gain', amount: 4 }], ['war-drum', { type: 'empowered', amount: 4 }],
      ['echo-stone', { type: 'echo', slots: [0, 4] }], ['connector', { type: 'link', slots: [0, 8] }],
      ['mending-charm', { type: 'heal', amount: 1 }], ['magnet', { type: 'rule', text: 'Magnet!', slots: [4] }],
      ['mirror-shard', { type: 'rule', text: 'Mirror!', amount: 4 }], ['blast-powder', { type: 'blast', amount: 6, slots: [4] }],
      ['glass-sword', { type: 'hit', text: 'Glass Sword', amount: 7, slots: [4] }], ['pinata', { type: 'pinata', slots: [8] }],
    ];
    cases.forEach(([weaponId, evSpec], idx) => {
      const beats = beatsOf([{ id: 101 + idx, source: `weapon:${weaponId}`, ...evSpec }], [{ id: weaponId, name: weaponId }]);
      const { bursts } = buildDopamineBursts(beats, anchors);
      expect([beats.length, bursts.length]).toEqual([1, 1]);
      const [burst, expected] = [bursts[0], WEAPON_DOPAMINE_PROFILES[weaponId]];
      expectDelayedHoming(burst);
      expect(burst.homingCount! <= 10 && burst.profile.particles.primary === expected.particles.primary).toBe(true);

      const engine = new DopamineParticleEngine();
      engine.enqueue(burst); engine.step(90);
      const homing = engine.getHomingParticles();
      expect(homing.length === burst.homingCount && homing.some(p => p.shape === expected.particles.primary)).toBe(true);
      let [sawRing, sawPart] = [false, false];
      for (let t = 0; t < 400; t += 20) {
        engine.step(20);
        if (engine.getImpactRings().length > 0) sawRing = true;
        if (engine.getImpactParticles().length > 0) sawPart = true;
      }
      expect([sawRing, sawPart]).toEqual([true, true]);
    });
  });

  it('triggers Act 3 weapon-specific homing volleys + enemy impact bursts for ALL Armory weapons', () => {
    expect(ALL_ARMORY_WEAPON_IDS.length).toBeGreaterThanOrEqual(56);
    const anchors = makeAnchors();
    ALL_ARMORY_WEAPON_IDS.forEach((weaponId, i) => {
      const def = armoryBaseWeapon(weaponId);
      const beats = beatsOf([{ id: 500 + i, type: 'rule', text: weaponId === 'rust' ? 'Golden!' : (def?.name ?? weaponId), amount: 8, slots: [4], source: `weapon:${weaponId}` }], [{ id: weaponId, name: def?.name ?? weaponId }]);
      const { bursts } = buildDopamineBursts(beats, anchors);
      expect([beats.length, bursts.length]).toEqual([1, 1]);
      const burst = bursts[0];
      expectDelayedHoming(burst);

      const [engine, mock] = [new DopamineParticleEngine(), createMockCanvasContext()];
      engine.enqueue(burst); engine.step(90);
      const homing = engine.getHomingParticles();
      expect(homing.length >= 6 && homing[0].shape === burst.profile.particles.primary).toBe(true);

      let impacted = false;
      for (let elapsed = 0; elapsed < 1100; elapsed += 25) {
        engine.step(25);
        if (engine.getImpactRings().length > 0) {
          impacted = true;
          expect(engine.getImpactRings()[0].maxRadius <= ENEMY_IMPACT_MAX_RADIUS_PX && engine.getImpactRings()[0].ttlMs <= ENEMY_IMPACT_MAX_TTL_MS).toBe(true);
        }
        if (elapsed === 125 || elapsed === 225) expect(() => engine.render(mock.ctx, 375, 700)).not.toThrow();
      }
      expect([impacted, engine.isIdle(), mock.calls.save === mock.calls.restore]).toEqual([true, true, true]);
    });
  });

  it('sends homing volleys for fighter passive procs too', () => {
    const passiveEvents: RunEvent[] = [
      { id: 801, type: 'hot_streak_hit', amount: 2 }, { id: 802, type: 'freeze' }, { id: 803, type: 'redeal' }, { id: 804, type: 'fetch', slots: [4] },
      { id: 805, type: 'tidal_counter', amount: 12 }, { id: 806, type: 'nine_lives' }, { id: 807, type: 'thick_hide' }, { id: 808, type: 'cairn_shatter', slots: [0, 4] },
    ];
    const { bursts } = buildDopamineBursts(beatsOf(passiveEvents), makeAnchors());
    // 7 standard passive bursts + 2 staggered domino sub-bursts for 2-slot cairn_shatter
    expect(bursts).toHaveLength(passiveEvents.length + 1);
    for (const b of bursts) {
      if (b.id.includes(':pop:')) {
        expect(b).toMatchObject({ explosionDelayMs: BLAST_POP.burstLeadMs, homingTargetPoint: EXPECTED_FOE_CONTACT });
        expect(b.homingCount).toBeGreaterThanOrEqual(1);
      } else {
        expectDelayedHoming(b);
      }
    }
  });

  it('NEVER sends homing volleys or Act-1 delays for foe attacks or sour drawbacks', () => {
    const anchors = makeAnchors();
    const foeTypes: RunEventType[] = [
      'foe_strike', 'hurt', 'dud', 'trap_placed', 'trap_sprung', 'shuffle', 'face_down', 'bomb', 'triple', 'card_removed',
      'attr_shift', 'time_stolen', 'inactivity', 'felony_bust', 'storm_backlash', 'viper_overextend', 'cairn_crumble',
      'ember_ash', 'ladder_repeat', 'shell_snap', 'beat_miss', 'parry_skipped',
    ];
    const events: RunEvent[] = [
      ...foeTypes.map((type, idx) => ({ id: 900 + idx, type, slots: [4], amount: 1 })),
      { id: 998, type: 'rule', text: 'Glass Sword shattered', amount: -1, slots: [4], source: 'weapon:glass-sword' },
      { id: 999, type: 'rule', text: 'Rust', amount: -1, slots: [4], source: 'weapon:rust' },
    ];
    const weapons = [{ id: 'glass-sword', name: 'Glass Sword' }, { id: 'rust', name: 'Rust' }];
    for (const event of events) {
      const beats = beatsOf([event], weapons);
      const { bursts } = buildDopamineBursts(beats, anchors);
      expect([beats.length, isFoeOrSourBeat(beats[0]), bursts.length]).toEqual([1, true, 1]);
      expect(bursts[0]).toMatchObject({ explosionDelayMs: 0, homingTargetPoint: null, homingCount: undefined });
      const engine = new DopamineParticleEngine();
      engine.enqueue(bursts[0]);
      expect(engine.getHomingParticles()).toHaveLength(0);
      for (let t = 0; t < 400; t += 25) { engine.step(25); expect([engine.getHomingParticles().length, engine.getImpactRings().length]).toEqual([0, 0]); }
    }
  });

  it('keeps homing simulations 100% deterministic, capped at MAX_LIVE_PARTICLES = 260, and calm-at-rest', () => {
    const [engineA, engineB] = [new DopamineParticleEngine(), new DopamineParticleEngine()];
    const burst = makeBurst({ seed: 42424242, explosionDelayMs: 85, homingCount: 9 });
    engineA.enqueue(burst); engineB.enqueue(burst);
    for (let f = 0; f < 16; f++) { engineA.step(20); engineB.step(20); }
    expect([engineA.getParticles(), engineA.getImpactRings()]).toEqual([engineB.getParticles(), engineB.getImpactRings()]);

    const flood = new DopamineParticleEngine();
    for (let i = 0; i < 50; i++) {
      flood.enqueue(makeBurst({ id: `flood-homing-${i}`, profile: WEAPON_DOPAMINE_PROFILES[ALL_ARMORY_WEAPON_IDS[i % ALL_ARMORY_WEAPON_IDS.length]], explosionDelayMs: i % 3 === 0 ? 85 : 0, homingCount: 9, seed: 30000 + i }));
      flood.step(16);
      expect(flood.getParticles().length).toBeLessThanOrEqual(MAX_LIVE_PARTICLES);
    }
    for (let elapsed = 0; elapsed < 1200; elapsed += 20) { flood.step(20); expect(flood.getParticles().length).toBeLessThanOrEqual(MAX_LIVE_PARTICLES); }
    expect([flood.isIdle(), flood.getParticles().length, flood.getImpactRings().length, MAX_EFFECT_TTL_MS]).toEqual([true, 0, 0, 820]);
    expect(flood.getStats()).toEqual({ pendingBursts: 0, particles: 0, signatures: 0, tethers: 0, triads: 0, speedLines: 0, prismPulses: 0 });
  });

  it('exports weaponStampBeatsOf(beats, anchors) cleanly and deduplicates overlapping weapon stamps by highest damage', () => {
    const anchors = makeAnchors();
    const stamps = weaponStampBeatsOf(beatsOf([
      { id: 1, type: 'hit', amount: 15, slots: [0, 4, 8], cards: [sampleCard('c0'), sampleCard('c4'), sampleCard('c8')] },
      { id: 2, type: 'blast', amount: 18, slots: [4, 8], cards: [sampleCard('g4'), null], source: 'weapon:blast-powder' },
      { id: 3, type: 'coins', amount: 10, source: 'weapon:fortunes-favor' },
      { id: 4, type: 'heal', amount: 1, slots: [0], source: 'weapon:mending-charm' },
      { id: 5, type: 'dud', slots: [1] },
    ], [{ id: 'blast-powder', name: 'Blast Powder' }, { id: 'fortunes-favor', name: "Fortune's Favor" }, { id: 'mending-charm', name: 'Mending Charm' }]), anchors);
    expect(stamps).toHaveLength(2);
    expect(stamps[0]).toMatchObject({ weaponName: 'Blast Powder', icon: WEAPON_DOPAMINE_PROFILES['blast-powder'].icon, explosionDelayMs: BLAST_POP.burstLeadMs, slotRects: [DEFAULT_RECTS['slot:4'], DEFAULT_RECTS['slot:8']], nonGhostSlotRects: [DEFAULT_RECTS['slot:8']] });
    expect(stamps[1]).toMatchObject({ weaponName: 'Mending Charm', icon: WEAPON_DOPAMINE_PROFILES['mending-charm'].icon, slotRects: [DEFAULT_RECTS['slot:0']] });

    const soloStamps = weaponStampBeatsOf(beatsOf([
      { id: 10, type: 'hit', amount: 15, slots: [0, 4, 8], cards: [sampleCard('c0'), sampleCard('c4'), sampleCard('c8')] },
      { id: 11, type: 'coins', amount: 10, source: 'weapon:fortunes-favor' },
    ], [{ id: 'fortunes-favor', name: "Fortune's Favor" }]), anchors);
    expect(soloStamps).toHaveLength(1);
    expect(soloStamps[0]).toMatchObject({ weaponName: "Fortune's Favor", icon: WEAPON_DOPAMINE_PROFILES['fortunes-favor'].icon, slotRects: [DEFAULT_RECTS['slot:4']], nonGhostSlotRects: [DEFAULT_RECTS['slot:4']] });
  });

  it('elects the highest-damage beat per card slot via dominantBeatForSlot and resolveSlotDominantBeats', () => {
    const anchors = makeAnchors();
    const beats = beatsOf([
      { id: 1, type: 'hit', amount: 14, slots: [0, 4, 8], cards: [sampleCard('c0'), sampleCard('c4'), sampleCard('c8')] },
      { id: 2, type: 'hit', text: 'Flint Spark', amount: 8, slots: [4], source: 'weapon:flint-spark' },
      { id: 3, type: 'hit', text: 'Glass Sword', amount: 1200, slots: [4], source: 'weapon:glass-sword' },
      { id: 4, type: 'dud', slots: [4], amount: 9999 },
    ], [{ id: 'flint-spark', name: 'Flint Spark' }, { id: 'glass-sword', name: 'Glass Sword' }]);
    const [leadBeat, flintBeat, glassBeat] = beats;
    expect([4, 0, 8, 1].map(s => dominantBeatForSlot(beats, s)?.key ?? null)).toEqual([glassBeat.key, leadBeat.key, leadBeat.key, null]);

    const dom = resolveSlotDominantBeats(beats, anchors);
    expect([
      dom.dominantBeatKeyBySlotKey.get(slotRectKey(DEFAULT_RECTS['slot:4']!)),
      dom.dominantBeatKeyBySlotKey.get(slotRectKey(DEFAULT_RECTS['slot:0']!)),
      dom.dominantBeatKeyBySlotKey.get(slotRectKey(DEFAULT_RECTS['slot:8']!)),
      dom.dominantBeatKeys.has(glassBeat.key), dom.dominantBeatKeys.has(leadBeat.key), dom.dominantBeatKeys.has(flintBeat.key),
    ]).toEqual([glassBeat.key, leadBeat.key, leadBeat.key, true, true, false]);

    const { bursts } = buildDopamineBursts(beats, anchors);
    expect(bursts.find(b => b.id === leadBeat.key)).toMatchObject({ damage: 14, isDominantOnSlot: true });
    expect(bursts.find(b => b.id === flintBeat.key)).toMatchObject({ damage: 8, isDominantOnSlot: false, homingTargetPoint: EXPECTED_FOE_CONTACT });
    expect(bursts.find(b => b.id === glassBeat.key)).toMatchObject({ damage: 1200, isDominantOnSlot: true });

    const tiedBeats = beatsOf([{ id: 20, type: 'hit', amount: 25, slots: [4], cards: [sampleCard('t4')] }, { id: 21, type: 'blast', amount: 25, slots: [4], source: 'weapon:blast-powder' }], [{ id: 'blast-powder', name: 'Blast Powder' }]);
    expect(dominantBeatForSlot(tiedBeats, 4)?.key).toBe(tiedBeats[1].key);
  });

  it('mounts dopamine-icon-top-layer ABOVE DopamineCanvas for BOTH breaking ghost and non-ghost slots and deduplicates competing slot icons', () => {
    const view = render(layerEl(beatsOf([
      { id: 1, type: 'blast', amount: 18, slots: [4, 8], cards: [sampleCard('g4'), null], source: 'weapon:blast-powder' },
      { id: 2, type: 'hit', text: 'Glass Sword', amount: 1200, slots: [4], cards: [sampleCard('g4b')], source: 'weapon:glass-sword' },
      { id: 3, type: 'fire', amount: 8, slots: [4], source: 'weapon:flint-spark' },
    ], [{ id: 'blast-powder', name: 'Blast Powder' }, { id: 'glass-sword', name: 'Glass Sword' }, { id: 'flint-spark', name: 'Flint Spark' }])));
    const tree = view.toJSON();
    const childIds = (tree && !Array.isArray(tree) && Array.isArray(tree.children) ? tree.children : []).filter((c: unknown) => typeof c !== 'string').map((c: unknown) => (c as { props: { testID?: string } }).props.testID);
    expect(childIds.indexOf('dopamine-max-canvas') >= 0 && childIds.indexOf('dopamine-icon-top-layer') > childIds.indexOf('dopamine-max-canvas')).toBe(true);
    expect(view.getByTestId('dopamine-icon-top-layer').props.style).toMatchObject({ zIndex: 26 });
    expect([
      Boolean(view.getByTestId('dopamine-max-canvas')),
      view.getAllByTestId('dopamine-weapon-icon-stamp').length, view.getAllByTestId('dopamine-weapon-icon-stamp-weapon-artwork').length,
      Boolean(view.getByLabelText('Glass Sword')), Boolean(view.getByLabelText('Blast Powder')), view.queryByLabelText('Flint Spark'),
    ]).toEqual([true, 2, 2, true, true, null]);
  });

  it('renders native/Jest homing impact bursts for 0-damage weapons and omits them for foe moves', () => {
    const playerView = render(layerEl(beatsOf([
      { id: 1, type: 'coins', amount: 12, slots: [4], source: 'weapon:fortunes-favor' },
      { id: 2, type: 'fire', slots: [8], source: 'weapon:flint-spark' },
    ], [{ id: 'fortunes-favor', name: "Fortune's Favor" }, { id: 'flint-spark', name: 'Flint Spark' }])));
    expect([playerView.getAllByTestId('dopamine-native-homing-impact').length, playerView.getAllByTestId('dopamine-weapon-icon-stamp').length]).toEqual([2, 2]);
    const foeView = render(layerEl(beatsOf([{ id: 3, type: 'foe_strike', text: 'Claw', amount: 1 }, { id: 4, type: 'dud', slots: [4] }])));
    expect([foeView.queryByTestId('dopamine-native-homing-impact'), foeView.queryByTestId('dopamine-weapon-icon-stamp')]).toEqual([null, null]);
  });

  it('keeps flat sibling keys for WeaponIconStamp so pruning earlier beats never remounts surviving stamps', () => {
    const beats = beatsOf([
      { id: 1, type: 'coins', amount: 12, slots: [0, 4], source: 'weapon:fortunes-favor' },
      { id: 2, type: 'heal', amount: 2, slots: [8], source: 'weapon:mending-charm' },
    ], [{ id: 'fortunes-favor', name: "Fortune's Favor" }, { id: 'mending-charm', name: 'Mending Charm' }]);
    const view = render(layerEl(beats));
    const before = view.getAllByTestId('dopamine-weapon-icon-stamp');
    expect(before).toHaveLength(3);
    view.rerender(layerEl([beats[1]]));
    const after = view.getAllByTestId('dopamine-weapon-icon-stamp');
    expect([after.length, after[0]]).toEqual([1, before[2]]);
  });

  it('never retroactively mounts a late weapon stamp on a slot vacated when an earlier higher-damage beat expires', () => {
    const beats = beatsOf([
      { id: 1, type: 'blast', amount: 24, slots: [4], source: 'weapon:blast-powder' },
      { id: 2, type: 'laser', amount: 22, slots: [4, 8], source: 'weapon:prismatic-ray' },
    ], [{ id: 'blast-powder', name: 'Blast Powder' }, { id: 'prismatic-ray', name: 'Prismatic Ray' }]);
    const view = render(layerEl(beats));
    expect([view.getAllByTestId('dopamine-weapon-icon-stamp').length, view.getAllByLabelText('Prismatic Ray').length]).toEqual([2, 1]);
    view.rerender(layerEl([beats[1]]));
    expect([view.getAllByTestId('dopamine-weapon-icon-stamp').length, view.getAllByLabelText('Prismatic Ray').length]).toEqual([1, 1]);
  });
});
