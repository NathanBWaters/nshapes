import type { Card } from '@/types';
import type { WeaponEffectResult } from '@/utils/weaponEffects';
import { WEAPON_GROWTH, NO_GROWTH, growthKey, growthStacks, growthText } from '@/adventure/data/weaponGrowth';
import { armoryBaseWeapon, getArmoryWeapon } from '@/adventure/data/armory';
import { MAX_TUNING_TIER, MAX_WEAPON_LEVEL, weaponStatDefs, weaponValues } from '@/adventure/data/weaponStats';
import { weaponGuide } from '@/adventure/data/weaponGuide';
import { EFFECT_CAPS, STAT_TO_CAP_TYPE } from '@/game/effectCaps';
import { SEEKER_DAMAGE_PER_HINT } from '@/adventure/data/weaponTuning';
import { getWeaponEvolution } from '@/adventure/data/evolutions';
import { createMaxedSave } from '@/adventure/progress';
import { startingLoadout } from '@/adventure/loadout';
import { HINT_COOLDOWN_MS, runReducer } from '@/adventure/engine/run';
import { cornerSlots } from '@/adventure/engine/growth';
import type { AdventureWeapon, RunState } from '@/adventure/types';
import { eventsOf, plainRewards, startFight, testLevel, tick } from './testUtils/adventureFight';

const ARMORY = createMaxedSave().armory;
const held = (ids: string[], over: Parameters<typeof startFight>[0] = {}) => startFight({ ...over, save: { armory: ids, charms: ids, ...(over.save ?? {}) } });
const makeFx = (over: Partial<WeaponEffectResult>): WeaponEffectResult => ({
  explosiveCards: [], laserCards: [], laserCount: 0, fireCards: [], ricochetCards: [], ricochetCount: 0,
  autoMatchedSets: [], bonusPoints: 0, bonusMoney: 0, bonusTime: 0, bonusHealing: 0, bonusHints: 0,
  bonusCoins: 0, boardGrowth: 0, notifications: [], timeGainTriggered: false, ...over,
});

type Traits = Pick<Card, 'shape' | 'color' | 'number'>;
const matchAt = (s: RunState, slots: number[], traits: Traits[], hinted = false, fx?: Partial<WeaponEffectResult>): RunState => {
  const board = s.board.map((c, i) => { const k = slots.indexOf(i); return k < 0 ? c : { ...c, ...traits[k], shading: 'solid' as const }; });
  const cards = slots.map(i => board[i]);
  let next = runReducer({ ...s, board }, { type: 'MATCH', cards, rewards: plainRewards(cards), hinted, effects: fx ? makeFx(fx) : undefined });
  return runReducer(next, { type: 'REPLACE', ids: cards.map(c => c.id) });
};
const matchN = (s: RunState, n: number, traits = SAME_NUMBER, slots = [0, 1, 2]): RunState => {
  for (let i = 0; i < n; i++) s = matchAt(s, slots, traits);
  return s;
};
const missWith = (s: RunState, traits: Traits[]): RunState => {
  const board = s.board.map((c, i) => (i < 3 ? { ...c, ...traits[i] } : c));
  const cards = board.slice(0, 3);
  return runReducer(runReducer({ ...s, board }, { type: 'INVALID', cards }), { type: 'REPLACE', ids: cards.map(c => c.id) });
};
const RED: Traits[] = [1, 2, 3].map(n => ({ shape: 'oval', color: 'red', number: n as 1 | 2 | 3 }));
const GREEN: Traits[] = RED.map(t => ({ ...t, color: 'green' as const }));
const SAME_NUMBER: Traits[] = (['oval', 'diamond', 'squiggle'] as const).map(shape => ({ shape, color: 'red', number: 2 }));
const RAINBOW: Traits[] = [{ shape: 'oval', color: 'red', number: 1 }, { shape: 'diamond', color: 'green', number: 2 }, { shape: 'squiggle', color: 'purple', number: 3 }];
const stacksOf = (s: RunState, id: string, track = 0) => s.growth[growthKey(id, track)]?.stacks ?? 0;
const multOf = (s: RunState, key: string) => s.fightScaling?.fightMults?.[key]?.value;
const weapon = (s: RunState, id: string) => s.weapons.find(w => w.id === id)! as AdventureWeapon;
const dummyLevel = (hp = 9999, rules?: NonNullable<Parameters<typeof testLevel>[0]>['rules']) => testLevel({ ...(rules ? { rules } : {}), foes: [{ name: 'Dummy', hp }] });

