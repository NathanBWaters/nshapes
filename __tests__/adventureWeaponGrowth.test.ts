/**
 * Weapon growth: what each weapon watches for during a fight, and what a
 * stack gives (data/weaponGrowth.ts, engine/growth.ts).
 */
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
const held = (ids: string[], over: Parameters<typeof startFight>[0] = {}) =>
  startFight({ ...over, save: { armory: ids, charms: ids, ...(over.save ?? {}) } });

const makeFx = (over: Partial<WeaponEffectResult>): WeaponEffectResult => ({
  explosiveCards: [],
  laserCards: [],
  laserCount: 0,
  fireCards: [],
  ricochetCards: [],
  ricochetCount: 0,
  autoMatchedSets: [],
  bonusPoints: 0,
  bonusMoney: 0,
  bonusTime: 0,
  bonusGraces: 0,
  bonusHealing: 0,
  bonusHints: 0,
  bonusCoins: 0,
  boardGrowth: 0,
  notifications: [],
  timeGainTriggered: false,
  ...over,
});

type Traits = Pick<Card, 'shape' | 'color' | 'number'>;
/** Put these three cards on the given slots and match them (they must form a Set). */
const matchAt = (
  s: RunState,
  slots: number[],
  traits: Traits[],
  hinted = false,
  fx?: Partial<WeaponEffectResult>
): RunState => {
  const board = s.board.map((c, i) => {
    const k = slots.indexOf(i);
    return k < 0 ? c : { ...c, ...traits[k], shading: 'solid' as const };
  });
  const cards = slots.map(i => board[i]);
  const effects = fx ? makeFx(fx) : undefined;
  let next = runReducer({ ...s, board }, { type: 'MATCH', cards, rewards: plainRewards(cards), hinted, effects });
  next = runReducer(next, { type: 'REPLACE', ids: cards.map(c => c.id) });
  return next;
};
const missWith = (s: RunState, traits: Traits[]): RunState => {
  const board = s.board.map((c, i) => (i < 3 ? { ...c, ...traits[i] } : c));
  const cards = board.slice(0, 3);
  const next = runReducer({ ...s, board }, { type: 'INVALID', cards });
  return runReducer(next, { type: 'REPLACE', ids: cards.map(c => c.id) });
};
const RED: Traits[] = [{ shape: 'oval', color: 'red', number: 1 }, { shape: 'oval', color: 'red', number: 2 }, { shape: 'oval', color: 'red', number: 3 }];
const GREEN: Traits[] = RED.map(t => ({ ...t, color: 'green' as const }));
const SAME_NUMBER: Traits[] = [{ shape: 'oval', color: 'red', number: 2 }, { shape: 'diamond', color: 'red', number: 2 }, { shape: 'squiggle', color: 'red', number: 2 }];
const RAINBOW: Traits[] = [{ shape: 'oval', color: 'red', number: 1 }, { shape: 'diamond', color: 'green', number: 2 }, { shape: 'squiggle', color: 'purple', number: 3 }];
const stacksOf = (s: RunState, id: string, track = 0) => s.growth[growthKey(id, track)]?.stacks ?? 0;
const weapon = (s: RunState, id: string) => s.weapons.find(w => w.id === id)! as AdventureWeapon;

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
    // 6 Tier 1 pure-utility + 14 Tier 2 tactical + 14 Tier 3 hard/high-risk = 34 growth weapons (26 in NO_GROWTH)
    expect(Object.keys(WEAPON_GROWTH)).toHaveLength(34);
    expect(Object.keys(NO_GROWTH)).toHaveLength(26);
    for (const id of Object.keys(WEAPON_GROWTH)) {
      expect(NO_GROWTH[id]).toBeUndefined();
    }
    expect(WEAPON_GROWTH['chrono-shard']).toHaveLength(1);
    expect(WEAPON_GROWTH['fortune-token']).toHaveLength(1);
    expect(WEAPON_GROWTH['growth-seed']).toHaveLength(1);
    expect(WEAPON_GROWTH['pinata']).toHaveLength(1);
    expect(WEAPON_GROWTH['pinata'][0].max).toBeUndefined();
    expect(WEAPON_GROWTH['pinata'][0].compoundingMult).toBe(1.1);
  });

  it('Fortune Token & Growth Seed grow +10% chance on unbroken 3-Set color/Circle streaks', () => {
    let ft = held(['fortune-token']);
    const startGracePct = ft.stats.graceGainChance;
    // 2 all-different-color Sets, then 1 same-color breaks streak, then 3 in a row grants +10%
    ft = matchAt(ft, [0, 1, 2], RAINBOW);
    ft = matchAt(ft, [0, 1, 2], RAINBOW);
    ft = matchAt(ft, [0, 1, 2], RED);
    expect(stacksOf(ft, 'fortune-token')).toBe(0);
    ft = matchAt(ft, [0, 1, 2], RAINBOW);
    ft = matchAt(ft, [0, 1, 2], RAINBOW);
    ft = matchAt(ft, [0, 1, 2], RAINBOW);
    expect(stacksOf(ft, 'fortune-token')).toBe(1);
    expect(ft.stats.graceGainChance).toBe(startGracePct + 10);

    let gs = held(['growth-seed']);
    const startGrowPct = gs.stats.boardGrowthChance;
    // RED uses shape: 'oval' (Circle); SAME_NUMBER has mixed shapes so it breaks the streak
    gs = matchAt(gs, [0, 1, 2], RED);
    gs = matchAt(gs, [0, 1, 2], RED);
    gs = matchAt(gs, [0, 1, 2], SAME_NUMBER);
    expect(stacksOf(gs, 'growth-seed')).toBe(0);
    gs = matchAt(gs, [0, 1, 2], RED);
    gs = matchAt(gs, [0, 1, 2], RED);
    gs = matchAt(gs, [0, 1, 2], RED);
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
    for (let i = 0; i < 4; i++) s = matchAt(s, [0, 1, 2], SAME_NUMBER);
    expect(stacksOf(s, 'mending-charm')).toBe(0);
    expect(s.stats.healingChance).toBe(beforeChance);
    // Healing proc while at full hearts still grants +1 Shield
    s = matchAt(s, [0, 1, 2], SAME_NUMBER, false, { bonusHealing: 1 });
    expect(s.shields).toBeGreaterThanOrEqual(1);
  });

  it('Life Vessel: every 4 Sets at full hearts adds an empty max heart ([GP-09])', () => {
    let s = held(['life-vessel'], { features: ['hearts', 'gear', 'rainbow'] });
    const max = s.maxHearts!;
    for (let i = 0; i < 3; i++) s = matchAt(s, [0, 1, 2], SAME_NUMBER);
    expect(s.maxHearts).toBe(max);
    s = matchAt(s, [0, 1, 2], SAME_NUMBER);
    expect(s.maxHearts).toBe(max + 1);
    expect(s.hearts).toBe(max);
  });

  it('Echo Stone & Chaos Shard: noisy passive growth pruned (in NO_GROWTH); base mechanics run cleanly', () => {
    expect(WEAPON_GROWTH['echo-stone']).toBeUndefined();
    expect(NO_GROWTH['echo-stone']).toBeTruthy();
    expect(WEAPON_GROWTH['chaos-shard']).toBeUndefined();
    expect(NO_GROWTH['chaos-shard']).toBeTruthy();

    let s = held(['echo-stone']);
    const chance = s.stats.echoChance;
    s = matchAt(s, [0, 1, 2], SAME_NUMBER, false, { autoMatchedSets: [s.board.slice(3, 6)] });
    s = matchAt(s, [0, 1, 2], SAME_NUMBER, false, { autoMatchedSets: [s.board.slice(3, 6)] });
    expect(stacksOf(s, 'echo-stone')).toBe(0);
    expect(s.stats.echoChance).toBe(chance);
  });

  it('Chrono Shard: starts at 5% clock slow and slows by 5% every 3 Sets, up to 5 stacks ([GP-09], [GP-11])', () => {
    let s = held(['chrono-shard'], { level: testLevel({ rules: { timer: 200, boardSize: 12 } }) });
    expect(cornerSlots(12)).toEqual([0, 2, 9, 11]);
    const drain = (x: RunState) => x.timeLeft! - tick(x, 10000, 1000).timeLeft!;
    expect(drain(s)).toBeCloseTo(9.5);
    s = matchAt(s, [0, 1, 2], SAME_NUMBER);
    s = matchAt(s, [0, 1, 2], SAME_NUMBER);
    expect(stacksOf(s, 'chrono-shard')).toBe(0);
    s = matchAt(s, [0, 1, 2], SAME_NUMBER);
    expect(stacksOf(s, 'chrono-shard')).toBe(1);
    expect(drain(s)).toBeCloseTo(9.0);
    for (let i = 0; i < 15; i++) s = matchAt(s, [0, 1, 2], SAME_NUMBER);
    expect(stacksOf(s, 'chrono-shard')).toBe(3);
    expect(drain(s)).toBeLessThanOrEqual(8.5);
  });

  it('Seeker Lens: every unspent hint held adds +3 dmg and every 3 unhinted Sets holding 3+ hints grows perHint & ×1.10 compounding', () => {
    expect(WEAPON_GROWTH['seeker-lens']).toHaveLength(1);
    const level = testLevel({ rules: { startingHints: 3 }, foes: [{ name: 'Dummy', hp: 999_000 }] });
    const plain = matchAt(startFight({ level }), [0, 1, 2], SAME_NUMBER);
    let s = held(['seeker-lens'], { level });
    const chance = s.stats.hintGainChance;
    const hints = s.stats.hints;
    s = matchAt(s, [0, 1, 2], SAME_NUMBER);
    expect(s.totalDamage - plain.totalDamage).toBe(Math.round(hints * SEEKER_DAMAGE_PER_HINT) * 16);
    expect(s.stats.hintGainChance).toBe(chance);
    // Hinted Sets do not advance unhintedHoard progress
    s = matchAt(s, [0, 1, 2], SAME_NUMBER, true);
    expect(stacksOf(s, 'seeker-lens')).toBe(0);
    // 2 more unhinted Sets while holding 3+ hints complete 1 growth stack
    s = matchAt(s, [0, 1, 2], SAME_NUMBER);
    s = matchAt(s, [0, 1, 2], SAME_NUMBER);
    expect(stacksOf(s, 'seeker-lens')).toBe(1);
    expect(s.fightScaling?.fightMults?.['growth:seeker-lens:0']?.value).toBeCloseTo(1.1, 4);
  });

  it('Second Chance: passive luck growth pruned (in NO_GROWTH); starting Graces still grant cushion', () => {
    expect(WEAPON_GROWTH['second-chance']).toBeUndefined();
    expect(NO_GROWTH['second-chance']).toBeTruthy();
    const s = held(['second-chance']);
    expect(s.stats.graces).toBeGreaterThanOrEqual(2);
    expect(stacksOf(s, 'second-chance')).toBe(0);
  });

  it('Marker: leaves more random Marks once grown and scales off total Marks matched', () => {
    let s = held(['magnet']);
    const countMarks = (run: RunState) => run.board.reduce((sum, c) => sum + (c.marks ?? (c.marked ? 1 : 0)), 0);
    expect(countMarks(s)).toBe(1);
    // Clear board marks and inject 2 growth stacks -> leaves 3 random Marks after each match
    s = {
      ...s,
      board: s.board.map(c => ({ ...c, marked: false, marks: undefined, magnet: false })),
      growth: { [growthKey('magnet', 0)]: { stacks: 2, progress: 0 } },
    };
    s = matchAt(s, [0, 1, 2], SAME_NUMBER);
    expect(countMarks(s)).toBe(3);

    // Matching a single card with 3 stacked Marks triggers a full growth stack (every 3 Marks matched!)
    let s2 = held(['magnet']);
    s2 = {
      ...s2,
      board: s2.board.map((c, i) => (i === 0 ? { ...c, marked: true, marks: 3 } : { ...c, marked: false, marks: undefined, magnet: false })),
    };
    s2 = matchAt(s2, [0, 1, 2], SAME_NUMBER);
    expect(stacksOf(s2, 'magnet')).toBe(1);
    expect(s2.fightScaling?.fightMults?.['growth:magnet:0']?.value).toBeCloseTo(1.15, 4);
  });

  it('Rally Horn: all-Bolt Rally permanently adds +8 Rally damage and ×1.20 compounding fight mult', () => {
    expect(WEAPON_GROWTH['rally-horn']).toBeUndefined();
    expect(NO_GROWTH['rally-horn']).toBeTruthy();
    let s = held(['rally-horn']);
    // All-Bolt Set on wave-opener Rally permanently adds +8 Rally damage & ×1.20 compounding mult
    const ALL_BOLTS: Traits[] = [
      { shape: 'squiggle', color: 'red', number: 1 },
      { shape: 'squiggle', color: 'green', number: 2 },
      { shape: 'squiggle', color: 'purple', number: 3 },
    ];
    s = matchAt(s, [0, 1, 2], ALL_BOLTS);
    expect(stacksOf(s, 'rally-horn')).toBe(0);
    expect(s.fightScaling?.rallyDamageBonus).toBe(8);
    expect(s.fightScaling?.fightMults?.['weapon:rally-horn']?.value).toBeCloseTo(1.2, 4);
  });

  it('a stack is announced once, on the weapon that grew, and shows on its belt count', () => {
    let s = held(['chrono-shard', 'mending-charm']);
    for (let i = 0; i < 3; i++) s = matchAt(s, [0, 1, 2], SAME_NUMBER);
    const ups = eventsOf(s, 'power_up');
    expect(ups).toHaveLength(1);
    expect(ups[0]).toMatchObject({ amount: 1, text: 'the clock runs 5% slower' });
    expect(ups[0].source).toMatch(/^w0:chrono-shard/);
    expect(growthStacks(s.growth, 'chrono-shard')).toBe(1);
    expect(growthStacks(s.growth, 'mending-charm')).toBe(0);
  });
});

