/**
 * Unit & integration tests for Co-Op Stage-Only Ally Attack Particle Volleys.
 */
import React from 'react';
import { render } from '@testing-library/react-native';
import { ALLY_VOLLEY_IMPACT_TTL_MS,buildCoopAllyStagePayload,decodeCoopVfxLabel,encodeCoopVfxLabel,resolveCoopAllyAnchorRect } from '@/fx/coopAllyVolley';
import { CoopAllyVolleyOverlay } from '@/fx/CoopAllyVolleyOverlay';
import { DopamineParticleEngine } from '@/fx/dopamineMax/particleEngine';
import type { Anchors } from '@/fx/anchors';
import type { AnchorName,Rect } from '@/fx/types';
import { noop } from './testUtils/coopSpireTestHarness';

const makeAnchors = (rects: Partial<Record<AnchorName, Rect>>): Anchors => ({
  ref: () => noop, rootRef: noop, rect: name => rects[name] ?? null, measure: noop, bump: noop, onBump: () => noop,
});

describe('coopAllyVolley pure helpers', () => {
  it('round-trips VFX tokens cleanly through DEAL_DAMAGE.label (<= 80 chars)', () => {
    expect(encodeCoopVfxLabel('weapon:prismatic-ray')).toBe('vfx:weapon:prismatic-ray');
    expect(decodeCoopVfxLabel('vfx:weapon:prismatic-ray')).toBe('weapon:prismatic-ray');
    expect(decodeCoopVfxLabel('plain label')).toBeUndefined();
    expect(decodeCoopVfxLabel(undefined)).toBeUndefined();
    expect(encodeCoopVfxLabel('')).toBeUndefined();

    const encoded = encodeCoopVfxLabel(`evo:${'a'.repeat(120)}`)!;
    expect(encoded.length).toBeLessThanOrEqual(80);
    expect(decodeCoopVfxLabel(encoded)?.startsWith('evo:')).toBe(true);
  });

  it('targets specific ally:<playerId> in squads, falls back to ally in 2P, and NEVER falls back to board slots', () => {
    const squadAnchors = makeAnchors({
      ally: { x: 80, y: 88, w: 40, h: 40 }, 'ally:p2': { x: 80, y: 88, w: 40, h: 40 },
      'ally:p3': { x: 132, y: 88, w: 40, h: 40 }, foe: { x: 280, y: 82, w: 68, h: 68 }, board: { x: 16, y: 270, w: 358, h: 520 },
    });
    expect(resolveCoopAllyAnchorRect(squadAnchors, 'p3')?.x).toBe(132);
    expect(resolveCoopAllyAnchorRect(squadAnchors, 'unknown')?.x).toBe(80);

    const p3Payload = buildCoopAllyStagePayload({ id: 'v1', allyPlayerId: 'p3', allyFighter: 'Emperor Penguin', amount: 35, seed: 42 }, squadAnchors)!;
    expect(p3Payload).not.toBeNull();
    expect(p3Payload.origin.x).toBeGreaterThan(150);
    expect(p3Payload.target.x).toBeGreaterThan(280);
    expect(p3Payload.stageBottomY).toBeLessThan(270);

    const landscapePayload = buildCoopAllyStagePayload(
      { id: 'v2', allyFighter: 'Sly Fox', amount: 25, seed: 99 },
      makeAnchors({ ally: { x: 80, y: 78, w: 48, h: 48 }, foe: { x: 240, y: 72, w: 64, h: 64 }, board: { x: 350, y: 12, w: 520, h: 480 } }),
    )!;
    expect(landscapePayload).not.toBeNull();
    expect(landscapePayload.stageBottomY).toBeGreaterThanOrEqual(136);

    const boardOnlyAnchors = makeAnchors({ foe: { x: 280, y: 82, w: 68, h: 68 }, board: { x: 16, y: 270, w: 358, h: 520 }, 'slot:0': { x: 20, y: 280, w: 100, h: 120 } });
    expect(buildCoopAllyStagePayload({ id: 'v3', allyFighter: 'Sly Fox', amount: 20, seed: 7 }, boardOnlyAnchors)).toBeNull();
  });
});