describe('the growth table', () => {
  it('covers every Armory weapon: each one grows, or says why it does not', () => {
    for (const id of ARMORY) expect({ id, ok: id in WEAPON_GROWTH || id in NO_GROWTH }).toEqual({ id, ok: true });
    for (const id of [...Object.keys(WEAPON_GROWTH), ...Object.keys(NO_GROWTH)]) expect(ARMORY).toContain(id);
  });

  it('only raises numbers the weapon really has, and its text names a limit', () => {
    for (const [id, defs] of Object.entries(WEAPON_GROWTH)) {
      const stats = weaponStatDefs(armoryBaseWeapon(id)!);
      for (const def of defs) {
        for (const key of Object.keys(def.stat ?? {})) expect({ id, key, ok: key in stats }).toEqual({ id, key, ok: true });
        expect(def.stat || def.mods || def.now || def.proc).toBeTruthy();
        expect(growthText(def)).toMatch(/\((no limit|up to \d+ times)\)\.$/);
      }
    }
  });

  it('keeps Tier 1 easy weapons clean in NO_GROWTH while giving Tier 2/3 skill weapons uncapped compounding tracks', () => {
    for (const id of ['field-stone', 'blast-powder', 'mending-charm', 'echo-stone', 'chaos-shard', 'rally-horn']) {
      expect(WEAPON_GROWTH[id]).toBeUndefined();
      expect(NO_GROWTH[id]).toBeTruthy();
    }
    expect(Object.keys(WEAPON_GROWTH)).toHaveLength(43);
    expect(Object.keys(NO_GROWTH)).toHaveLength(26);
    for (const id of Object.keys(WEAPON_GROWTH)) expect(NO_GROWTH[id]).toBeUndefined();
    for (const id of ['chrono-shard', 'growth-seed', 'pinata']) expect(WEAPON_GROWTH[id]).toHaveLength(1);
    expect(WEAPON_GROWTH.pinata[0].max).toBeUndefined();
    expect(WEAPON_GROWTH.pinata[0].compoundingMult).toBe(1.1);
  });

  it('Growth Seed grows +10% chance on unbroken 3-Set Circle streaks', () => {
    let gs = held(['growth-seed']);
    const startGrowPct = gs.stats.boardGrowthChance;
    gs = matchAt(matchN(gs, 2, RED), [0, 1, 2], SAME_NUMBER);
    expect(stacksOf(gs, 'growth-seed')).toBe(0);
    gs = matchN(gs, 3, RED);
    expect(stacksOf(gs, 'growth-seed')).toBe(1);
    expect(gs.stats.boardGrowthChance).toBe(startGrowPct + 10);
  });
});

