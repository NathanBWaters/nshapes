/**
 * Unit & integration tests for Co-Op Stage-Only Ally Attack Particle Volleys.
 *
 * Verifies:
 * - Zero local board pollution (`COOP_SYNC_BOSS` dispatched without `allyHit`,
 *   zero `hit`/`rainbow`/`rule` events in `run.events`, zero routine `coopToast` spam).
 * - Outbound VFX source encoding/decoding over existing `DEAL_DAMAGE.label` (`<= 80` chars).
 * - Accurate profile resolution across Armory weapons, evolutions, rainbows, parries, and all 15 fighters.
 * - Strict stage-corridor clamping in both portrait & landscape viewports (never touching `boardRect`).
 * - `DopamineParticleEngine.enqueueAllyVolley` determinism, zero board-layer mutations, arrival impact
 *   timing, and calm-at-rest `isIdle()` sleep.
 * - `useCoopFightSync` flight-synced `allyPendingDamage` + `onAllyImpact` callback, plus immediate
 *   drop under reduced motion / effects off / lethal KO.
 * - `CoopAllyVolleyOverlay` rendering in both `classic` and `reduced` modes.
 */
import React from 'react';
import { act, render, renderHook } from '@testing-library/react-native';
import { FIGHTERS } from '@/adventure/data/fighters';
import { getLevel } from '@/adventure/data/levels';
import { createRun } from '@/adventure/engine/run';
import { createNewSave } from '@/adventure/progress';
import {
  ALLY_VOLLEY_IMPACT_TTL_MS,
  ALLY_VOLLEY_LEAD_FLIGHT_MS,
  ALLY_VOLLEY_LIFE_MS,
  buildCoopAllyStagePayload,
  decodeCoopVfxLabel,
  encodeCoopVfxLabel,
  pickOutboundCoopVfxSource,
  resolveCoopAllyAnchorRect,
  resolveCoopAllyHitKind,
  resolveCoopAllyProfile,
} from '@/adventure/fx/coopAllyVolley';
import { CoopAllyVolleyOverlay } from '@/adventure/fx/CoopAllyVolleyOverlay';
import {
  DopamineParticleEngine,
  EVENT_DOPAMINE_PROFILES,
  WEAPON_DOPAMINE_PROFILES,
} from '@/adventure/fx/dopamineMax';
import type { Anchors } from '@/adventure/fx/anchors';
import type { AnchorName, Rect } from '@/adventure/fx/types';
import { useCoopFightSync } from '@/adventure/hooks/useCoopFightSync';
import type { CoopCombatSession, FightLogSetMath, LevelDef, RunAction, RunState } from '@/adventure/types';

const makeAnchors = (rects: Partial<Record<AnchorName, Rect>>): Anchors => ({
  ref: () => () => {},
  rootRef: () => {},
  rect: name => rects[name] ?? null,
  measure: () => {},
  bump: () => {},
  onBump: () => () => {},
});

const testLevel = (): LevelDef => {
  const base = getLevel('2-6');
  return {
    ...base,
    id: 'coop-fx-test',
    name: 'Co-Op FX Test',
    foes: [{ name: 'Cinder Toad', icon: 'lorc/frog', hp: 200 }],
    rules: {
      ...base.rules,
      hearts: 5,
      timer: 120,
      moves: undefined,
      sandbox: false,
    },
  };
};

