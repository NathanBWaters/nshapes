import fs from 'fs';
import path from 'path';
import { IMPACT_MS } from '@/audio/fightAudio';
import { buildDeterministicParticles } from '@/hooks/useParticles';
import {
  ACCESSIBLE, ARC, BLINK, BTN_PRESS, CHEER, CREATURE_ACTING, CSS_SPRING, CURVE, EASE, ENEMY_ATTACK, ENEMY_REGEN,
  FOE_ATTACK, FOE_REGEN, HIT, HOLD, IDLE_LOOP, IMPACT_FX, MASS_CLASS, MODAL_MOTION, MS, OVERLAP, PHASE, SCALE,
  SCREEN_SHIFT, SECONDARY, SHAKE, SMEAR, SPRING, SPRITE_TX, SQUASH, SQUASH_TIER, STAGGER, THROW, TILT,
  WEAPON_FX, cascadeDelay, cssBezier, dampingRatio, exitMs, geometricShake, geometricShakeKeyframes, hitstopHoldMs,
  nextDeterministicUnit, reducedFadeMs, reducedMs, reducedStaggerDelay, sampleArcPoint, sampleJumpArcY, seedFromKey,
  staggerDelay, textHoldMs, travelMs, viewportShakeScale, volumeScale,
} from '@/utils/motion';
import {
  TAU, computeVolumePreservedScale, sampleBurstArcX, sampleBurstArcY, sampleFollowThroughWave, sampleOrganicBreath,
  sampleStaggeredProgress,
} from '@/utils/proceduralMotion';

const ROOT = path.resolve(__dirname, '..');