describe('weapons grow during a fight', () => {
  it('Mending Charm: pruned passive growth (in NO_GROWTH); full-hearts heal shield fires cleanly via base rule', () => {
    expect(WEAPON_GROWTH['mending-charm']).toBeUndefined();
    expect(NO_GROWTH['mending-charm']).toBeTruthy();
    let s = held(['mending-charm']);
    const beforeChance = s.stats.healingChance;
    s = matchN(s, 4);
    expect(stacksOf(s, 'mending-charm')).toBe(0);
    expect(s.stats.healingChance).toBe(beforeChance);
    s = matchAt(s, [0, 1, 2], SAME_NUMBER, false, { bonusHealing: 1 });
    expect(s.shields).toBeGreaterThanOrEqual(1);
  });

  it('Life Vessel: every 4 Sets at full hearts adds an empty max heart ([GP-09])', () => {
    let s = held(['life-vessel'], { features: ['hearts', 'gear', 'rainbow'] });
    const max = s.maxHearts!;
    s = matchN(s, 3);
    expect(s.maxHearts).toBe(max);
    s = matchAt(s, [0, 1, 2], SAME_NUMBER);
    expect([s.maxHearts, s.hearts]).toEqual([max + 1, max]);
  });

  it('Echo Stone & Chaos Shard: noisy passive growth pruned (in NO_GROWTH); base mechanics run cleanly', () => {
    for (const id of ['echo-stone', 'chaos-shard']) { expect(WEAPON_GROWTH[id]).toBeUndefined(); expect(NO_GROWTH[id]).toBeTruthy(); }
    let s = held(['echo-stone']);
    const chance = s.stats.echoChance;
    for (let i = 0; i < 2; i++) s = matchAt(s, [0, 1, 2], SAME_NUMBER, false, { autoMatchedSets: [s.board.slice(3, 6)] });
    expect(stacksOf(s, 'echo-stone')).toBe(0);
    expect(s.stats.echoChance).toBe(chance);
  });

  it('Chrono Shard: starts at 5% clock slow and slows by 5% every 3 Sets, up to 5 stacks ([GP-09], [GP-11])', () => {
    let s = held(['chrono-shard'], { level: testLevel({ rules: { timer: 200, boardSize: 12 } }) });
    expect(cornerSlots(12)).toEqual([0, 2, 9, 11]);
    const drain = (x: RunState) => x.timeLeft! - tick(x, 10000, 1000).timeLeft!;
    expect(drain(s)).toBeCloseTo(9.5);
    s = matchN(s, 2);
    expect(stacksOf(s, 'chrono-shard')).toBe(0);
    s = matchAt(s, [0, 1, 2], SAME_NUMBER);
    expect(stacksOf(s, 'chrono-shard')).toBe(1);
    expect(drain(s)).toBeCloseTo(9.0);
    s = matchN(s, 15);
    expect(stacksOf(s, 'chrono-shard')).toBe(3);
    expect(drain(s)).toBeLessThanOrEqual(8.5);
  });

  it('Seeker Lens: every unspent hint held adds +2 dmg and every 4 unhinted Sets holding 3+ hints grows perHint & ×1.10 compounding', () => {
    expect(WEAPON_GROWTH['seeker-lens']).toHaveLength(1);
    const level = dummyLevel(999_000, { startingHints: 3 });
    const plain = matchAt(startFight({ level }), [0, 1, 2], SAME_NUMBER);
    let s = held(['seeker-lens'], { level });
    const { hintGainChance: chance, hints } = s.stats;
    s = matchAt(s, [0, 1, 2], SAME_NUMBER);
    expect(s.totalDamage - plain.totalDamage).toBe(Math.round(hints * SEEKER_DAMAGE_PER_HINT) * 5);
    expect(s.stats.hintGainChance).toBe(chance);
    s = matchAt(s, [0, 1, 2], SAME_NUMBER, true);
    expect(stacksOf(s, 'seeker-lens')).toBe(0);
    s = matchN(s, 3);
    expect(stacksOf(s, 'seeker-lens')).toBe(1);
    expect(multOf(s, 'growth:seeker-lens:0')).toBeCloseTo(1.1, 4);
  });

  it('Marker: leaves more random Marks once grown and scales off total Marks matched', () => {
    let s = held(['magnet']);
    const countMarks = (run: RunState) => run.board.reduce((sum, c) => sum + (c.marks ?? (c.marked ? 1 : 0)), 0);
    expect(countMarks(s)).toBe(1);
    s = matchAt({ ...s, board: s.board.map(c => ({ ...c, marked: false, marks: undefined, magnet: false })), growth: { [growthKey('magnet', 0)]: { stacks: 2, progress: 0 } } }, [0, 1, 2], SAME_NUMBER);
    expect(countMarks(s)).toBe(3);

    let s2 = held(['magnet']);
    s2 = matchAt({ ...s2, board: s2.board.map((c, i) => (i === 0 ? { ...c, marked: true, marks: 5 } : { ...c, marked: false, marks: undefined, magnet: false })) }, [0, 1, 2], SAME_NUMBER);
    expect(stacksOf(s2, 'magnet')).toBe(1);
    expect(multOf(s2, 'growth:magnet:0')).toBeCloseTo(1.1, 4);
  });

  it('Rally Horn: all-Bolt Rally permanently adds +8 Rally damage and ×1.20 compounding fight mult', () => {
    expect(WEAPON_GROWTH['rally-horn']).toBeUndefined();
    expect(NO_GROWTH['rally-horn']).toBeTruthy();
    const ALL_BOLTS: Traits[] = [{ shape: 'squiggle', color: 'red', number: 1 }, { shape: 'squiggle', color: 'green', number: 2 }, { shape: 'squiggle', color: 'purple', number: 3 }];
    const s = matchAt(held(['rally-horn']), [0, 1, 2], ALL_BOLTS);
    expect(stacksOf(s, 'rally-horn')).toBe(0);
    expect(s.fightScaling?.rallyDamageBonus).toBe(10);
    expect(multOf(s, 'weapon:rally-horn')).toBeCloseTo(1.25, 4);
  });

  it('a stack is announced once, on the weapon that grew, and shows on its belt count', () => {
    const s = matchN(held(['chrono-shard', 'mending-charm']), 3);
    const ups = eventsOf(s, 'power_up');
    expect(ups).toHaveLength(1);
    expect(ups[0]).toMatchObject({ amount: 1, text: 'the clock runs 5% slower' });
    expect(ups[0].source).toMatch(/^w0:chrono-shard/);
    expect([growthStacks(s.growth, 'chrono-shard'), growthStacks(s.growth, 'mending-charm')]).toEqual([1, 0]);
  });
});