describe('DopamineParticleEngine.enqueueAllyVolley', () => {
  const samplePayload = () => buildCoopAllyStagePayload(
    { id: 'ally-hit-1', allyPlayerId: 'p2', allyFighter: 'Sly Fox', amount: 42, vfxSource: 'weapon:prismatic-ray', seed: 1337 },
    makeAnchors({ ally: { x: 88, y: 92, w: 48, h: 48 }, foe: { x: 278, y: 84, w: 72, h: 72 }, board: { x: 16, y: 276, w: 358, h: 520 } }),
  )!;

  it('spawns ONLY stage-clamped ally particles with zero board signatures/tethers/shards and sleeps cleanly when done', () => {
    const engine = new DopamineParticleEngine();
    engine.setViewport(390, 844);
    const payload = samplePayload();
    engine.enqueueAllyVolley(payload);

    expect(engine.getStats()).toMatchObject({ particles: 0, signatures: 0, tethers: 0, triads: 0, speedLines: 0, prismPulses: 0 });
    expect(engine.isIdle()).toBe(false);
    expect(engine.getAllyParticles()).toHaveLength(payload.count);

    let sawImpact = false;
    for (let ms = 0; ms < 600; ms += 16) {
      engine.step(16);
      for (const p of [...engine.getAllyParticles(), ...engine.getAllySparks()]) {
        expect(p.y).toBeGreaterThanOrEqual(payload.stageTopY);
        expect(p.y).toBeLessThanOrEqual(payload.stageBottomY);
      }
      if (engine.getAllyImpacts().length > 0) sawImpact = true;
    }
    expect(sawImpact).toBe(true);
    expect(engine.isIdle()).toBe(true);
    expect([engine.getAllyParticles(), engine.getAllyImpacts(), engine.getAllySparks()]).toEqual([[], [], []]);
  });

  it('is 100% deterministic across two runs with the same seed', () => {
    const payload = samplePayload();
    const runOnce = () => {
      const eng = new DopamineParticleEngine();
      eng.enqueueAllyVolley(payload);
      eng.step(96);
      return eng.getAllyParticles().map(p => ({ x: Math.round(p.x * 10), y: Math.round(p.y * 10), color: p.color }));
    };
    expect(runOnce()).toEqual(runOnce());
  });
});

describe('CoopAllyVolleyOverlay', () => {
  const payload = buildCoopAllyStagePayload(
    { id: 'ov-1', allyFighter: 'Emperor Penguin', amount: 30, seed: 55 },
    makeAnchors({ ally: { x: 85, y: 90, w: 46, h: 46 }, foe: { x: 270, y: 84, w: 70, h: 70 }, board: { x: 16, y: 270, w: 358, h: 520 } }),
  )!;

  it('renders stationary reduced-motion contact pulse in reduced mode', () => {
    const { getByTestId, queryAllByTestId } = render(<CoopAllyVolleyOverlay volleys={[payload]} mode="reduced" />);
    expect(getByTestId('coop-ally-reduced-pulse')).toBeTruthy();
    expect(queryAllByTestId('coop-ally-particle')).toHaveLength(0);
  });

  it('renders GPU arc particles and arrival spark in classic mode', () => {
    const { getByTestId, getAllByTestId } = render(<CoopAllyVolleyOverlay volleys={[payload]} mode="classic" />);
    expect(getAllByTestId('coop-ally-particle').length).toBeGreaterThanOrEqual(3);
    expect(getByTestId('coop-ally-impact')).toBeTruthy();
    expect(ALLY_VOLLEY_IMPACT_TTL_MS).toBeGreaterThan(0);
  });
});