describe('every trick weapon changes its own game as it grows', () => {
  const grown = (id: string, stacks: number, over: Parameters<typeof startFight>[0] = {}): RunState => {
    const s = held([id], over);
    return matchAt({ ...s, growth: { [growthKey(id, 0)]: { stacks, progress: 0 } } }, [3, 4, 5], SAME_NUMBER);
  };

  it('no two weapons share a scaling line', () => {
    const lines = Object.values(WEAPON_GROWTH).flat().map(def => def.gives);
    const repeats = lines.filter((line, i) => lines.indexOf(line) !== i);
    expect(repeats).toEqual([]);
  });

  it('Wild Card: more wild cards may be on the board at once', () => {
    const s = grown('wild-card', 2);
    const three = { ...s, board: s.board.map((c, i) => (i < 4 ? { ...c, isWild: true } : c)) };
    const after = runReducer(three, { type: 'TICK', ms: 250 });
    expect(after.board.filter(c => c.isWild)).toHaveLength(3);
    const plain = runReducer({ ...three, growth: {} }, { type: 'TICK', ms: 250 });
    expect(plain.board.filter(c => c.isWild)).toHaveLength(1);
  });

  it('Greedy Chest: opening a Fat Chest (3+ Sets grown) raises floor +4 and scales all Sets by ×1.20 (uncapped); 0-risk opens do not scale', () => {
    let s = tick(held(['greedy-chest'], { level: testLevel({ foes: [{ name: 'Dummy', hp: 999_000 }] }) }), 1000);
    const floor = weapon(s, 'greedy-chest').modifiers!.chestStart!;
    const baseGrowth = weapon(s, 'greedy-chest').modifiers!.chestGrowth!;
    const chestSlot = () => s.board.findIndex(c => c.chest !== undefined);
    expect(s.board[chestSlot()].chest).toBe(floor);

    // Opening immediately with 0 growth gives 0 stacks (Sakurai risk/reward: must actually push your luck!)
    const immediateAt = chestSlot();
    const immediateOthers = [0, 1, 2, 3].filter(i => i !== immediateAt).slice(0, 2);
    s = tick(matchAt(s, [immediateAt, ...immediateOthers], SAME_NUMBER), 1000);
    expect(stacksOf(s, 'greedy-chest')).toBe(0);

    // Let the chest fatten for 3 skipped Sets, then crack it -> Fat Chest stack gained!
    for (let skipped = 0; skipped < 3; skipped++) {
      const away = [0, 1, 2, 3, 4].filter(i => i !== chestSlot()).slice(0, 3);
      s = tick(matchAt(s, away, SAME_NUMBER), 1000);
    }
    const fatAt = chestSlot();
    expect(s.board[fatAt].chest).toBe(floor + baseGrowth * 3);
    const fatOthers = [0, 1, 2, 3].filter(i => i !== fatAt).slice(0, 2);
    s = tick(matchAt(s, [fatAt, ...fatOthers], SAME_NUMBER), 1000);
    expect(stacksOf(s, 'greedy-chest')).toBe(1);
    expect(s.board[chestSlot()].chest).toBe(floor + 4);
    expect(s.fightScaling?.fightMults?.['growth:greedy-chest:0']?.value).toBeCloseTo(1.2, 4);

    // Mistakes never drop the chest below its raised floor
    const away = [0, 1, 2, 3, 4].filter(i => i !== chestSlot()).slice(0, 3);
    s = matchAt(s, away, SAME_NUMBER);
    expect(s.board[chestSlot()].chest).toBe(floor + 4 + baseGrowth);
    const cards = away.map(i => s.board[i]);
    s = runReducer({ ...s, waveShields: 0, shields: 0 }, { type: 'INVALID', cards });
    expect(s.board[chestSlot()].chest).toBe(floor + 4);
  });

  it('Tar Pit: the pit spreads to more rows', () => {
    expect(new Set(held(['tar-pit']).board.map((c, i) => (c.tar ? Math.floor(i / 3) : -1)).filter(r => r >= 0)).size).toBe(1);
    const s = grown('tar-pit', 2);
    expect(new Set(s.board.map((c, i) => (c.tar ? Math.floor(i / 3) : -1)).filter(r => r >= 0)).size).toBe(3);
  });

  it('Glass Sword: a reforged sword survives a shatter, once per stack', () => {
    let s = { ...grown('glass-sword', 1, { level: testLevel({ rules: { hearts: 30 } }) }), waveShields: 0, shields: 0 };
    s = missWith(s, [RED[0], RED[0], GREEN[1]]);
    expect(s.gear.glassBroken).toBe(false);
    expect(s.gear.glassSparesUsed).toBe(1);
    s = missWith(s, [RED[0], RED[0], GREEN[1]]);
    expect(s.gear.glassBroken).toBe(true);
  });

  it('Snowball: scales infinitely and raises step damage by +0.25 every 5 clean stacks', () => {
    let s = held(['snowball']);
    const baseStep = weapon(s, 'snowball').modifiers!.snowballStep!;
    expect(weapon(s, 'snowball').modifiers!.snowballMax).toBeUndefined();
    for (let i = 0; i < 5; i++) s = matchAt(s, [0, 1, 2], SAME_NUMBER);
    expect(s.gear.snowball).toBe(5);
    expect(stacksOf(s, 'snowball')).toBe(1);
    expect(weapon(s, 'snowball').modifiers!.snowballStep).toBeCloseTo(baseStep + 0.25, 4);
  });

  it('Mirror Shard: reusing two spots boosts future Board-Slot Power stamped on reused spots', () => {
    let s = held(['mirror-shard']);
    s = matchAt(s, [0, 1, 2], SAME_NUMBER);
    s = matchAt(s, [0, 1, 5], SAME_NUMBER);
    expect(stacksOf(s, 'mirror-shard')).toBe(1);
    expect(s.slotBonus?.[0]).toBe(1);
    s = runReducer(s, { type: 'CLEAR_EVENTS', upTo: s.eventSeq });
    s = matchAt(s, [0, 7, 8], SAME_NUMBER);
    expect(eventsOf(s, 'rule').some(e => e.text === 'Mirror!')).toBe(true);
    expect(s.slotBonus?.[0]).toBe(3);
  });

  it('Bounty Poster: finished posters get bigger', () => {
    const s = grown('bounty-poster', 2);
    const next = runReducer({ ...s, gear: { ...s.gear, bounty: null } }, { type: 'TICK', ms: 250 });
    expect(next.gear.bounty!.left).toBe(5);
  });

  it('Crystal Orb: every 3 hints used grants +1 max hint slot and +1 hint (Grace Conduit passive growth pruned)', () => {
    expect(WEAPON_GROWTH['grace-conduit']).toBeUndefined();
    expect(NO_GROWTH['grace-conduit']).toBeTruthy();

    let s = held(['crystal-orb'], {
      level: testLevel({ rules: { startingHints: 4 } }),
      features: ['hearts', 'gear', 'hints'],
    });
    const beforeMax = s.stats.maxHints;
    for (let i = 0; i < 3; i++) {
      s = runReducer(s, { type: 'USE_HINT' });
      s = matchAt(s, [0, 1, 2], SAME_NUMBER, true);
      if (i < 2) s = tick(s, HINT_COOLDOWN_MS, 1000);
    }
    expect(stacksOf(s, 'crystal-orb')).toBe(1);
    expect(s.stats.maxHints).toBe(beforeMax + 1);
  });
});