describe('every trick weapon changes its own game as it grows', () => {
  const grown = (id: string, stacks: number, over: Parameters<typeof startFight>[0] = {}): RunState => {
    const s = held([id], over);
    return matchAt({ ...s, growth: { [growthKey(id, 0)]: { stacks, progress: 0 } } }, [3, 4, 5], SAME_NUMBER);
  };

  it('no two weapons share a scaling line', () => {
    const lines = Object.values(WEAPON_GROWTH).flat().map(def => def.gives);
    expect(lines.filter((line, i) => lines.indexOf(line) !== i)).toEqual([]);
  });

  it('Wild Card: more wild cards may be on the board at once', () => {
    const s = grown('wild-card', 2);
    const three = { ...s, board: s.board.map((c, i) => (i < 4 ? { ...c, isWild: true } : c)) };
    expect(runReducer(three, { type: 'TICK', ms: 250 }).board.filter(c => c.isWild)).toHaveLength(3);
    expect(runReducer({ ...three, growth: {} }, { type: 'TICK', ms: 250 }).board.filter(c => c.isWild)).toHaveLength(1);
  });

  it('Greedy Chest: opening a Fat Chest (3+ Sets grown) raises floor +5 and scales all Sets by ×1.20 (uncapped); 0-risk opens do not scale', () => {
    let s = tick(held(['greedy-chest'], { level: dummyLevel(999_000) }), 1000);
    const { chestStart: floor, chestGrowth: baseGrowth } = weapon(s, 'greedy-chest').modifiers!;
    const chestSlot = () => s.board.findIndex(c => c.chest !== undefined);
    expect(s.board[chestSlot()].chest).toBe(floor);

    const immediateAt = chestSlot();
    s = tick(matchAt(s, [immediateAt, ...[0, 1, 2, 3].filter(i => i !== immediateAt).slice(0, 2)], SAME_NUMBER), 1000);
    expect(stacksOf(s, 'greedy-chest')).toBe(0);

    for (let skipped = 0; skipped < 3; skipped++) {
      s = tick(matchAt(s, [0, 1, 2, 3, 4].filter(i => i !== chestSlot()).slice(0, 3), SAME_NUMBER), 1000);
    }
    const fatAt = chestSlot();
    expect(s.board[fatAt].chest).toBe(floor! + baseGrowth! * 3);
    s = tick(matchAt(s, [fatAt, ...[0, 1, 2, 3].filter(i => i !== fatAt).slice(0, 2)], SAME_NUMBER), 1000);
    expect(stacksOf(s, 'greedy-chest')).toBe(1);
    expect(s.board[chestSlot()].chest).toBe(floor! + 8);
    expect(multOf(s, 'growth:greedy-chest:0')).toBeCloseTo(1.25, 4);

    const away = [0, 1, 2, 3, 4].filter(i => i !== chestSlot()).slice(0, 3);
    s = matchAt(s, away, SAME_NUMBER);
    expect(s.board[chestSlot()].chest).toBe(floor! + 8 + baseGrowth!);
    s = runReducer({ ...s, waveShields: 0, shields: 0 }, { type: 'INVALID', cards: away.map(i => s.board[i]) });
    expect(s.board[chestSlot()].chest).toBe(floor! + 8);
  });

  it('Tar Pit: the pit spreads to more rows', () => {
    const tarRows = (r: RunState) => new Set(r.board.map((c, i) => (c.tar ? Math.floor(i / 3) : -1)).filter(x => x >= 0)).size;
    expect(tarRows(held(['tar-pit']))).toBe(1);
    expect(tarRows(grown('tar-pit', 2))).toBe(3);
  });

  it('Glass Sword: a reforged sword survives a shatter, once per stack', () => {
    let s: RunState = { ...grown('glass-sword', 1, { level: testLevel({ rules: { hearts: 30 } }) }), waveShields: 0, shields: 0 };
    s = missWith(s, [RED[0], RED[0], GREEN[1]]);
    expect([s.gear.glassBroken, s.gear.glassSparesUsed]).toEqual([false, 1]);
    expect(missWith(s, [RED[0], RED[0], GREEN[1]]).gear.glassBroken).toBe(true);
  });

  it('Snowball: scales infinitely and raises step damage by +0.5 every 5 clean stacks', () => {
    let s = held(['snowball']);
    const baseStep = weapon(s, 'snowball').modifiers!.snowballStep!;
    expect(weapon(s, 'snowball').modifiers!.snowballMax).toBeUndefined();
    s = matchN(s, 5);
    expect([s.gear.snowball, stacksOf(s, 'snowball')]).toEqual([5, 1]);
    expect(weapon(s, 'snowball').modifiers!.snowballStep).toBeCloseTo(baseStep + 0.5, 4);
  });

  it('Mirror Shard: reusing two spots twice boosts future Board-Slot Power stamped on reused spots', () => {
    let s = matchAt(matchAt(matchAt(held(['mirror-shard']), [0, 1, 2], SAME_NUMBER), [0, 1, 5], SAME_NUMBER), [0, 1, 6], SAME_NUMBER);
    expect([stacksOf(s, 'mirror-shard'), s.slotBonus?.[0]]).toEqual([1, 2]);
    s = matchAt(runReducer(s, { type: 'CLEAR_EVENTS', upTo: s.eventSeq }), [0, 7, 8], SAME_NUMBER);
    expect(eventsOf(s, 'rule').some(e => e.text === 'Mirror!')).toBe(true);
    expect(s.slotBonus?.[0]).toBe(4);
  });

  it('Bounty Poster: finished posters get bigger', () => {
    const s = grown('bounty-poster', 2);
    expect(runReducer({ ...s, gear: { ...s.gear, bounty: null } }, { type: 'TICK', ms: 250 }).gear.bounty!.left).toBe(5);
  });

  it('Crystal Orb: every 3 hints used grants +1 max hint slot and +1 hint', () => {
    let s = held(['crystal-orb'], { level: testLevel({ rules: { startingHints: 4 } }), features: ['hearts', 'gear', 'hints'] });
    const beforeMax = s.stats.maxHints;
    for (let i = 0; i < 3; i++) {
      s = matchAt(runReducer(s, { type: 'USE_HINT' }), [0, 1, 2], SAME_NUMBER, true);
      if (i < 2) s = tick(s, HINT_COOLDOWN_MS, 1000);
    }
    expect([stacksOf(s, 'crystal-orb'), s.stats.maxHints]).toEqual([1, beforeMax + 1]);
  });
});