describe('motion tokens', () => {
  it('springs bounce as much as their names say (read by damping ratio)', () => {
    const ratio = (name: keyof typeof SPRING) => dampingRatio(SPRING[name]);
    for (const [k, lo, hi] of [['snappy', 0.75, 0.9], ['lively', 0.55, 0.7], ['playful', 0.4, 0.55], ['loose', 0.25, 0.4]] as const) {
      expect(ratio(k)).toBeGreaterThan(lo);
      expect(ratio(k)).toBeLessThan(hi);
    }
    expect(ratio('settle')).toBeGreaterThanOrEqual(0.98);
    expect(ratio('heavy')).toBeGreaterThanOrEqual(1);
  });

  it('no spring bounces so much that it reads as broken', () => {
    for (const spec of Object.values(SPRING)) {
      const z = dampingRatio(spec);
      expect(z >= 1 ? 0 : Math.exp((-z * Math.PI) / Math.sqrt(1 - z * z))).toBeLessThan(0.4);
    }
  });

  it('durations grow with what is moving, and the answer to a touch is within 150 ms', () => {
    expect(MS.feedback).toBeLessThanOrEqual(150);
    expect(MS.feedback).toBeLessThan(MS.quick);
    expect(MS.quick).toBeLessThan(MS.move);
    expect(MS.move).toBeLessThan(MS.panel);
    expect(MS.panel).toBeLessThan(MS.hero);
    expect(MS.hero).toBeLessThanOrEqual(900);
  });

  it('an exit is shorter than its entrance', () => {
    for (const ms of Object.values(MS)) { expect(exitMs(ms)).toBeLessThan(ms); expect(exitMs(ms)).toBeGreaterThanOrEqual(ms * 0.5); }
  });

  it('a longer trip takes longer, but never more than twice as long', () => {
    expect(travelMs(280, 100)).toBe(280);
    expect(travelMs(280, 200)).toBeGreaterThan(travelMs(280, 100));
    expect(travelMs(280, 400)).toBeGreaterThan(travelMs(280, 200));
    expect(travelMs(280, 5000)).toBeLessThanOrEqual(560);
    expect(travelMs(280, 10)).toBeLessThan(280);
  });

  it('a stagger never takes longer than its cap, however long the list', () => {
    expect([staggerDelay(0, 5), staggerDelay(4, 5)]).toEqual([0, 4 * STAGGER.item]);
    expect(staggerDelay(39, 40)).toBeLessThanOrEqual(STAGGER.cap);
    expect(staggerDelay(39, 40)).toBeGreaterThan(staggerDelay(20, 40));
  });

  it('a cascade gathers pace and stays inside the cap', () => {
    const gaps = [1, 2, 3, 4, 5].map(i => cascadeDelay(i) - cascadeDelay(i - 1));
    for (let i = 1; i < gaps.length; i++) expect(gaps[i]).toBeLessThanOrEqual(gaps[i - 1]);
    expect(cascadeDelay(60)).toBeLessThanOrEqual(STAGGER.cap);
  });

  it('squash and stretch keep the volume', () => {
    expect(SQUASH.squash.x * SQUASH.squash.y).toBeCloseTo(1, 0);
    expect(SQUASH.stretch.x * SQUASH.stretch.y).toBeCloseTo(1, 0);
    expect(SCALE.press).toBeLessThan(1);
    expect(SCALE.pop).toBeGreaterThan(1);
    expect(SCALE.pop).toBeLessThanOrEqual(1.1);
  });

  it('a line of text is held long enough to read', () => {
    expect([textHoldMs(1), textHoldMs(2), textHoldMs(6)]).toEqual([800, 1100, 2300]);
  });

  it('scales hitstop cleanly across damage tiers, move multipliers, and 2f chain caps ([FX-02], [FX-06])', () => {
    expect([HIT.tierHoldMs, HIT.chainHoldMs, HIT.vibStepMs, HIT.vibDecay]).toEqual([[48, 64, 96, 136], 32, 16, 0.7]);
    expect(HIT.attackerRecoilRatio).toBeGreaterThan(0);
    expect(([0, 1, 2, 3] as const).map(t => hitstopHoldMs(t))).toEqual([48, 64, 96, 136]);
    expect([hitstopHoldMs(0, 'blast'), hitstopHoldMs(1, 'perfect_parry'), hitstopHoldMs(3, 'perfect_parry'), hitstopHoldMs(3, 'perfect_parry', 1), hitstopHoldMs(2, 'blast', 2)]).toEqual([60, 86, HIT.maxHoldMs, 32, 32]);
    expect(hitstopHoldMs(2, 'laser')).toBeLessThan(hitstopHoldMs(2, 'blast'));
    for (let i = 1; i < HIT.defenderVibTierScale.length; i++) expect(HIT.defenderVibTierScale[i]).toBeGreaterThan(HIT.defenderVibTierScale[i - 1]);
  });

  it('produces deterministic monotonic ×0.7 geometric-decay shake keyframes and viewport scaling ([FX-05])', () => {
    const first = geometricShakeKeyframes(10, 5, SHAKE.decay, -1);
    expect(first).toEqual(geometricShake(10, 5, SHAKE.decay, -1));
    expect(first).toEqual([-10, 7, -4.9, 3.43, -2.401, 0]);
    for (let i = 1; i < first.length - 1; i++) {
      expect(Math.sign(first[i])).toBe(-Math.sign(first[i - 1]));
      expect(Math.abs(first[i])).toBeLessThan(Math.abs(first[i - 1]));
      expect(Math.abs(first[i]) / Math.abs(first[i - 1])).toBeCloseTo(SHAKE.decay, 3);
    }
    expect([geometricShakeKeyframes(0, 4), geometricShakeKeyframes(8, 0), geometricShakeKeyframes(8, 2, 0.7, 1)]).toEqual([[0], [0], [8, -5.6, 0]]);
    expect([viewportShakeScale(375), viewportShakeScale(200), viewportShakeScale(1200)]).toEqual([1, 0.75, 1.5]);
  });

  it('defines crisp THROW, ENEMY_ATTACK, ENEMY_REGEN, BLINK, and CREATURE_ACTING tokens ([FX-09], [FX-10], [FX-12])', () => {
    expect([THROW.windMs, THROW.lungeMs, THROW.holdMs]).toEqual([32, 32, 96]);
    expect(THROW.windTxRatio).toBeLessThan(0);
    expect(THROW.lungeTxRatio).toBeGreaterThan(0);
    expect(THROW.windMs + THROW.lungeMs).toBeLessThanOrEqual(THROW.expressionHoldMs / 3);
    expect(FOE_ATTACK).toBe(ENEMY_ATTACK);
    expect(FOE_REGEN).toBe(ENEMY_REGEN);
    expect([ENEMY_ATTACK.windMs, ENEMY_ATTACK.coilHoldMs, ENEMY_ATTACK.strikeMs, ENEMY_ATTACK.apexHoldMs, ENEMY_REGEN.dipMs]).toEqual([32, 64, 32, 48, 48]);
    expect(ENEMY_ATTACK.windTxMult).toBeGreaterThan(0);
    expect(ENEMY_ATTACK.strikeTxMult).toBeLessThan(0);
    expect(ENEMY_REGEN.dipScaleY).toBeLessThan(1);
    expect(ENEMY_REGEN.swellScaleY).toBeGreaterThan(1);
    expect([BLINK.closeMs, BLINK.holdMs, BLINK.openMs, CREATURE_ACTING.compactSizePx, HIT.painHoldMs, CHEER.releaseMs]).toEqual([32, 48, 48, 52, 540, 240]);
    expect(CREATURE_ACTING.compactRotateBoost).toBeGreaterThan(1);
    expect(CREATURE_ACTING.fighterCombatGazeX).toBeGreaterThan(0);
    expect(CREATURE_ACTING.enemyCombatGazeX).toBeLessThan(0);
  });

  it('exposes Disney-12 curves, SPRING.boss, ARC, SQUASH_TIER, PHASE, OVERLAP, MASS_CLASS, SMEAR, IMPACT_FX, SECONDARY, ACCESSIBLE, and UI/Weapon tokens', () => {
    expect([CURVE.state, CURVE.popSoft, CURVE.anticipate, CURVE.snapBack]).toEqual([[0.4, 0, 0.2, 1], [0.175, 0.885, 0.32, 1.275], [0.36, 0, 0.66, -0.56], [0.68, -0.55, 0.265, 1.55]]);
    for (const ease of [EASE.state, EASE.popSoft, EASE.anticipate, EASE.snapBack]) {
      expect(ease).toBeDefined();
      expect(typeof ease === 'function' || typeof (ease as { factory?: unknown }).factory === 'function').toBe(true);
    }
    expect(SPRING.boss).toEqual({ stiffness: 110, damping: 23, mass: 1.4 });
    expect(dampingRatio(SPRING.boss)).toBeGreaterThan(0.88);
    expect(dampingRatio(SPRING.boss)).toBeLessThan(1.0);

    expect(ARC.jumpApexT).toBeLessThan(0.5);
    expect(ARC.fallToRiseRatio).toBeLessThan(1);
    expect(sampleArcPoint(0, 0, 100, 0, 0, 20)).toEqual({ x: 0, y: 0 });
    const mid = sampleArcPoint(0, 0, 100, 0, 0.5, 20), end = sampleArcPoint(0, 0, 100, 0, 1, 20);
    expect(end.x).toBeCloseTo(100, 5); expect(end.y).toBeCloseTo(0, 5);
    expect(mid.x).toBeCloseTo(50, 5); expect(mid.y).toBeCloseTo(20, 5);
    expect(sampleArcPoint(0, 0, 100, 0, 0.3, 20, 0.35).y).toBeGreaterThan(sampleArcPoint(0, 0, 100, 0, 0.3, 20, 0).y);
    expect(sampleJumpArcY(0, 40)).toBeCloseTo(0, 5);
    expect(sampleJumpArcY(1, 40)).toBeCloseTo(0, 5);
    expect(sampleJumpArcY(ARC.jumpApexT, 40)).toBeCloseTo(-40, 5);
    expect(Math.abs(sampleJumpArcY(0.25, 40))).toBeGreaterThan(Math.abs(sampleJumpArcY(0.75, 40)));

    for (const key of ['heavy', 'lively', 'playful', 'cartoon'] as const) {
      const sq = volumeScale(SQUASH_TIER[key].squashY, SQUASH_TIER[key].conserve), st = volumeScale(SQUASH_TIER[key].stretchY, SQUASH_TIER[key].conserve);
      expect(sq.scaleX * sq.scaleY).toBeCloseTo(1, 5);
      expect(st.scaleX * st.scaleY).toBeCloseTo(1, 5);
    }
    const clampedLow = volumeScale(0.2);
    expect(clampedLow.scaleY).toBe(0.68);
    expect(clampedLow.scaleX * clampedLow.scaleY).toBeCloseTo(1, 5);
    const uiSq = volumeScale(SQUASH_TIER.ui.squashY, SQUASH_TIER.ui.conserve);
    expect(uiSq.scaleX).toBeGreaterThan(1);
    expect(uiSq.scaleX).toBeLessThan(1 / SQUASH_TIER.ui.squashY);

    expect([PHASE.skipAnticipationUnderMs, OVERLAP.rootMs, OVERLAP.leftAppendageRad, OVERLAP.rightAppendageRad, MASS_CLASS.boss.spring, IMPACT_FX.flashMs, ACCESSIBLE.maxFlashesPerSec]).toEqual([150, 0, 1.28, 1.44, 'boss', 32, 3]);
    expect(PHASE.anticipationMaxShare).toBeLessThanOrEqual(0.33);
    expect(PHASE.bossCoilHoldMs).toBeGreaterThan(ENEMY_ATTACK.coilHoldMs);
    expect(OVERLAP.primaryMs).toBeLessThan(OVERLAP.secondaryMs);
    expect(OVERLAP.secondaryMs).toBeLessThan(OVERLAP.tertiaryMs);
    expect(OVERLAP.leftAppendageRad).not.toBe(OVERLAP.rightAppendageRad);
    expect(MASS_CLASS.nimble.timeMult).toBeLessThan(MASS_CLASS.standard.timeMult);
    expect(MASS_CLASS.standard.timeMult).toBeLessThan(MASS_CLASS.heavy.timeMult);
    expect(MASS_CLASS.heavy.timeMult).toBeLessThan(MASS_CLASS.boss.timeMult);
    expect(MASS_CLASS.boss.recoilMult).toBeLessThan(MASS_CLASS.standard.recoilMult);
    expect(IDLE_LOOP.creatureBreathMax).toBeLessThanOrEqual(0.05);
    expect(IDLE_LOOP.primePeriodsMs.length).toBeGreaterThanOrEqual(5);
    expect(SMEAR.durationMs).toBeLessThanOrEqual(32);
    expect(SMEAR.strikeScaleX * SMEAR.strikeScaleY).toBeCloseTo(1, 1);
    expect(SECONDARY.maxSimultaneousShare).toBeCloseTo(1 / 3, 5);
    expect([reducedMs(280), reducedMs(180), reducedMs(40), BTN_PRESS.pressInMs, BTN_PRESS.scale, BTN_PRESS.translateY, MODAL_MOTION.exitMs]).toEqual([ACCESSIBLE.fadeMs, 90, 64, 60, SCALE.press, 2, exitMs(MODAL_MOTION.enterMs)]);
    expect(WEAPON_FX.burstMs).toBeGreaterThan(WEAPON_FX.strikeMs);
  });

  it('produces 100% deterministic sequences from nextDeterministicUnit & seedFromKey', () => {
    const seedA = seedFromKey('Orange Tabby:blink:80:2600'), seedB = seedFromKey('Orange Tabby:blink:80:2600');
    expect(seedA).toBe(seedB);
    expect(seedA).not.toBe(seedFromKey('Sly Fox:blink:80:2300'));
    let s1 = seedA, s2 = seedB;
    const seq1: number[] = [], seq2: number[] = [];
    for (let i = 0; i < 12; i++) {
      const r1 = nextDeterministicUnit(s1), r2 = nextDeterministicUnit(s2);
      expect(r1.value).toBeGreaterThanOrEqual(0);
      expect(r1.value).toBeLessThan(1);
      seq1.push(r1.value); seq2.push(r2.value);
      s1 = r1.nextSeed; s2 = r2.nextSeed;
    }
    expect(seq1).toEqual(seq2);
    expect(new Set(seq1).size).toBeGreaterThan(8);
  });

  it('maintains C0+C1 loop continuity across 2π wraps in proceduralMotion (integer harmonic fix)', () => {
    const eps = 1e-5;
    for (const phase of [0, 0.7, 1.5, Math.PI, 4.9, TAU - 0.1]) {
      expect(sampleOrganicBreath(phase, 0)).toBeCloseTo(sampleOrganicBreath(phase, TAU), 10);
      expect((sampleOrganicBreath(phase, eps) - sampleOrganicBreath(phase, -eps)) / (2 * eps)).toBeCloseTo((sampleOrganicBreath(phase, TAU + eps) - sampleOrganicBreath(phase, TAU - eps)) / (2 * eps), 6);
    }
    expect([sampleBurstArcX(0, 20, 4), sampleBurstArcY(0, 24, 8), sampleStaggeredProgress(1, 4, 5, 0.28), sampleFollowThroughWave(0)]).toEqual([0, 0, 1, 0]);
    expect(sampleBurstArcX(1, 20, 4)).toBeCloseTo(20, 6);
    expect(sampleBurstArcX(0.5, 20, 4)).toBeCloseTo(14, 6);
    expect(sampleBurstArcY(0.5, 24, 8)).toBeCloseTo(-22, 6);
    expect(sampleBurstArcY(1, 24, 8)).toBeCloseTo(8, 6);
    expect(sampleStaggeredProgress(0.2, 0, 5, 0.28)).toBeGreaterThan(sampleStaggeredProgress(0.2, 4, 5, 0.28));
    expect(sampleFollowThroughWave(1)).toBeCloseTo(0, 6);
  });

  it('enforces Reanimated 4 STAYS argument order in stayTiming, stayDelay, and staySequence', () => {
    const mockTiming = jest.fn((v: unknown) => ({ kind: 'timing', v }));
    const mockDelay = jest.fn((ms: number, anim: unknown) => ({ kind: 'delay', ms, anim }));
    const mockSequence = jest.fn((...args: unknown[]) => ({ kind: 'seq', args }));

    jest.isolateModules(() => {
      jest.doMock('react-native-reanimated', () => {
        const actual = jest.requireActual('react-native-reanimated');
        return {
          ...actual,
          withTiming: mockTiming,
          withDelay: mockDelay,
          withSequence: mockSequence,
        };
      });
      const mod = require('@/utils/motion') as typeof import('@/utils/motion');
      const a = mod.stayTiming(1, { duration: mod.MS.feedback, easing: mod.EASE.ui });
      expect(mockTiming).toHaveBeenCalledWith(
        1,
        expect.objectContaining({ duration: mod.MS.feedback, easing: mod.EASE.ui, reduceMotion: mod.STAYS.reduceMotion }),
      );

      mod.stayDelay(mod.OVERLAP.uiContentMs, a);
      expect(mockDelay).toHaveBeenCalledWith(mod.OVERLAP.uiContentMs, a, mod.STAYS.reduceMotion);

      const b = mod.stayTiming(0, { duration: mod.exitMs(mod.MS.feedback), easing: mod.EASE.exitSoft });
      mod.staySequence(a, b);
      // Critical Reanimated 4 invariant: ReduceMotion is the FIRST arg of withSequence, never last
      expect(mockSequence).toHaveBeenCalledWith(mod.STAYS.reduceMotion, a, b);
    });
  });

  it('collapses staggers under reducedStaggerDelay and exposes HOLD, TILT, SCREEN_SHIFT, BTN_PRESS, MODAL_MOTION, SPRITE_TX, and CSS easing helpers', () => {
    expect(reducedStaggerDelay(3, 8, STAGGER.card, false)).toBe(staggerDelay(3, 8, STAGGER.card));
    expect(reducedStaggerDelay(3, 8, STAGGER.card, true)).toBe(0);
    expect(reducedFadeMs).toBe(reducedMs);
    expect(reducedFadeMs(MS.hero)).toBe(ACCESSIBLE.fadeMs);
    expect(textHoldMs(4)).toBeGreaterThan(ACCESSIBLE.fadeMs);

    expect(HOLD).toEqual({ payoffBreathMs: 300, postPayoffMs: 140, flashWordMs: 400, starFadeMs: 80 });
    expect(TILT).toEqual({ perspective: 700, maxDeg: 3.5, liftPx: 2, moveSmoothMs: 48 });
    expect(SCREEN_SHIFT).toMatchObject({ majorPx: 40, minorPx: 26, subtlePx: 14, compactPx: 10 });
    expect([BTN_PRESS.downMs, BTN_PRESS.pressInMs, BTN_PRESS.upMs]).toEqual([32, 60, 64]);
    expect([MODAL_MOTION.contentTravelY, MODAL_MOTION.contentExitY, MODAL_MOTION.contentExitRatio]).toEqual([8, 6, 0.72]);
    expect(SPRITE_TX.movingHoldStepMs).toBe(125);
    expect(SCALE.starStart).toBe(0.88);
    expect(cssBezier(CURVE.ui)).toBe('cubic-bezier(0.33, 1, 0.68, 1)');
    expect(CSS_SPRING.snappy).toMatch(/^linear\(/);
    expect(CSS_SPRING.pop).toMatch(/^linear\(/);
  });

  it('keeps computeVolumePreservedScale in exact parity with volumeScale and CHEER.releaseMs synced with IMPACT_MS', () => {
    for (const rawY of [0.5, 0.72, 0.85, 1.0, 1.15, 1.36, 1.9]) {
      expect(computeVolumePreservedScale(rawY)).toEqual(volumeScale(rawY, 1.0, 0.72, 1.36));
      expect(computeVolumePreservedScale(rawY, 0.68, 1.35)).toEqual(volumeScale(rawY));
    }
    // Audio-picture lock invariant: fighter cheer release matches Set flight IMPACT_MS
    expect(CHEER.releaseMs).toBe(IMPACT_MS);
  });

  it('generates 100% deterministic, capped, parabolic burst particles in buildDeterministicParticles', () => {
    const burstA = buildDeterministicParticles(50, { x: 120, y: 240 }, 'explosion', 7);
    const burstB = buildDeterministicParticles(50, { x: 120, y: 240 }, 'explosion', 7);
    const burstC = buildDeterministicParticles(50, { x: 120, y: 240 }, 'explosion', 8);

    expect(burstA).toHaveLength(IMPACT_FX.maxParticlesPerBeat);
    expect(burstA).toEqual(burstB);
    expect(burstA).not.toEqual(burstC);
    expect(buildDeterministicParticles(0, { x: 0, y: 0 }, 'sparkle', 1)).toEqual([]);

    const sparkles = buildDeterministicParticles(6, { x: 40, y: 80 }, 'sparkle', 2);
    expect(sparkles).toHaveLength(6);
    for (const p of [...burstA, ...sparkles]) {
      // Midpoint arc lifts cleanly off the straight chord between t=0 and t=1
      const y0 = sampleBurstArcY(0, p.liftY, p.gravityY);
      const yMid = sampleBurstArcY(0.5, p.liftY, p.gravityY);
      const yEnd = sampleBurstArcY(1, p.liftY, p.gravityY);
      expect(y0).toBe(0);
      expect(yMid).toBeLessThan((y0 + yEnd) / 2);
      expect(sampleBurstArcX(0, p.spreadX, p.bowX)).toBe(0);
      expect(sampleBurstArcX(1, p.spreadX, p.bowX)).toBeCloseTo(p.spreadX, 6);
    }
  });
});

describe('motion skills', () => {
  const skills = ['motion-loop', 'motion-sweep'];

  it.each(skills)('%s has a SKILL.md with a name and a "Use when" description', name => {
    const front = fs.readFileSync(path.join(ROOT, '.agents', 'skills', name, 'SKILL.md'), 'utf8').match(/^---\n([\s\S]*?)\n---/);
    expect(front).not.toBeNull();
    expect(front![1]).toContain(`name: ${name}`);
    expect(front![1]).toMatch(/description: Use when /);
    expect(front![1].length).toBeLessThan(1024);
  });

  it.each(skills)('%s is reachable by Claude Code through .claude/skills', name => {
    const linked = path.join(ROOT, '.claude', 'skills', name, 'SKILL.md');
    expect(fs.existsSync(linked)).toBe(true);
    expect(fs.realpathSync(linked)).toBe(fs.realpathSync(path.join(ROOT, '.agents', 'skills', name, 'SKILL.md')));
  });

  it('every file a skill links to exists', () => {
    for (const name of skills) {
      const dir = path.join(ROOT, '.agents', 'skills', name);
      const files = [path.join(dir, 'SKILL.md'), ...(fs.existsSync(path.join(dir, 'references')) ? fs.readdirSync(path.join(dir, 'references')).map(f => path.join(dir, 'references', f)) : [])];
      for (const file of files) {
        for (const m of fs.readFileSync(file, 'utf8').matchAll(/\]\(((?!https?:)[^)#]+\.md)\)/g)) {
          expect({ from: path.relative(ROOT, file), link: m[1], exists: fs.existsSync(path.resolve(path.dirname(file), m[1])) }).toEqual({ from: path.relative(ROOT, file), link: m[1], exists: true });
        }
      }
    }
  });

  it('the commands the skill tells agents to run exist', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
    for (const script of ['motion:shots', 'motion:capture', 'motion:sheet', 'motion:analyze', 'motion:flipbook']) expect(pkg.scripts[script]).toBeTruthy();
    for (const tool of ['capture.mjs', 'sheet.mjs', 'analyze.mjs', 'flipbook.mjs', 'shots.mjs', 'shot-kit.mjs', 'lib.mjs']) expect(fs.existsSync(path.join(ROOT, 'scripts', 'motion', tool))).toBe(true);
  });
});