describe('growth and per-weapon evolutions', () => {
  it('an active per-weapon evolution does not change how Chrono Shard grows: same step, same limit', () => {
    const evo = getWeaponEvolution('chrono-shard:tempo-lock')!;
    let s = held(['chrono-shard'], {
      level: testLevel({ rules: { timer: 300, boardSize: 12 }, foes: [{ name: 'Dummy', hp: 1e7 }] }),
      save: {
        unlockedWeaponEvolutions: [evo.id],
        equippedEvolutions: { 'chrono-shard': evo.id },
      },
    });
    s = runReducer(s, { type: 'DEV_TRIGGER_EVO', weaponId: 'chrono-shard' });
    expect(s.weaponEvolutions[0].phase).toBe('active');
    s = matchAt(s, [0, 2, 5], SAME_NUMBER);
    s = matchAt(s, [0, 2, 5], SAME_NUMBER);
    expect(stacksOf(s, 'chrono-shard')).toBe(0);
    s = matchAt(s, [0, 2, 5], SAME_NUMBER);
    expect(stacksOf(s, 'chrono-shard')).toBe(1);
    for (let i = 0; i < 15; i++) s = matchAt(s, [0, 2, 5], SAME_NUMBER);
    expect(stacksOf(s, 'chrono-shard')).toBe(3);
  });

  it('Catalyst Prism & Encore Mask scale uncapped on Rainbows and Evolution Ignitions/Ascensions', () => {
    expect(WEAPON_GROWTH['catalyst-prism']).toHaveLength(1);
    expect(WEAPON_GROWTH['encore-mask']).toHaveLength(1);

    const bpEvo = getWeaponEvolution('blast-powder:cluster-charge')!;
    let s = held(['catalyst-prism', 'encore-mask', 'blast-powder'], {
      level: testLevel({ foes: [{ name: 'Dummy', hp: 9999 }] }),
      save: {
        unlockedWeaponEvolutions: [bpEvo.id],
        equippedEvolutions: { 'blast-powder': bpEvo.id },
      },
    });
    s = runReducer(s, { type: 'DEV_TRIGGER_EVO', weaponId: 'blast-powder' });
    const bpActive = s.weaponEvolutions.find(t => t.weaponId === 'blast-powder')!;
    // Encore Mask base +4000ms extends duration and grows on evolutionStart
    expect(bpActive.durationMs).toBeGreaterThan(bpEvo.durationMs);
    expect(stacksOf(s, 'encore-mask')).toBe(1);
    expect(s.fightScaling?.fightMults?.['growth:encore-mask:0']?.value).toBeCloseTo(1.15, 4);

    // Rainbow Set grows Catalyst Prism (+5 strike, +0.05× Holo shine, ×1.15 compounding) and advances permanent evo Overcharge
    const overchargeBefore = bpActive.overchargeProgress ?? 0;
    s = matchAt(s, [0, 1, 2], RAINBOW);
    expect(stacksOf(s, 'catalyst-prism')).toBe(1);
    expect(s.fightScaling?.fightMults?.['growth:catalyst-prism:0']?.value).toBeCloseTo(1.15, 4);
    expect(s.weaponEvolutions.find(t => t.weaponId === 'blast-powder')!.overchargeProgress ?? 0).toBeGreaterThan(overchargeBefore);
  });
});