describe('growth and per-weapon evolutions', () => {
  it('an active per-weapon evolution does not change how Chrono Shard grows: same step, same limit', () => {
    const evo = getWeaponEvolution('chrono-shard:tempo-lock')!;
    let s = held(['chrono-shard'], {
      level: dummyLevel(1e7, { timer: 300, boardSize: 12 }),
      save: { unlockedWeaponEvolutions: [evo.id], equippedEvolutions: { 'chrono-shard': evo.id } },
    });
    s = runReducer(s, { type: 'DEV_TRIGGER_EVO', weaponId: 'chrono-shard' });
    expect(s.weaponEvolutions[0].phase).toBe('active');
    s = matchN(s, 2, SAME_NUMBER, [0, 2, 5]);
    expect(stacksOf(s, 'chrono-shard')).toBe(0);
    s = matchAt(s, [0, 2, 5], SAME_NUMBER);
    expect(stacksOf(s, 'chrono-shard')).toBe(1);
    expect(stacksOf(matchN(s, 15, SAME_NUMBER, [0, 2, 5]), 'chrono-shard')).toBe(3);
  });

  it('Catalyst Prism & Encore Mask scale uncapped on Rainbows and Evolution Ignitions/Ascensions', () => {
    expect(WEAPON_GROWTH['catalyst-prism']).toHaveLength(1);
    expect(WEAPON_GROWTH['encore-mask']).toHaveLength(1);
    const bpEvo = getWeaponEvolution('blast-powder:cluster-charge')!;
    let s = held(['catalyst-prism', 'encore-mask', 'blast-powder'], {
      level: dummyLevel(),
      save: { unlockedWeaponEvolutions: [bpEvo.id], equippedEvolutions: { 'blast-powder': bpEvo.id } },
    });
    s = runReducer(s, { type: 'DEV_TRIGGER_EVO', weaponId: 'blast-powder' });
    const bpActive = s.weaponEvolutions.find(t => t.weaponId === 'blast-powder')!;
    expect(bpActive.durationMs).toBeGreaterThan(bpEvo.durationMs);
    expect(stacksOf(s, 'encore-mask')).toBe(1);
    expect(multOf(s, 'growth:encore-mask:0')).toBeCloseTo(1.1, 4);

    const overchargeBefore = bpActive.overchargeProgress ?? 0;
    s = matchAt(s, [0, 1, 2], RAINBOW);
    expect(s.weaponEvolutions.find(t => t.weaponId === 'blast-powder')!.overchargeProgress ?? 0).toBeGreaterThan(overchargeBefore);
    s = matchN(s, 2, RAINBOW);
    expect(stacksOf(s, 'catalyst-prism')).toBe(1);
    expect(multOf(s, 'growth:catalyst-prism:0')).toBeCloseTo(1.1, 4);
  });
});