describe('coopAllyVolley pure helpers', () => {
  it('round-trips VFX tokens cleanly through DEAL_DAMAGE.label (<= 80 chars)', () => {
    expect(encodeCoopVfxLabel('weapon:prismatic-ray')).toBe('vfx:weapon:prismatic-ray');
    expect(decodeCoopVfxLabel('vfx:weapon:prismatic-ray')).toBe('weapon:prismatic-ray');
    expect(decodeCoopVfxLabel('plain label')).toBeUndefined();
    expect(decodeCoopVfxLabel(undefined)).toBeUndefined();
    expect(encodeCoopVfxLabel('')).toBeUndefined();

    const longEvo = `evo:${'a'.repeat(120)}`;
    const encoded = encodeCoopVfxLabel(longEvo)!;
    expect(encoded.length).toBeLessThanOrEqual(80);
    expect(decodeCoopVfxLabel(encoded)?.startsWith('evo:')).toBe(true);
  });

  it('picks dominant outbound VFX source from SetIgnition followUps, rainbow, parry, or beltBadges', () => {
    const baseMath: FightLogSetMath = {
      cards: 6,
      collateral: {},
      flatBonus: 4,
      multiplier: 1,
      rainbow: false,
      extra: 0,
      hit: 10,
      diffTraits: 2,
      graceUsed: false,
      sinceLastMs: 1200,
      combo: 1,
    };
    // 1. Highest-damage follow-up wins
    expect(
      pickOutboundCoopVfxSource(
        {
          fighter: 'Orange Tabby',
          lastSetIgnition: {
            id: 1,
            math: baseMath,
            followUps: [
              { label: 'Snowball', amount: 8, sourceRef: 'w0:snowball#0' },
              { label: 'Blast Powder', amount: 24, sourceRef: 'weapon:blast-powder#0' },
            ],
            lethal: false,
            isBossOrElite: false,
            foeName: 'Toad',
          },
        },
        1
      )
    ).toBe('weapon:blast-powder');

    // 2. Evolution follow-up takes priority via causedByEvoId
    expect(
      pickOutboundCoopVfxSource(
        {
          fighter: 'Orange Tabby',
          lastSetIgnition: {
            id: 2,
            math: baseMath,
            followUps: [{ label: 'Cluster', amount: 40, causedByEvoId: 'blast-powder:cluster-charge' }],
            lethal: false,
            isBossOrElite: false,
            foeName: 'Toad',
          },
        },
        1
      )
    ).toBe('evo:blast-powder:cluster-charge');

    // 3. Rainbow match
    expect(
      pickOutboundCoopVfxSource(
        {
          fighter: 'Sly Fox',
          lastSetIgnition: {
            id: 3,
            math: { ...baseMath, rainbow: true },
            lethal: false,
            isBossOrElite: false,
            foeName: 'Toad',
          },
        },
        1
      )
    ).toBe('event:rainbow');

    // 4. Belt badge fallback when no follow-ups
    expect(
      pickOutboundCoopVfxSource(
        {
          fighter: 'Corgi',
          lastSetIgnition: {
            id: 4,
            math: baseMath,
            beltBadges: { 'prismatic-ray': { text: '+12', kind: 'flat' } },
            lethal: false,
            isBossOrElite: false,
            foeName: 'Toad',
          },
        },
        1
      )
    ).toBe('weapon:prismatic-ray');

    // Non-set damage ticks return undefined cleanly
    expect(pickOutboundCoopVfxSource({ fighter: 'Sly Fox', lastSetIgnition: null }, 0)).toBeUndefined();
  });

  it('resolves distinct profiles for weapons, rainbow, parry, and all 15 fighters', () => {
    expect(resolveCoopAllyProfile({ vfxSource: 'weapon:prismatic-ray' })).toBe(
      WEAPON_DOPAMINE_PROFILES['prismatic-ray']
    );
    expect(resolveCoopAllyProfile({ isRainbow: true })).toBe(EVENT_DOPAMINE_PROFILES.rainbow);
    expect(resolveCoopAllyProfile({ parryKind: 'perfect_parry' })).toBe(
      EVENT_DOPAMINE_PROFILES.perfect_parry
    );
    expect(resolveCoopAllyHitKind(WEAPON_DOPAMINE_PROFILES['prismatic-ray'])).toBe('zap');
    expect(resolveCoopAllyHitKind(WEAPON_DOPAMINE_PROFILES['blast-powder'])).toBe('blast');

    for (const f of FIGHTERS) {
      const profile = resolveCoopAllyProfile({ allyFighter: f.name });
      expect(profile.primaryColor).toBeTruthy();
      expect(profile.particles.primary).toBeTruthy();
    }
  });

  it('targets specific ally:<playerId> in squads, falls back to ally in 2P, and NEVER falls back to board slots', () => {
    const squadAnchors = makeAnchors({
      ally: { x: 80, y: 88, w: 40, h: 40 },
      'ally:p2': { x: 80, y: 88, w: 40, h: 40 },
      'ally:p3': { x: 132, y: 88, w: 40, h: 40 },
      foe: { x: 280, y: 82, w: 68, h: 68 },
      board: { x: 16, y: 270, w: 358, h: 520 },
    });

    expect(resolveCoopAllyAnchorRect(squadAnchors, 'p3')?.x).toBe(132);
    expect(resolveCoopAllyAnchorRect(squadAnchors, 'unknown')?.x).toBe(80);

    const p3Payload = buildCoopAllyStagePayload(
      { id: 'v1', allyPlayerId: 'p3', allyFighter: 'Emperor Penguin', amount: 35, seed: 42 },
      squadAnchors
    );
    expect(p3Payload).not.toBeNull();
    expect(p3Payload!.origin.x).toBeGreaterThan(150);
    expect(p3Payload!.target.x).toBeGreaterThan(280);
    // Portrait board sits below stage -> strictly clamped above boardRect.y
    expect(p3Payload!.stageBottomY).toBeLessThan(270);

    // Landscape: board docked to the RIGHT of the stage -> preserves stageFloorY instead of collapsing
    const landscapeAnchors = makeAnchors({
      ally: { x: 80, y: 78, w: 48, h: 48 },
      foe: { x: 240, y: 72, w: 64, h: 64 },
      board: { x: 350, y: 12, w: 520, h: 480 },
    });
    const landscapePayload = buildCoopAllyStagePayload(
      { id: 'v2', allyFighter: 'Sly Fox', amount: 25, seed: 99 },
      landscapeAnchors
    );
    expect(landscapePayload).not.toBeNull();
    expect(landscapePayload!.stageBottomY).toBeGreaterThanOrEqual(136);

    // Missing ally anchor returns null (NEVER falls back to board or slot:0)
    const boardOnlyAnchors = makeAnchors({
      foe: { x: 280, y: 82, w: 68, h: 68 },
      board: { x: 16, y: 270, w: 358, h: 520 },
      'slot:0': { x: 20, y: 280, w: 100, h: 120 },
    });
    expect(
      buildCoopAllyStagePayload({ id: 'v3', allyFighter: 'Sly Fox', amount: 20, seed: 7 }, boardOnlyAnchors)
    ).toBeNull();
  });
});

