import fs from 'fs';
import path from 'path';
import { HIT,MS,STAGGER,exitMs,hitstopHoldMs,nextDeterministicUnit,seedFromKey,staggerDelay } from '@/utils/motion';

const ROOT = path.resolve(__dirname, '..');

describe('motion tokens', () => {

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

  it('a stagger never takes longer than its cap, however long the list', () => {
    expect([staggerDelay(0, 5), staggerDelay(4, 5)]).toEqual([0, 4 * STAGGER.item]);
    expect(staggerDelay(39, 40)).toBeLessThanOrEqual(STAGGER.cap);
    expect(staggerDelay(39, 40)).toBeGreaterThan(staggerDelay(20, 40));
  });

  it('scales hitstop cleanly across damage tiers, move multipliers, and 2f chain caps ([FX-02], [FX-06])', () => {
    expect([HIT.tierHoldMs, HIT.chainHoldMs, HIT.vibStepMs, HIT.vibDecay]).toEqual([[48, 64, 96, 136], 32, 16, 0.7]);
    expect(HIT.attackerRecoilRatio).toBeGreaterThan(0);
    expect(([0, 1, 2, 3] as const).map(t => hitstopHoldMs(t))).toEqual([48, 64, 96, 136]);
    expect([hitstopHoldMs(0, 'blast'), hitstopHoldMs(1, 'perfect_parry'), hitstopHoldMs(3, 'perfect_parry'), hitstopHoldMs(3, 'perfect_parry', 1), hitstopHoldMs(2, 'blast', 2)]).toEqual([60, 86, HIT.maxHoldMs, 32, 32]);
    expect(hitstopHoldMs(2, 'laser')).toBeLessThan(hitstopHoldMs(2, 'blast'));
    for (let i = 1; i < HIT.defenderVibTierScale.length; i++) expect(HIT.defenderVibTierScale[i]).toBeGreaterThan(HIT.defenderVibTierScale[i - 1]);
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