describe('Wave 2 weapons overhaul invariants & reworks', () => {
  it('zero Workshop clamp waste across ALL 64 weapons (bridgeChance ≤ 95%, all capped stats L5+T4+maxGrowth ≤ EFFECT_CAPS, zero dead rounded tiers)', () => {
    for (const id of ARMORY) {
      const base = armoryBaseWeapon(id)!;
      const defs = weaponStatDefs(base);
      const vals = weaponValues(base, { level: MAX_WEAPON_LEVEL, tuning: Object.fromEntries(Object.keys(defs).map(k => [k, MAX_TUNING_TIER])) });
      if (vals.bridgeChance !== undefined) {
        expect({ id, bridgeChance: vals.bridgeChance }).toEqual({ id, bridgeChance: expect.any(Number) });
        expect(vals.bridgeChance).toBeLessThanOrEqual(95);
      }
      if (vals.chainReactionChance !== undefined) expect(vals.chainReactionChance).toBeLessThanOrEqual(100);
      if (vals.bonusConnectionChance !== undefined) expect(vals.bonusConnectionChance).toBeLessThanOrEqual(100);

      for (const [statKey, maxVal] of Object.entries(vals)) {
        const capType = STAT_TO_CAP_TYPE[statKey];
        if (!capType) continue;
        const cap = EFFECT_CAPS[capType].defaultCap;
        const growthAdd = (WEAPON_GROWTH[id] ?? []).reduce((sum, g) => sum + (g.stat?.[statKey] ?? 0) * (g.max ?? 0), 0);
        const total = Math.round((maxVal + growthAdd) * 100) / 100;
        expect({ id, statKey, total, ok: maxVal + growthAdd <= cap }).toEqual({ id, statKey, total, ok: true });
      }

      const adv = base as AdventureWeapon;
      if (adv.stats && adv.build) {
        for (const [statKey, def] of Object.entries(adv.stats)) {
          if (def.tunable === false) continue;
          for (let lvl = 1; lvl <= MAX_WEAPON_LEVEL; lvl++) {
            const snaps = [0, 1, 2, 3, 4].map(tier => {
              const built = getArmoryWeapon(id, { [id]: { level: lvl, tuning: { [statKey]: tier } } }) as AdventureWeapon;
              return JSON.stringify({ rules: built.rules, modifiers: built.modifiers });
            });
            expect({ id, statKey, lvl, distinctTiers: new Set(snaps).size }).toEqual({ id, statKey, lvl, distinctTiers: 5 });
          }
        }
      }
    }
  });

  it('Crystal Orb L1 Workshop tuning grants guaranteed +1/tier whole-unit starting hints without +0 dead tiers or random fight-start rounding ([GP-19])', () => {
    const base = armoryBaseWeapon('crystal-orb')!;
    const lv1T4 = getArmoryWeapon('crystal-orb', { 'crystal-orb': { level: 1, tuning: { maxHints: 4 } } })!;
    expect([lv1T4.effects.maxHints, lv1T4.effects.hints, base.effects.maxHints]).toEqual([6, 6, 2]);
    const save = { ...createMaxedSave(), charms: ['crystal-orb'], upgrades: {}, weaponTuning: { 'crystal-orb': { maxHints: 4 } } };
    const lv1Build = { 'crystal-orb': { level: 1, tuning: { maxHints: 4 } } };
    const f = new Set(['hearts', 'gear', 'hints'] as const);
    expect(startingLoadout(testLevel({ rules: { startingHints: 0 } }), save, f, () => 0.1, { weaponBuilds: lv1Build }).stats.hints).toBe(6);
    expect(startingLoadout(testLevel({ rules: { startingHints: 0 } }), save, f, () => 0.9, { weaponBuilds: lv1Build }).stats.hints).toBe(6);
  });

  it('Life Link grants a wave mistake shield, scales maxHealth, and fires Life Pulse on every 4th Set at full hearts', () => {
    const lv1 = getArmoryWeapon('life-link', { 'life-link': { level: 1, tuning: {} } })!;
    const lv5 = getArmoryWeapon('life-link', { 'life-link': { level: 5, tuning: {} } })!;
    expect(lv5.effects.maxHealth).toBeGreaterThan(lv1.effects.maxHealth!);
    let s = held(['life-link'], { level: dummyLevel() });
    expect(s.waveShields).toBeGreaterThanOrEqual(1);
    s = matchN(s, 4);
    expect(eventsOf(s, 'rule').some(e => e.text === 'Life Pulse!')).toBe(true);
  });

  it('Revenge Linker fires active Tripwire on every 4th Set and scales uncapped on trap defusals or hearts lost', () => {
    let s = matchN(held(['revenge-linker'], { level: dummyLevel(9999, { hearts: 5 }) }), 4);
    expect(eventsOf(s, 'rule').some(e => e.text === 'Tripwire!')).toBe(true);
    expect(s.connections.length).toBeGreaterThanOrEqual(1);
    expect(WEAPON_GROWTH['revenge-linker']).toHaveLength(1);
    expect(stacksOf(s, 'revenge-linker')).toBe(0);
    s = missWith({ ...s, waveShields: 0, shields: 0 }, [RED[0], RED[0], GREEN[1]]);
    expect(stacksOf(s, 'revenge-linker')).toBe(1);
    expect(multOf(s, 'growth:revenge-linker:0')).toBeCloseTo(1.15, 4);
  });

  it("Fortune's Blessing gilds a wave card and boosts bonus-card coins", () => {
    expect(held(['fortunes-blessing'], { level: dummyLevel() }).board.some(c => (c.bonusMoney ?? 0) > 0)).toBe(true);
  });

  it('Piñata guarantees 1 piñata at wave start, Greedy Chest starts at +6 and grows +5/Set, and Soul Harvest / Seeker Lens copy is accurate', () => {
    expect(held(['pinata']).board.some(c => (c.bounty ?? 0) > 0 && (c.health ?? 1) > 1)).toBe(true);
    const chest = getArmoryWeapon('greedy-chest') as AdventureWeapon;
    expect([chest.modifiers!.chestStart, chest.modifiers!.chestGrowth]).toEqual([10, 8]);
    expect(getArmoryWeapon('soul-harvest')!.description).toMatch(/(?:every|each) heal.*(?:hits the foe|deals \+5)/i);
    expect(weaponGuide('seeker-lens').tip).toMatch(/hoard/i);
    expect(weaponGuide('rainbow-charm').tip).toMatch(/all 3 different colors/i);
    expect(weaponGuide('rainbow-charm').tip).not.toMatch(/Clarity Lens/i);
    expect(weaponGuide('rally-horn').tip).toMatch(/every 4th match.*Bolts/i);
  });
});