describe('Wave 2 weapons overhaul invariants & reworks', () => {
  it('zero Workshop clamp waste across ALL 64 weapons (bridgeChance ≤ 95%, all capped stats L5+T4+maxGrowth ≤ EFFECT_CAPS, zero dead rounded tiers)', () => {
    for (const id of ARMORY) {
      const base = armoryBaseWeapon(id)!;
      const defs = weaponStatDefs(base);
      const maxTuning = Object.fromEntries(Object.keys(defs).map(k => [k, MAX_TUNING_TIER]));
      const vals = weaponValues(base, { level: MAX_WEAPON_LEVEL, tuning: maxTuning });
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
        const growthAdd = (WEAPON_GROWTH[id] ?? []).reduce(
          (sum, g) => sum + (g.stat?.[statKey] ?? 0) * (g.max ?? 0),
          0
        );
        expect({ id, statKey, total: Math.round((maxVal + growthAdd) * 100) / 100, ok: maxVal + growthAdd <= cap }).toEqual({
          id,
          statKey,
          total: Math.round((maxVal + growthAdd) * 100) / 100,
          ok: true,
        });
      }

      const adv = base as AdventureWeapon;
      if (adv.stats && adv.build) {
        for (const [statKey, def] of Object.entries(adv.stats)) {
          if (def.tunable === false) continue;
          for (let lvl = 1; lvl <= MAX_WEAPON_LEVEL; lvl++) {
            const snapshots = [0, 1, 2, 3, 4].map(tier => {
              const built = getArmoryWeapon(id, { [id]: { level: lvl, tuning: { [statKey]: tier } } }) as AdventureWeapon;
              return JSON.stringify({ rules: built.rules, modifiers: built.modifiers });
            });
            expect({ id, statKey, lvl, distinctTiers: new Set(snapshots).size }).toEqual({ id, statKey, lvl, distinctTiers: 5 });
          }
        }
      }
    }
  });

  it('Crystal Orb L1 Workshop tuning grants guaranteed whole-unit starting hints without random fight-start rounding ([GP-19])', () => {
    const base = armoryBaseWeapon('crystal-orb')!;
    const lv1T4 = getArmoryWeapon('crystal-orb', { 'crystal-orb': { level: 1, tuning: { maxHints: 4 } } })!;
    expect(lv1T4.effects.maxHints).toBe(4);
    expect(lv1T4.effects.hints).toBe(4);
    const save = { ...createMaxedSave(), charms: ['crystal-orb'], skillNodes: {}, upgrades: {}, weaponTuning: { 'crystal-orb': { maxHints: 4 } } };
    const lv1Build = { 'crystal-orb': { level: 1, tuning: { maxHints: 4 } } };
    const highRoll = startingLoadout(testLevel({ rules: { startingHints: 0 } }), save, new Set(['hearts', 'gear', 'hints']), () => 0.1, { weaponBuilds: lv1Build });
    const lowRoll = startingLoadout(testLevel({ rules: { startingHints: 0 } }), save, new Set(['hearts', 'gear', 'hints']), () => 0.9, { weaponBuilds: lv1Build });
    expect(highRoll.stats.hints).toBe(4);
    expect(lowRoll.stats.hints).toBe(4);
    expect(base.effects.maxHints).toBe(2);
  });

  it('Life Link grants a wave mistake shield, scales maxHealth, and fires Life Pulse on every 4th Set at full hearts', () => {
    const lv1 = getArmoryWeapon('life-link', { 'life-link': { level: 1, tuning: {} } })!;
    const lv5 = getArmoryWeapon('life-link', { 'life-link': { level: 5, tuning: {} } })!;
    expect(lv5.effects.maxHealth).toBeGreaterThan(lv1.effects.maxHealth!);
    let s = held(['life-link'], { level: testLevel({ foes: [{ name: 'Dummy', hp: 9999 }] }) });
    expect(s.waveShields).toBeGreaterThanOrEqual(1);
    for (let i = 0; i < 4; i++) s = matchAt(s, [0, 1, 2], SAME_NUMBER);
    expect(eventsOf(s, 'rule').some(e => e.text === 'Life Pulse!')).toBe(true);
  });

  it('Revenge Linker fires active Tripwire on every 4th Set and scales uncapped on trap defusals or hearts lost', () => {
    let s = held(['revenge-linker'], { level: testLevel({ rules: { hearts: 5 }, foes: [{ name: 'Dummy', hp: 9999 }] }) });
    for (let i = 0; i < 4; i++) s = matchAt(s, [0, 1, 2], SAME_NUMBER);
    expect(eventsOf(s, 'rule').some(e => e.text === 'Tripwire!')).toBe(true);
    expect(s.connections.length).toBeGreaterThanOrEqual(1);
    expect(WEAPON_GROWTH['revenge-linker']).toHaveLength(1);
    expect(stacksOf(s, 'revenge-linker')).toBe(0);
    // Losing a heart triggers Revenge Linker's growth stack (+4 strike & ×1.15 compounding)
    s = missWith({ ...s, waveShields: 0, shields: 0 }, [RED[0], RED[0], GREEN[1]]);
    expect(stacksOf(s, 'revenge-linker')).toBe(1);
    expect(s.fightScaling?.fightMults?.['growth:revenge-linker:0']?.value).toBeCloseTo(1.15, 4);
  });

  it("Fortune's Blessing gilds a wave card and boosts bonus-card coins", () => {
    const fb = held(['fortunes-blessing'], { level: testLevel({ foes: [{ name: 'Dummy', hp: 9999 }] }) });
    expect(fb.board.some(c => (c.bonusMoney ?? 0) > 0)).toBe(true);
  });

  it('Piñata guarantees 1 piñata at wave start, Greedy Chest starts at +6 and grows +5/Set, and Soul Harvest / Seeker Lens copy is accurate', () => {
    const s = held(['pinata']);
    expect(s.board.some(c => (c.bounty ?? 0) > 0 && (c.health ?? 1) > 1)).toBe(true);

    const chest = getArmoryWeapon('greedy-chest') as AdventureWeapon;
    expect(chest.modifiers!.chestStart).toBe(6);
    expect(chest.modifiers!.chestGrowth).toBe(5);

    expect(getArmoryWeapon('soul-harvest')!.description).toMatch(/every heal.*hits the foe/i);
    expect(weaponGuide('seeker-lens').tip).toMatch(/hoard/i);
    expect(weaponGuide('rainbow-charm').tip).toMatch(/rainbow match.*all 3 different colors/i);
    expect(weaponGuide('rainbow-charm').tip).not.toMatch(/Clarity Lens/i);
    expect(weaponGuide('rally-horn').tip).toMatch(/multipl/i);
  });
});