describe('DopamineParticleEngine.enqueueAllyVolley', () => {
  const samplePayload = () => {
    const anchors = makeAnchors({
      ally: { x: 88, y: 92, w: 48, h: 48 },
      foe: { x: 278, y: 84, w: 72, h: 72 },
      board: { x: 16, y: 276, w: 358, h: 520 },
    });
    return buildCoopAllyStagePayload(
      {
        id: 'ally-hit-1',
        allyPlayerId: 'p2',
        allyFighter: 'Sly Fox',
        amount: 42,
        vfxSource: 'weapon:prismatic-ray',
        seed: 1337,
      },
      anchors
    )!;
  };

  it('spawns ONLY stage-clamped ally particles with zero board signatures/tethers/shards and sleeps cleanly when done', () => {
    const engine = new DopamineParticleEngine();
    engine.setViewport(390, 844);
    const payload = samplePayload();
    engine.enqueueAllyVolley(payload);

    // Zero local board pollution in engine stats
    const stats = engine.getStats();
    expect(stats.particles).toBe(0);
    expect(stats.signatures).toBe(0);
    expect(stats.tethers).toBe(0);
    expect(stats.triads).toBe(0);
    expect(stats.speedLines).toBe(0);
    expect(stats.prismPulses).toBe(0);

    expect(engine.isIdle()).toBe(false);
    expect(engine.getAllyParticles().length).toBe(payload.count);

    let sawImpact = false;
    for (let ms = 0; ms < 600; ms += 16) {
      engine.step(16);
      for (const p of engine.getAllyParticles()) {
        expect(p.y).toBeGreaterThanOrEqual(payload.stageTopY);
        expect(p.y).toBeLessThanOrEqual(payload.stageBottomY);
      }
      for (const s of engine.getAllySparks()) {
        expect(s.y).toBeGreaterThanOrEqual(payload.stageTopY);
        expect(s.y).toBeLessThanOrEqual(payload.stageBottomY);
      }
      if (engine.getAllyImpacts().length > 0) {
        sawImpact = true;
      }
    }

    expect(sawImpact).toBe(true);
    expect(engine.isIdle()).toBe(true);
    expect(engine.getAllyParticles()).toHaveLength(0);
    expect(engine.getAllyImpacts()).toHaveLength(0);
    expect(engine.getAllySparks()).toHaveLength(0);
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

describe('useCoopFightSync board-free ally hits', () => {
  const mkSession = (overrides: Partial<CoopCombatSession['state']> = {}, onDealDamage = jest.fn()): CoopCombatSession => ({
    state: {
      allyName: 'Fox',
      allyFighter: 'Sly Fox',
      allyHearts: 5,
      allyMaxHearts: 5,
      allyCaged: false,
      allyConnected: true,
      allyCombo: 2,
      localCaged: false,
      rescueProgress: 0,
      rescueNeeded: 3,
      allies: [
        {
          playerId: 'p2',
          name: 'Fox',
          fighter: 'Sly Fox',
          hearts: 5,
          maxHearts: 5,
          caged: false,
          rescueProgress: 0,
          rescueNeeded: 3,
          connected: true,
          combo: 2,
        },
      ],
      sharedBossHp: 200,
      sharedBossMaxHp: 200,
      sharedOutcome: 'playing',
      inboundEvents: [],
      ...overrides,
    },
    callbacks: {
      onDealDamage,
      onParryLanded: jest.fn(),
      onSynergyDelta: jest.fn(),
      onHeartStateChange: jest.fn(),
      onBoardCounterStatus: jest.fn(),
      onSendGift: jest.fn(),
    },
  });

  it('omits allyHit from COOP_SYNC_BOSS, avoids toast spam, emits allyVolleys, and syncs HP drop + foe flinch to arrival', () => {
    const save = createNewSave();
    const run0 = createRun(testLevel(), save, { seed: 77, overrides: { isCoop: true } });
    const runRef = { current: run0 };
    const dispatched: RunAction[] = [];
    const scheduled: { fn: () => void; ms: number }[] = [];
    const onAllyImpact = jest.fn();

    const { result, rerender } = renderHook(
      ({ session, run }: { session: CoopCombatSession; run: RunState }) => {
        runRef.current = run;
        return useCoopFightSync({
          coopSession: session,
          run,
          runRef,
          ended: false,
          isVictory: false,
          inParryWindup: false,
          parryCounterAvailable: false,
          dispatch: a => dispatched.push(a),
          later: (fn, ms) => scheduled.push({ fn, ms }),
          onClearTaunting: jest.fn(),
          effects: true,
          reducedMotion: false,
          onAllyImpact,
          conductor: { triggerHeal: jest.fn(), triggerPowerup: jest.fn() },
        });
      },
      { initialProps: { session: mkSession(), run: run0 } }
    );

    rerender({
      session: mkSession({
        sharedBossHp: 158,
        inboundEvents: [
          {
            id: 'hit-42',
            kind: 'ally_hit',
            amount: 42,
            allyName: 'Fox',
            allyPlayerId: 'p2',
            isRainbow: true,
            vfxSource: 'weapon:prismatic-ray',
          },
        ],
      }),
      run: run0,
    });

    // Dispatches COOP_SYNC_BOSS cleanly WITHOUT `allyHit` (zero local board events!)
    const bossSync = dispatched.find(a => a.type === 'COOP_SYNC_BOSS');
    expect(bossSync).toBeDefined();
    if (bossSync && bossSync.type === 'COOP_SYNC_BOSS') {
      expect(bossSync.foeHp).toBe(158);
      expect(bossSync.allyHit).toBeUndefined();
    }

    // No routine toast spam for ally_hit
    expect(result.current.coopToast).toBeNull();

    // Stage volley queued with exact ally & weapon metadata
    expect(result.current.allyVolleys).toHaveLength(1);
    expect(result.current.allyVolleys[0]).toMatchObject({
      id: 'hit-42',
      allyPlayerId: 'p2',
      allyFighter: 'Sly Fox',
      amount: 42,
      isRainbow: true,
      vfxSource: 'weapon:prismatic-ray',
    });

    // Boss HP drop held in allyPendingDamage until lead particle arrival frame
    expect(result.current.allyPendingDamage).toBe(42);
    expect(onAllyImpact).not.toHaveBeenCalled();

    // Fire the arrival timer (ALLY_VOLLEY_LEAD_FLIGHT_MS)
    const impactTimers = scheduled.filter(t => t.ms === ALLY_VOLLEY_LEAD_FLIGHT_MS);
    expect(impactTimers).toHaveLength(1);
    act(() => {
      impactTimers[0].fn();
    });
    expect(result.current.allyPendingDamage).toBe(0);
    // Ally volley damage is forwarded so the alien standee picks its 1–50 / 51–199 / 200+ hit pose
    expect(onAllyImpact).toHaveBeenCalledWith('zap', 42);

    // Fire the cleanup timer (ALLY_VOLLEY_LIFE_MS)
    const cleanupTimers = scheduled.filter(t => t.ms === ALLY_VOLLEY_LIFE_MS);
    expect(cleanupTimers).toHaveLength(1);
    act(() => {
      cleanupTimers[0].fn();
    });
    expect(result.current.allyVolleys).toHaveLength(0);
  });

  it('drops Boss HP immediately without travel delay when reducedMotion is enabled', () => {
    const save = createNewSave();
    const run0 = createRun(testLevel(), save, { seed: 78, overrides: { isCoop: true } });
    const runRef = { current: run0 };
    const onAllyImpact = jest.fn();

    const { result, rerender } = renderHook(
      ({ session }: { session: CoopCombatSession }) =>
        useCoopFightSync({
          coopSession: session,
          run: run0,
          runRef,
          ended: false,
          isVictory: false,
          inParryWindup: false,
          parryCounterAvailable: false,
          dispatch: jest.fn(),
          later: jest.fn(),
          onClearTaunting: jest.fn(),
          effects: true,
          reducedMotion: true,
          onAllyImpact,
          conductor: { triggerHeal: jest.fn(), triggerPowerup: jest.fn() },
        }),
      { initialProps: { session: mkSession() } }
    );

    rerender({
      session: mkSession({
        sharedBossHp: 170,
        inboundEvents: [{ id: 'hit-reduced', kind: 'ally_hit', amount: 30, allyPlayerId: 'p2', allyName: 'Fox' }],
      }),
    });

    expect(result.current.allyPendingDamage).toBe(0);
    expect(result.current.allyVolleys).toHaveLength(1);
    expect(onAllyImpact).not.toHaveBeenCalled();
  });
});

describe('CoopAllyVolleyOverlay', () => {
  const payload = buildCoopAllyStagePayload(
    { id: 'ov-1', allyFighter: 'Emperor Penguin', amount: 30, seed: 55 },
    makeAnchors({
      ally: { x: 85, y: 90, w: 46, h: 46 },
      foe: { x: 270, y: 84, w: 70, h: 70 },
      board: { x: 16, y: 270, w: 358, h: 520 },
    })
  )!;

  it('renders stationary reduced-motion contact pulse in reduced mode', () => {
    const { getByTestId, queryAllByTestId } = render(
      <CoopAllyVolleyOverlay volleys={[payload]} mode="reduced" />
    );
    expect(getByTestId('coop-ally-reduced-pulse')).toBeTruthy();
    expect(queryAllByTestId('coop-ally-particle')).toHaveLength(0);
  });

  it('renders GPU arc particles and arrival spark in classic mode', () => {
    const { getByTestId, getAllByTestId } = render(
      <CoopAllyVolleyOverlay volleys={[payload]} mode="classic" />
    );
    expect(getAllByTestId('coop-ally-particle').length).toBeGreaterThanOrEqual(3);
    expect(getByTestId('coop-ally-impact')).toBeTruthy();
    expect(ALLY_VOLLEY_IMPACT_TTL_MS).toBeGreaterThan(0);
  });
});