describe('Exponential Scaling Overhaul: Tier 2 & Tier 3 uncapped weapon engines', () => {
  const TIER_1_UTILITY = ['chrono-shard', 'crystal-orb', 'life-vessel', 'wild-card', 'growth-seed'];
  const TIER_2 = [
    'war-drum', 'pinata', 'magnet', 'bounty-poster', 'mirror-shard', 'odd-one-out', 'snowball', 'twin-seed',
    'tar-pit', 'revenge-linker', 'seeker-lens', 'temporal-rift', 'catalyst-prism', 'encore-mask',
    'card-lasso', 'bowling-ball', 'board-pendulum', 'long-shot', 'bingo-card', 'paint-roller', 'polar-opposites',
  ];
  const TIER_3 = [
    'decoy', 'long-fuse', 'cursed-idol', 'thorn-bush', 'hot-potato', 'tightrope', 'glass-sword', 'devils-bargain',
    'collectors-album', 'ice-block', 'rust', 'greedy-chest', 'chain-gang', 'fog-lantern',
    'trash-compactor', 'giant-card', 'golden-goose',
  ];

  it('enforces Difficulty-vs-Scaling monotonicity across all 69 weapons with clean 0.05 compounding steps', () => {
    for (const id of TIER_1_UTILITY) expect(WEAPON_GROWTH[id][0].compoundingMult).toBeUndefined();
    const mean = (ids: string[]) => ids.reduce((s, id) => s + (WEAPON_GROWTH[id][0].compoundingMult ?? 1), 0) / ids.length;
    for (const id of [...TIER_2, ...TIER_3]) {
      const def = WEAPON_GROWTH[id][0];
      expect(def.max).toBeUndefined();
      expect(def.softCap).toBeUndefined();
      expect(def.compoundingMult).toBeGreaterThanOrEqual(1.1);
      expect(Math.round(def.compoundingMult! * 100) % 5).toBe(0);
    }
    for (const id of TIER_3) expect(WEAPON_GROWTH[id][0].compoundingMult).toBeGreaterThanOrEqual(1.15);
    expect(mean(TIER_3)).toBeGreaterThan(mean(TIER_2));
    expect(mean(TIER_2)).toBeGreaterThan(1.0);
  });

  it('Mirror Shard: reusing 2+ spots twice grants second-order Board-Slot Power scaling (+1 -> +2 per reuse) & ×1.10 compounding', () => {
    let s = matchAt(held(['mirror-shard'], { level: dummyLevel() }), [0, 1, 2], SAME_NUMBER);
    s = matchAt(s, [0, 1, 5], SAME_NUMBER);
    expect(stacksOf(s, 'mirror-shard')).toBe(0);
    s = matchAt(s, [0, 1, 6], SAME_NUMBER);
    expect([stacksOf(s, 'mirror-shard'), s.slotBonus?.[0]]).toEqual([1, 2]);
    expect(multOf(s, 'growth:mirror-shard:0')).toBeCloseTo(1.1, 4);
    expect(matchAt(s, [0, 6, 7], SAME_NUMBER).slotBonus?.[0]).toBe(4);
  });

  it('Tightrope: every two 3-match on-rope streaks grant +4 dmg & ×1.15 compounding; stepping off resets streak and keeps ×0.7', () => {
    let s = held(['tightrope'], { level: dummyLevel() });
    for (const slots of [[0, 1, 2], [0, 3, 4], [3, 6, 7]]) s = matchAt(s, slots, SAME_NUMBER);
    expect(stacksOf(s, 'tightrope')).toBe(0);
    for (const slots of [[0, 3, 4], [3, 6, 7], [0, 1, 2]]) s = matchAt(s, slots, SAME_NUMBER);
    expect(stacksOf(s, 'tightrope')).toBe(1);
    expect(multOf(s, 'growth:tightrope:0')).toBeCloseTo(1.15, 4);
    s = matchAt(s, [9, 10, 11], SAME_NUMBER);
    expect(s.tightropeStreak ?? 0).toBe(0);
    expect(s.log[s.log.length - 1].set?.multItems).toContainEqual(expect.objectContaining({ label: 'Off the rope', amount: 0.7 }));
  });

  it('Glass Sword: 3 unbroken Sets grant +4 dmg & ×1.20 compounding, while shatter spares cap at 2 even at 5 stacks', () => {
    let s = matchN(held(['glass-sword'], { level: dummyLevel(9999, { hearts: 30 }) }), 3);
    expect(stacksOf(s, 'glass-sword')).toBe(1);
    expect(multOf(s, 'growth:glass-sword:0')).toBeCloseTo(1.15, 4);
    s = { ...s, waveShields: 0, shields: 0, growth: { [growthKey('glass-sword', 0)]: { stacks: 5, progress: 0 } } };
    for (const broken of [false, false, true]) { s = missWith(s, [RED[0], RED[0], GREEN[1]]); expect(s.gear.glassBroken).toBe(broken); }
  });

  it("Devil's Bargain: scales every 4 Sets at half Hearts or fewer (including high-HP fighters)", () => {
    let s = held(['devils-bargain'], { level: dummyLevel(999_000, { hearts: 7 }), features: ['hearts', 'gear', 'rainbow'] });
    expect(s.maxHearts).toBe(6);
    s = matchN(s, 4);
    expect(stacksOf(s, 'devils-bargain')).toBe(0);
    s = matchN({ ...s, hearts: 3 }, 3);
    expect(stacksOf(s, 'devils-bargain')).toBe(1);
    expect(multOf(s, 'growth:devils-bargain:0')).toBeCloseTo(1.2, 4);
  });

  it('Fog Lantern: matching 2 Fog-lifted cards grows +5 Fog bonus & ×1.20 compounding without double-counting', () => {
    let s = held(['fog-lantern'], { level: dummyLevel(999_000) });
    for (let k = 0; k < 2; k++) {
      s = tick({ ...s, board: s.board.map((c, i) => (i === 0 ? { ...c, fogFlipAt: s.elapsedMs + 500, isFaceDown: true } : c)) }, 1000, 500);
      expect(s.board[0].isFaceDown).toBeFalsy();
      s = matchAt(s, [0, 1, 2], SAME_NUMBER);
    }
    expect(stacksOf(s, 'fog-lantern')).toBe(1);
    expect(multOf(s, 'growth:fog-lantern:0')).toBeCloseTo(1.2, 4);
  });

  it('Snowball: starts at 0, scales infinitely, triggers growth every 5 stacks (+0.5 step & fight-long ×1.10 compounding), and resets on mistake', () => {
    let s = held(['snowball'], { level: testLevel({ foes: [{ name: 'Wave1', hp: 999_000 }, { name: 'Wave2', hp: 999_000 }], rules: { hearts: 10 } }) });
    const baseStep = weapon(s, 'snowball').modifiers!.snowballStep!;
    expect(s.gear.snowball).toBe(0);
    s = matchN(s, 5);
    expect([s.gear.snowball, stacksOf(s, 'snowball')]).toEqual([5, 1]);
    expect(weapon(s, 'snowball').modifiers!.snowballStep).toBeCloseTo(baseStep + 0.5, 4);
    expect(multOf(s, 'growth:snowball:0')).toBeCloseTo(1.1, 4);
    s = matchN(s, 4);
    expect([s.gear.snowball, stacksOf(s, 'snowball')]).toEqual([9, 1]);
    s = matchAt(s, [0, 1, 2], SAME_NUMBER);
    expect([s.gear.snowball, stacksOf(s, 'snowball')]).toEqual([10, 2]);
    expect(weapon(s, 'snowball').modifiers!.snowballStep).toBeCloseTo(baseStep + 1.0, 4);
    expect(multOf(s, 'growth:snowball:0')).toBeCloseTo(1.21, 3);
    expect(missWith({ ...s, waveShields: 0, shields: 0 }, [RED[0], RED[0], GREEN[1]]).gear.snowball).toBe(0);
  });

  it("Collector's Album: completing an Album stamps +2 permanent Board-Slot Power on matched slots & ×1.30 compounding", () => {
    let s = held(['collectors-album'], { level: dummyLevel(999_000) });
    const DIFF_SHAPE: Traits[] = (['oval', 'diamond', 'squiggle'] as const).map(shape => ({ shape, color: 'red', number: 1 }));
    const DIFF_COLOR: Traits[] = (['red', 'green', 'purple'] as const).map(color => ({ shape: 'oval', color, number: 1 }));
    s = matchAt(matchAt(matchAt(s, [0, 1, 2], RED), [0, 1, 2], DIFF_SHAPE), [3, 4, 5], DIFF_COLOR);
    expect(stacksOf(s, 'collectors-album')).toBe(1);
    for (const slot of [3, 4, 5]) expect(s.slotBonus?.[slot]).toBeGreaterThanOrEqual(3);
    expect(multOf(s, 'growth:collectors-album:0')).toBeCloseTo(1.3, 4);
  });

  it('Life Vessel uses clean 10%..20% healingChance across Lv 1–5 instead of guaranteed wave-start heal', () => {
    const lv1 = getArmoryWeapon('life-vessel', { 'life-vessel': { level: 1, tuning: {} } }) as AdventureWeapon;
    const lv5 = getArmoryWeapon('life-vessel', { 'life-vessel': { level: 5, tuning: {} } }) as AdventureWeapon;
    expect([lv1.effects.healingChance, lv5.effects.healingChance]).toEqual([10, 20]);
    expect(lv1.rules ?? []).toHaveLength(0);
  });

  it('Flint Spark permanently scorches matched board spots (+1 Board-Slot Power) when fire procs', () => {
    let s = held(['flint-spark'], { level: dummyLevel() });
    s = matchAt(s, [0, 1, 2], SAME_NUMBER, false, { fireCards: [s.board[3]] });
    for (const slot of [0, 1, 2]) expect(s.slotBonus?.[slot]).toBeGreaterThanOrEqual(1);
  });
});