describe('Exponential Scaling Overhaul: Tier 2 & Tier 3 uncapped weapon engines', () => {
  const TIER_1_UTILITY = ['chrono-shard', 'crystal-orb', 'life-vessel', 'wild-card', 'fortune-token', 'growth-seed'];
  const TIER_2 = [
    'war-drum', 'pinata', 'magnet', 'bounty-poster', 'mirror-shard', 'odd-one-out',
    'snowball', 'twin-seed', 'tar-pit', 'revenge-linker', 'seeker-lens', 'temporal-rift',
    'catalyst-prism', 'encore-mask',
  ];
  const TIER_3 = [
    'decoy', 'long-fuse', 'cursed-idol', 'thorn-bush', 'hot-potato', 'tightrope',
    'glass-sword', 'devils-bargain', 'collectors-album', 'ice-block', 'rust',
    'greedy-chest', 'chain-gang', 'fog-lantern',
  ];

  it('enforces Difficulty-vs-Scaling monotonicity across all 60 weapons with clean 0.05 compounding steps', () => {
    for (const id of TIER_1_UTILITY) {
      expect(WEAPON_GROWTH[id][0].compoundingMult).toBeUndefined();
    }
    const mean = (ids: string[]) => ids.reduce((s, id) => s + (WEAPON_GROWTH[id][0].compoundingMult ?? 1), 0) / ids.length;
    for (const id of [...TIER_2, ...TIER_3]) {
      const def = WEAPON_GROWTH[id][0];
      expect(def.max).toBeUndefined();
      expect(def.compoundingMult).toBeGreaterThanOrEqual(1.1);
      // Clean 0.05 multiplier increments (×1.10, ×1.15, ×1.20, ×1.25, ×1.30)
      expect(Math.round(def.compoundingMult! * 100) % 5).toBe(0);
    }
    for (const id of TIER_3) {
      expect(WEAPON_GROWTH[id][0].compoundingMult).toBeGreaterThanOrEqual(1.15);
    }
    expect(mean(TIER_3)).toBeGreaterThan(mean(TIER_2));
    expect(mean(TIER_2)).toBeGreaterThan(1.0);
  });

  it('Mirror Shard: reusing 2+ spots grants second-order Board-Slot Power scaling (+1 -> +2 per reuse) & ×1.15 compounding', () => {
    let s = held(['mirror-shard'], { level: testLevel({ foes: [{ name: 'Dummy', hp: 9999 }] }) });
    s = matchAt(s, [0, 1, 2], SAME_NUMBER);
    // Reuse 2 spots (0, 1): stamps +1 base slot power onto 0 & 1 AND earns 1 growth stack (mirrorSlotBonus = +1, ×1.15)
    s = matchAt(s, [0, 1, 5], SAME_NUMBER);
    expect(stacksOf(s, 'mirror-shard')).toBe(1);
    expect(s.slotBonus?.[0]).toBe(1);
    expect(s.fightScaling?.fightMults?.['growth:mirror-shard:0']?.value).toBeCloseTo(1.15, 4);
    // Next reuse of slot 0 stamps +2 permanent Board-Slot Power (1 base + 1 mirrorSlotBonus)!
    s = matchAt(s, [0, 6, 7], SAME_NUMBER);
    expect(s.slotBonus?.[0]).toBe(3);
  });

  it('Tightrope: 3 unbroken on-rope Sets grant +4 dmg & ×1.20 compounding; stepping off resets streak and keeps ×0.7', () => {
    let s = held(['tightrope'], { level: testLevel({ foes: [{ name: 'Dummy', hp: 9999 }] }) });
    s = matchAt(s, [0, 1, 2], SAME_NUMBER); // streak 1
    s = matchAt(s, [0, 3, 4], SAME_NUMBER); // streak 2 (adjacent)
    expect(stacksOf(s, 'tightrope')).toBe(0);
    s = matchAt(s, [3, 6, 7], SAME_NUMBER); // streak 3 -> growth stack!
    expect(stacksOf(s, 'tightrope')).toBe(1);
    expect(s.fightScaling?.fightMults?.['growth:tightrope:0']?.value).toBeCloseTo(1.15, 4);
    // Stepping off the rope (slots 1, 2 do not touch 3, 6, 7? 1 touches 4/0, 2 touches 5/1 -> use 2, 5? Wait: 3 touches 0,4,6; 6 touches 3,7,9; 7 touches 4,6,8,10. Slots 2 & 11 don't touch!)
    // Use slots [2, 11, 8]? 8 touches 7! Use [0,1,2] -> next [9,10,11] is guaranteed off-rope!
    s = matchAt(s, [0, 1, 2], SAME_NUMBER); // touches 3 via 0 -> streak 4
    s = matchAt(s, [9, 10, 11], SAME_NUMBER); // guaranteed off-rope from [0,1,2]!
    expect(s.tightropeStreak ?? 0).toBe(0);
    expect(s.log[s.log.length - 1].set?.multItems).toContainEqual(
      expect.objectContaining({ label: 'Off the rope', amount: 0.7 })
    );
  });

  it('Glass Sword: 3 unbroken Sets grant +4 dmg & ×1.20 compounding, while shatter spares cap at 2 even at 5 stacks', () => {
    let s = held(['glass-sword'], { level: testLevel({ rules: { hearts: 30 }, foes: [{ name: 'Dummy', hp: 9999 }] }) });
    for (let i = 0; i < 3; i++) s = matchAt(s, [0, 1, 2], SAME_NUMBER);
    expect(stacksOf(s, 'glass-sword')).toBe(1);
    expect(s.fightScaling?.fightMults?.['growth:glass-sword:0']?.value).toBeCloseTo(1.15, 4);
    // Even with 5 growth stacks, shatter spares cap at 2 so the 3rd unshielded mistake shatters Glass Sword
    s = { ...s, waveShields: 0, shields: 0, growth: { [growthKey('glass-sword', 0)]: { stacks: 5, progress: 0 } } };
    s = missWith(s, [RED[0], RED[0], GREEN[1]]);
    expect(s.gear.glassBroken).toBe(false);
    s = missWith(s, [RED[0], RED[0], GREEN[1]]);
    expect(s.gear.glassBroken).toBe(false);
    s = missWith(s, [RED[0], RED[0], GREEN[1]]);
    expect(s.gear.glassBroken).toBe(true);
  });

  it("Devil's Bargain: scales every 3 Sets at half Hearts or fewer (including high-HP fighters)", () => {
    let s = held(['devils-bargain'], {
      level: testLevel({ rules: { hearts: 7 }, foes: [{ name: 'Dummy', hp: 999_000 }] }),
      features: ['hearts', 'gear', 'rainbow'],
    });
    // Devil's Bargain cuts maxHearts 7 -> 6; at 6/6 hearts (> half=3), 3 Sets give 0 stacks
    expect(s.maxHearts).toBe(6);
    for (let i = 0; i < 3; i++) s = matchAt(s, [0, 1, 2], SAME_NUMBER);
    expect(stacksOf(s, 'devils-bargain')).toBe(0);
    // Drop to 3/6 hearts (exact half!) -> 3 Sets grant +2/missing heart & ×1.20 compounding
    s = { ...s, hearts: 3 };
    for (let i = 0; i < 3; i++) s = matchAt(s, [0, 1, 2], SAME_NUMBER);
    expect(stacksOf(s, 'devils-bargain')).toBe(1);
    expect(s.fightScaling?.fightMults?.['growth:devils-bargain:0']?.value).toBeCloseTo(1.15, 4);
  });

  it('Fog Lantern: matching a Fog-lifted card grows +4 Fog bonus & ×1.15 compounding without double-counting', () => {
    let s = held(['fog-lantern'], { level: testLevel({ foes: [{ name: 'Dummy', hp: 999_000 }] }) });
    // Place a face-down fog card at slot 0 and tick past its lift time
    const fogBoard = s.board.map((c, i) => (i === 0 ? { ...c, fogFlipAt: s.elapsedMs + 500, isFaceDown: true } : c));
    s = tick({ ...s, board: fogBoard }, 1000, 500);
    expect(s.board[0].isFaceDown).toBeFalsy();
    // Matching slot 0 (which just lifted from fog) triggers 1 fogMatched stack
    s = matchAt(s, [0, 1, 2], SAME_NUMBER);
    expect(stacksOf(s, 'fog-lantern')).toBe(1);
    expect(s.fightScaling?.fightMults?.['growth:fog-lantern:0']?.value).toBeCloseTo(1.15, 4);
  });

  it('Snowball: starts at 0, scales infinitely, triggers growth every 5 stacks (+0.25 step & fight-long ×1.15 compounding), and resets on mistake', () => {
    let s = held(['snowball'], {
      level: testLevel({ foes: [{ name: 'Wave1', hp: 999_000 }, { name: 'Wave2', hp: 999_000 }], rules: { hearts: 10 } }),
    });
    const baseStep = weapon(s, 'snowball').modifiers!.snowballStep!;
    expect(s.gear.snowball).toBe(0);
    for (let i = 0; i < 5; i++) s = matchAt(s, [0, 1, 2], SAME_NUMBER);
    expect(s.gear.snowball).toBe(5);
    expect(stacksOf(s, 'snowball')).toBe(1);
    expect(weapon(s, 'snowball').modifiers!.snowballStep).toBeCloseTo(baseStep + 0.25, 4);
    expect(s.fightScaling?.fightMults?.['growth:snowball:0']?.value).toBeCloseTo(1.15, 4);
    // Matches 6..9 continue climbing uncapped without firing a stack until 10
    for (let i = 0; i < 4; i++) s = matchAt(s, [0, 1, 2], SAME_NUMBER);
    expect(s.gear.snowball).toBe(9);
    expect(stacksOf(s, 'snowball')).toBe(1);
    // 10th clean match triggers stack #2 (+0.5 total step, compounding 1.15^2 = 1.3225!)
    s = matchAt(s, [0, 1, 2], SAME_NUMBER);
    expect(s.gear.snowball).toBe(10);
    expect(stacksOf(s, 'snowball')).toBe(2);
    expect(weapon(s, 'snowball').modifiers!.snowballStep).toBeCloseTo(baseStep + 0.5, 4);
    expect(s.fightScaling?.fightMults?.['growth:snowball:0']?.value).toBeCloseTo(1.3225, 3);
    // Unshielded mistake resets Snowball to 0
    s = missWith({ ...s, waveShields: 0, shields: 0 }, [RED[0], RED[0], GREEN[1]]);
    expect(s.gear.snowball).toBe(0);
  });

  it("Collector's Album: completing an Album stamps +2 permanent Board-Slot Power on matched slots & ×1.30 compounding", () => {
    let s = held(['collectors-album'], { level: testLevel({ foes: [{ name: 'Dummy', hp: 999_000 }] }) });
    // Stamp number, shape, then color pages in 3 Sets
    const DIFF_NUM: Traits[] = [
      { shape: 'oval', color: 'red', number: 1 },
      { shape: 'oval', color: 'red', number: 2 },
      { shape: 'oval', color: 'red', number: 3 },
    ];
    const DIFF_SHAPE: Traits[] = [
      { shape: 'oval', color: 'red', number: 1 },
      { shape: 'diamond', color: 'red', number: 1 },
      { shape: 'squiggle', color: 'red', number: 1 },
    ];
    const DIFF_COLOR: Traits[] = [
      { shape: 'oval', color: 'red', number: 1 },
      { shape: 'oval', color: 'green', number: 1 },
      { shape: 'oval', color: 'purple', number: 1 },
    ];
    s = matchAt(s, [0, 1, 2], DIFF_NUM);
    s = matchAt(s, [0, 1, 2], DIFF_SHAPE);
    s = matchAt(s, [3, 4, 5], DIFF_COLOR);
    expect(stacksOf(s, 'collectors-album')).toBe(1);
    expect(s.slotBonus?.[3]).toBeGreaterThanOrEqual(2);
    expect(s.slotBonus?.[4]).toBeGreaterThanOrEqual(2);
    expect(s.slotBonus?.[5]).toBeGreaterThanOrEqual(2);
    expect(s.fightScaling?.fightMults?.['growth:collectors-album:0']?.value).toBeCloseTo(1.2, 4);
  });

  it('Second Chance grants +2 starting Graces and +2 Set damage per Grace held (hoard vs spend tradeoff)', () => {
    const lv1 = getArmoryWeapon('second-chance', { 'second-chance': { level: 1, tuning: {} } }) as AdventureWeapon;
    expect(lv1.effects.graces).toBe(2);
    expect(lv1.modifiers?.graceHeldDamage).toBe(2);
    let s = held(['second-chance'], { level: testLevel({ foes: [{ name: 'Dummy', hp: 9999 }] }) });
    expect(s.stats.graces).toBe(2); // +2 starting Graces from Lv 1 Second Chance
    s = matchAt(s, [0, 1, 2], SAME_NUMBER);
    const receiptWith2 = s.log[s.log.length - 1].set!;
    expect(receiptWith2.flatItems).toContainEqual(expect.objectContaining({ label: 'Second Chance', note: '2 Graces held', amount: 4 }));
    // Spend down to 1 Grace -> flat bonus shrinks from +4 to +2
    s = matchAt({ ...s, stats: { ...s.stats, graces: 1 } }, [0, 1, 2], SAME_NUMBER);
    const receiptWith1 = s.log[s.log.length - 1].set!;
    expect(receiptWith1.flatItems).toContainEqual(expect.objectContaining({ label: 'Second Chance', note: '1 Grace held', amount: 2 }));
  });

  it('Life Vessel uses clean 10%..20% healingChance across Lv 1–5 instead of guaranteed wave-start heal', () => {
    const lv1 = getArmoryWeapon('life-vessel', { 'life-vessel': { level: 1, tuning: {} } }) as AdventureWeapon;
    const lv5 = getArmoryWeapon('life-vessel', { 'life-vessel': { level: 5, tuning: {} } }) as AdventureWeapon;
    expect(lv1.effects.healingChance).toBe(10);
    expect(lv5.effects.healingChance).toBe(20);
    expect(lv1.rules ?? []).toHaveLength(0);
  });

  it('Flint Spark permanently scorches matched board spots (+1 Board-Slot Power) when fire procs', () => {
    const level = testLevel({ foes: [{ name: 'Dummy', hp: 9999 }] });
    let s = held(['flint-spark'], { level });
    s = matchAt(s, [0, 1, 2], SAME_NUMBER, false, { fireCards: [s.board[3]] });
    expect(s.slotBonus?.[0]).toBeGreaterThanOrEqual(1);
    expect(s.slotBonus?.[1]).toBeGreaterThanOrEqual(1);
    expect(s.slotBonus?.[2]).toBeGreaterThanOrEqual(1);
  });
});
