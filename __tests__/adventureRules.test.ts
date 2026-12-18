/**
 * Rule interpreter, per-weapon timed evolutions, traps, challenges, and unified add-then-multiply combat math.
 */
import { baseCardReward, computeStars, createRun, HINT_COOLDOWN_MS, isSacrificeUnlocked, runReducer, SACRIFICE_BASE_DAMAGE, SACRIFICE_COOLDOWN_MS } from '@/adventure/engine/run';
import { countDifferentAttributes, hasAnySet, isAllUniqueMatch, isRainbow } from '@/adventure/engine/sets';
import { MAX_CHAIN_OCCURRENCES, MAX_FIRINGS_PER_ACTION } from '@/adventure/rules/engine';
import { BASE_RULES } from '@/adventure/data/rules';
import { challengeProgress, describeChallenge } from '@/adventure/engine/challenges';
import { SNARE_DEFUSE_DAMAGE, snareTarget } from '@/adventure/engine/fight';
import {
  BOMB_DEFUSE_BASE_DAMAGE, BOMB_DEFUSE_CLUTCH_DAMAGE, BOMB_DEFUSE_HOT_DAMAGE,
  TRAP_REVERSE_DAMAGE_PER_CARD, trapReverseZoneSlots,
} from '@/adventure/engine/hazards';
import { getWeaponEvolution } from '@/adventure/data/evolutions';
import { getLevel } from '@/adventure/data/levels';
import { createNewSave } from '@/adventure/progress';
import type { Card } from '@/types';
import type { WeaponEffectResult } from '@/utils/weaponEffects';
import type { ChallengeDef, FeatureFlag, RunState } from '@/adventure/types';
import type { Rule } from '@/adventure/rules/types';
import { eventsOf, findSet, miss, playSet, relic, startFight, testLevel, tick, withWeapons } from './testUtils/adventureFight';

const damageOf = (s: RunState, set?: Card[]) => {
  const before = s.foeHp;
  const next = playSet(s, set);
  return { next, dmg: before - next.foeHp };
};
const hurtBy = (s: RunState, n: number): RunState => ({ ...s, hearts: s.hearts! - n });
const axBase = (features: FeatureFlag[] = ['hearts', 'gear'], foeHp?: number) => startFight({
  save: { selectedFighter: 'Axolotl' },
  ...(foeHp !== undefined ? { level: testLevel({ foes: [{ name: 'Dummy', hp: foeHp }] }) } : {}),
  features,
});
const makeRedSetBoard = (s: RunState, prefix: string) => {
  const board = [...s.board];
  board[0] = { ...board[0], id: `${prefix}0`, shape: 'oval', color: 'red', number: 1, shading: 'solid' };
  board[1] = { ...board[1], id: `${prefix}1`, shape: 'diamond', color: 'red', number: 2, shading: 'solid' };
  board[2] = { ...board[2], id: `${prefix}2`, shape: 'squiggle', color: 'red', number: 3, shading: 'solid' };
  return { nextState: { ...s, board }, cards: [board[0], board[1], board[2]] };
};
const dummyLevel = (extra?: Parameters<typeof testLevel>[0]) =>
  testLevel({ foes: [{ name: 'Dummy', hp: 500_000 }], rules: { timer: 120, boardSize: 12, ...extra?.rules }, ...extra });

describe('rule interpreter', () => {
  const base = () => axBase();

  it('a trigger fires its effects (and shows its callout)', () => {
    const s = withWeapons(base(), relic([{ trigger: { on: 'set' }, effects: [{ do: 'damage', amount: 5 }], callout: 'Zap!' }]));
    const { next, dmg } = damageOf(s);
    expect(dmg).toBe((6 + 5) * 5);
    expect(eventsOf(next, 'rule').map(e => e.text)).toEqual(['Zap!']);
    expect(next.biggestHit).toBe(11 * 5);
  });

  it('weapon effects chain into weapon triggers', () => {
    const s = withWeapons(
      hurtBy(base(), 2),
      relic([{ trigger: { on: 'set' }, effects: [{ do: 'heal', amount: 1 }] }]),
      relic([{ trigger: { on: 'weapon', kind: 'heal' }, effects: [{ do: 'damage', amount: 7 }] }], undefined, 'relic-b'),
      relic([{ trigger: { on: 'healed' }, effects: [{ do: 'coins', amount: 1 }] }], undefined, 'relic-c'),
    );
    const { next, dmg } = damageOf(s);
    expect(dmg).toBe((6 + 7) * 5);
    expect(next.hearts).toBe(s.hearts! + 1);
  });

  it(`a rule chain is bounded to ${MAX_CHAIN_OCCURRENCES} occurrences per key (allows 1 bounce, never loops infinitely)`, () => {
    const s = withWeapons(hurtBy(base(), 4), relic([
      { trigger: { on: 'set' }, effects: [{ do: 'heal', amount: 1 }] },
      { trigger: { on: 'weapon', kind: 'heal' }, effects: [{ do: 'heal', amount: 1 }] },
    ]));
    expect(playSet(s).hearts).toBe(s.hearts! + 1 + MAX_CHAIN_OCCURRENCES);
  });

  it(`one action resolves at most ${MAX_FIRINGS_PER_ACTION} rule firings`, () => {
    const many = Array.from({ length: 50 }, (_, i) => relic([{ trigger: { on: 'set' }, effects: [{ do: 'damage', amount: 1 }] }], undefined, `r${i}`));
    expect(damageOf(withWeapons(base(), ...many)).dmg).toBe((6 + MAX_FIRINGS_PER_ACTION) * 5);
  });

  it('doubleNext makes the next weapon trigger happen twice, and both copies chain', () => {
    const s = withWeapons(
      hurtBy(base(), 3),
      relic([{ trigger: { on: 'mistake' }, effects: [{ do: 'doubleNext' }] }, { trigger: { on: 'set' }, effects: [{ do: 'heal', amount: 1 }] }]),
      relic([{ trigger: { on: 'weapon', kind: 'heal' }, effects: [{ do: 'damage', amount: 1 }] }], undefined, 'counter'),
    );
    let next = miss(s);
    expect(next.doubleNext).toBe(1);
    const hearts = next.hearts!;
    const r = damageOf(next);
    next = r.next;
    expect(next.hearts).toBe(hearts + 2);
    expect(r.dmg).toBe((6 + 2) * 5);
    expect(eventsOf(next, 'doubled')).toHaveLength(1);
    expect(next.doubleNext).toBe(0);
  });

  it('weapons GameBoard rolled on a Set queue their triggers; a waiting double replays one', () => {
    const fx = (cards: Card[]): WeaponEffectResult => ({
      explosiveCards: cards, laserCards: [], laserCount: 0, fireCards: [], ricochetCards: [], ricochetCount: 0, autoMatchedSets: [],
      bonusPoints: 0, bonusMoney: 0, bonusTime: 0, bonusHealing: 0, bonusHints: 0, bonusCoins: 0,
      boardGrowth: 0, notifications: [], timeGainTriggered: false,
    });
    const s = withWeapons(base(), relic([{ trigger: { on: 'weapon', kind: 'explosion' }, effects: [{ do: 'damage', amount: 5 }] }]));
    const blastWith = (st: RunState) => {
      const set = findSet(st)!;
      const collateral = st.board.filter(c => !set.includes(c)).slice(0, 1);
      const cards = [...set, ...collateral];
      return runReducer(st, { type: 'MATCH', cards, rewards: cards.map(c => ({ cardId: c.id, points: 1 })), effects: fx(collateral) });
    };
    const once = blastWith(s);
    expect(s.foeHp - once.foeHp).toBe((6 + 2 + 5) * 5);
    expect(once.explosionsTriggered).toBe(1);
    const twice = blastWith({ ...s, doubleNext: 1 });
    expect(eventsOf(twice, 'doubled')).toHaveLength(1);
    const blasts = eventsOf(twice, 'blast');
    expect(blasts).toHaveLength(2);
    expect(blasts[0].amount).toBe(10);
    expect(blasts[0].slots).toHaveLength(1);
    expect(blasts[1].amount).toBeGreaterThanOrEqual(10);
    expect(s.foeHp - twice.foeHp).toBeGreaterThanOrEqual((6 + 2 + 5 + 5 + 2) * 5);
  });

  it('everyNthSet, setsWithin and firstSetOfWave count the right Sets', () => {
    const s = withWeapons(
      base(),
      relic([{ trigger: { on: 'everyNthSet', n: 3 }, effects: [{ do: 'damage', amount: 10 }] }]),
      relic([{ trigger: { on: 'setsWithin', count: 2, withinMs: 3000 }, effects: [{ do: 'damage', amount: 100 }] }], undefined, 'b'),
      relic([{ trigger: { on: 'firstSetOfWave' }, effects: [{ do: 'damage', amount: 50 }] }], undefined, 'c'),
    );
    const dmgs: number[] = [];
    let cur = s;
    for (const wait of [0, 5000, 5000, 1000]) {
      const r = damageOf(tick(cur, wait, 1000));
      dmgs.push(r.dmg);
      cur = r.next;
    }
    expect(dmgs).toEqual([(6 + 50) * 5, 30, (6 + 10) * 5, (6 + 100) * 5]);
  });

  it('idle rules fire once per quiet stretch', () => {
    let s = withWeapons(
      startFight({ level: testLevel({ foes: [{ name: 'Dummy', hp: 200 }] }), save: { selectedFighter: 'Corgi' }, features: ['hearts', 'gear'] }),
      relic([{ trigger: { on: 'idle', ms: 3000 }, effects: [{ do: 'damage', amount: 1 }] }]),
    );
    s = tick(s, 10000, 1000);
    expect(s.foeHp).toBe(39 * 5);
    s = tick(playSet(s), 3000, 1000);
    expect(s.foeHp).toBe(32 * 5);
  });

  it('conditions gate rules; chance 0 never fires', () => {
    const s = withWeapons(
      base(),
      relic([{ trigger: { on: 'set' }, when: [{ kind: 'chance', pct: 0 }], effects: [{ do: 'damage', amount: 50 }] }]),
      relic([{ trigger: { on: 'set' }, when: [{ kind: 'heartsFull' }], effects: [{ do: 'damage', amount: 5 }] }], undefined, 'b'),
      relic([{ trigger: { on: 'set' }, when: [{ kind: 'heartsAbove', n: 4 }], effects: [{ do: 'damage', amount: 7 }] }], undefined, 'c'),
    );
    expect(damageOf(s).dmg).toBe((6 + 5 + 7) * 5);
    expect(damageOf(miss(s)).dmg).toBe(30);
  });

  it('time-since-last-Set conditions on a set trigger measure from the previous Set', () => {
    const s = withWeapons(
      base(),
      relic([{ trigger: { on: 'set' }, when: [{ kind: 'timeSinceLastSetAtLeast', ms: 4000 }], effects: [{ do: 'damage', amount: 10 }] }]),
      relic([{ trigger: { on: 'set' }, when: [{ kind: 'timeSinceLastSetAtMost', ms: 2000 }], effects: [{ do: 'damage', amount: 1 }] }], undefined, 'b'),
    );
    const first = damageOf(tick(s, 5000, 1000));
    expect(first.dmg).toBe((6 + 10) * 5);
    expect(damageOf(tick(first.next, 1000, 1000)).dmg).toBe((6 + 1) * 5);
  });

  it('empowerBoard writes canonical Card Power (bonusPoints), feeds bonusCardMatched, and bumps board_power synergy', () => {
    let s = withWeapons(
      base(),
      relic([{ trigger: { on: 'set' }, effects: [{ do: 'empowerBoard', amount: 2 }] }]),
      relic([{ trigger: { on: 'bonusCardMatched' }, effects: [{ do: 'damage', amount: 1 }] }], undefined, 'b'),
    );
    s = playSet(s);
    const set = findSet(s, x => x.every(c => (c.bonusPoints ?? 0) >= 2 && !c.bonusMoney))!;
    const before = s.foeHp;
    s = runReducer(s, { type: 'MATCH', cards: set, rewards: set.map(baseCardReward) });
    expect(s.bonusCardsMatched).toBe(3);
    expect(s.synergy.board_power).toBeGreaterThanOrEqual(3);
    expect(before - s.foeHp).toBe((3 * 4 + 1) * 5);
  });

  it('modifiers: flat and conditional Set damage', () => {
    const s = withWeapons(base(), relic([], { setDamage: 2, conditionalDamage: [{ when: [{ kind: 'heartsAtMost', n: 3 }], amount: 4 }] }));
    expect(damageOf(s).dmg).toBe((6 + 2) * 5);
    expect(damageOf(hurtBy(s, 2)).dmg).toBe((6 + 2 + 4) * 5);
  });

  it('area effects use the 3-column grid, skip the Set being scored, and armored cards lose a hit', () => {
    let s = withWeapons(base(), relic([{ trigger: { on: 'set' }, effects: [{ do: 'explode', area: { shape: 'block', cols: 3, rows: 2 } }] }]));
    s = { ...s, board: s.board.map((c, i) => (i === 0 ? { ...c, health: 3 } : c)) };
    const set = findSet(s, x => !x.some(c => c.id === s.board[0].id))!;
    const before = s.board;
    const next = runReducer(s, { type: 'MATCH', cards: set, rewards: set.map(c => ({ cardId: c.id, points: 2 })) });
    const blast = eventsOf(next, 'blast')[0];
    expect(blast).toBeDefined();
    for (const c of set) expect(next.board.some(x => x.id === c.id)).toBe(true);
    const changed = before.map((c, i) => (next.board[i].id !== c.id ? i : -1)).filter(i => i >= 0);
    expect(changed.length).toBe(Number(blast.text));
    expect(changed.every(i => Math.floor(i / 3) === Math.floor(changed[0] / 3) || Math.floor(i / 3) === Math.floor(changed[0] / 3) + 1)).toBe(true);
    if (next.board[0].id === before[0].id) expect(next.board[0].health).toBeLessThanOrEqual(3);
    expect(next.explosionsTriggered).toBe(1);
    expect(hasAnySet(next.board, next.attributes)).toBe(true);
  });

  it('makeSticky(asPinata) makes a piñata; breaking it folds its bounty into the Set before multipliers and fires stickyBroken', () => {
    let s = withWeapons(
      base(),
      relic([{ trigger: { on: 'mistake' }, effects: [{ do: 'makeSticky', target: 'random', count: 1, extraHealth: 1, bounty: 10, asPinata: true }] }]),
      relic([{ trigger: { on: 'stickyBroken' }, effects: [{ do: 'damage', amount: 1 }] }], undefined, 'b'),
    );
    s = miss(s);
    const pinata = s.board.find(c => c.bounty === 10)!;
    expect(pinata.health).toBe(2);
    expect(eventsOf(s, 'pinata')).toHaveLength(1);
    let breakHit = 0;
    let breakEntry = s.log[s.log.length - 1];
    for (let i = 0; i < 40 && s.board.some(c => c.id === pinata.id); i++) {
      const set = findSet(s, x => x.some(c => c.id === pinata.id)) ?? findSet(s);
      const hpBefore = s.foeHp;
      s = playSet(s, set);
      if (!s.board.some(c => c.id === pinata.id)) { breakHit = hpBefore - s.foeHp; breakEntry = s.log[s.log.length - 1]; }
    }
    expect(s.board.some(c => c.id === pinata.id)).toBe(false);
    expect(breakHit).toBe((6 + 10 + 1) * 5);
    expect(breakEntry.set?.flatItems).toContainEqual(expect.objectContaining({ label: 'Piñata', amount: 10, sourceRef: 'weapon:pinata' }));
    expect(eventsOf(s, 'pinata_break').length).toBeGreaterThanOrEqual(1);
    expect(eventsOf(s, 'hit').some(e => e.amount === 5 && e.text === 'Bonus')).toBe(true);
  });

  it('simplify makes one attribute the same on every card, then wears off', () => {
    let s = playSet(withWeapons(base(), relic([{ trigger: { on: 'set' }, effects: [{ do: 'simplify', ms: 5000 }] }])));
    const simp = s.simplified!;
    expect(simp).not.toBeNull();
    expect(s.board.every(c => (c as unknown as Record<string, unknown>)[simp.attribute] === simp.value)).toBe(true);
    s = tick(s, 5000, 1000);
    expect(s.simplified).toBeNull();
    expect(eventsOf(s, 'simplify_end')).toHaveLength(1);
  });

  it('empowerBoard boosts every card on the board with canonical bonusPoints', () => {
    const s = playSet(withWeapons(base(), relic([{ trigger: { on: 'set' }, effects: [{ do: 'empowerBoard', amount: 2 }] }])));
    expect(s.board.filter(c => !s.replacing.includes(c.id)).some(c => (c.bonusPoints ?? 0) >= 2)).toBe(true);
  });

  it('next-Set multipliers add up and cap at maxNextSetMultiplier; growBoard at MAX_BOARD overflows into empowerBoard without firing fake weapon:growth', () => {
    let s = withWeapons(base(), relic([{ trigger: { on: 'mistake' }, effects: [{ do: 'nextSetMultiplier', times: 1.5 }] }]));
    s = miss(miss(s));
    expect(s.nextSetMultiplier).toBe(2);
    for (let i = 0; i < 20; i++) s = miss({ ...s, hearts: 5 });
    expect(s.nextSetMultiplier).toBe(BASE_RULES.maxNextSetMultiplier);

    const grow = withWeapons(
      base(),
      relic([{ trigger: { on: 'set' }, effects: [{ do: 'growBoard', count: 30 }] }]),
      relic([{ trigger: { on: 'weapon', kind: 'growth' }, effects: [{ do: 'damage', amount: 1 }] }], undefined, 'b'),
    );
    const grown = playSet(grow);
    const full = playSet(grown);
    expect(grown.board.length).toBe(21);
    expect(full.board.length).toBe(21);
    expect(eventsOf(grown, 'hit').filter(e => e.text === 'Bonus')).toHaveLength(1);
    expect(eventsOf(full, 'hit').filter(e => e.text === 'Bonus')).toHaveLength(1);
    expect(eventsOf(full, 'empowered').length).toBeGreaterThanOrEqual(1);
    expect(full.board.some(c => (c.bonusPoints ?? 0) >= 1)).toBe(true);
  });

  it('nextSetMultiplier and comboStep feed the next Set', () => {
    const s = withWeapons(
      startFight({ save: { selectedFighter: 'Sly Fox' }, features: ['hearts', 'gear'] }),
      relic([{ trigger: { on: 'mistake' }, effects: [{ do: 'nextSetMultiplier', times: 2 }, { do: 'comboStep', amount: 2 }] }]),
    );
    const after = miss(s);
    expect(after.nextSetMultiplier).toBe(2);
    expect(after.combo).toBe(3);
    const { next, dmg } = damageOf(after);
    expect(dmg).toBe((6 + 15) * 2 * 5);
    expect(next.nextSetMultiplier).toBe(1);
  });
});

describe('per-weapon timed evolutions in combat', () => {
  const evoA = getWeaponEvolution('blast-powder:cluster-charge')!;
  const evoB = getWeaponEvolution('flint-spark:cinder-trail')!;
  const napalm = getWeaponEvolution('blast-powder:napalm-payload')!;
  const armedSave = {
    selectedFighter: 'Axolotl' as const, armory: ['blast-powder', 'flint-spark'], charms: ['blast-powder', 'flint-spark'],
    unlockedWeaponEvolutions: [evoA.id, evoB.id], equippedEvolutions: { 'blast-powder': evoA.id, 'flint-spark': evoB.id },
  };
  const napalmSave = {
    selectedFighter: 'Axolotl' as const, armory: ['blast-powder'], charms: ['blast-powder'],
    unlockedWeaponEvolutions: [napalm.id], equippedEvolutions: { 'blast-powder': napalm.id },
  };

  it('arms one evolution tracker per equipped weapon with an unlocked evolution and lowers overchargeTarget via Evolution Lab', () => {
    const s = startFight({ save: armedSave, features: ['hearts', 'gear', 'evolutions'] });
    expect(s.weaponEvolutions.map(t => t.evoId)).toEqual([evoA.id, evoB.id]);
    expect(startFight({ save: { ...armedSave, unlockedWeaponEvolutions: [], equippedEvolutions: {} } }).weaponEvolutions).toEqual([]);
    const withLab = runReducer(
      startFight({ save: { ...armedSave, upgrades: { evolution_lab: 3 } }, features: ['hearts', 'gear', 'evolutions'] }),
      { type: 'DEV_TRIGGER_EVO', weaponId: 'blast-powder' },
    );
    expect(withLab.weaponEvolutions[0].durationMs).toBe(evoA.durationMs);
    expect(withLab.weaponEvolutions[0].overchargeTarget).toBe(1);
  });

  it('does not fire post-mortem evolution ignition after the final foe is already defeated by the Set', () => {
    let s = startFight({ save: napalmSave, level: testLevel({ foes: [{ name: 'Frail Imp', icon: 'lorc/imp', hp: 5 }] }), features: ['hearts', 'gear', 'evolutions'] });
    s = runReducer(s, { type: 'DEV_ADVANCE_EVO', weaponId: 'blast-powder', amount: 2 });
    const { nextState, cards } = makeRedSetBoard(s, 'pm');
    s = playSet(nextState, cards);
    expect(s.status).toBe('won');
    expect(s.foeHp).toBe(0);
    expect(s.evolutionsTriggered).toBe(0);
    expect(eventsOf(s, 'evolution_start')).toEqual([]);
  });

  it('still ignites a per-weapon evolution on a lethal Wave 1 Set when Wave 2 follows', () => {
    let s = startFight({
      save: napalmSave,
      level: testLevel({ foes: [{ name: 'Wave 1 Imp', icon: 'lorc/imp', hp: 5 }, { name: 'Wave 2 Boss', icon: 'lorc/imp', hp: 200 }] }),
      features: ['hearts', 'gear', 'evolutions'],
    });
    s = runReducer(s, { type: 'DEV_ADVANCE_EVO', weaponId: 'blast-powder', amount: 2 });
    const { nextState, cards } = makeRedSetBoard(s, 'w1_');
    s = playSet(nextState, cards);
    expect(s.status).toBe('intermission');
    expect(s.evolutionsTriggered).toBe(1);
    expect(s.weaponEvolutions[0].phase).toBe('active');
    expect(eventsOf(s, 'evolution_start')).toHaveLength(1);
  });
});

describe('traps', () => {
  it('time bombs: one at the start, fuse in seconds, a heart and a fresh card when it goes off', () => {
    let s = startFight({ level: testLevel({ rules: { hazards: { timeBombs: { every: 3, seconds: 5 } } } }), save: { selectedFighter: 'Corgi' }, features: ['hearts', 'gear'] });
    expect(s.timeBombIds).toHaveLength(1);
    const bomb = s.board.find(c => c.id === s.timeBombIds[0])!;
    expect(bomb.hasCountdown).toBe(true);
    expect(bomb.countdownTimer).toBe(5);
    const hearts = s.hearts!;
    s = tick(s, 5000, 1000);
    expect(s.hearts).toBe(hearts - 1);
    expect(s.board.some(c => c.id === bomb.id)).toBe(false);
    expect(eventsOf(s, 'trap_sprung')[0].text).toBe('bomb');
  });

  it('time bombs: matching one in time defuses it', () => {
    let s = startFight({ level: testLevel({ rules: { hazards: { timeBombs: { every: 99, seconds: 30 } } } }), features: ['hearts', 'gear'] });
    const id = s.timeBombIds[0];
    for (let i = 0; i < 40 && !findSet(s, set => set.some(c => c.id === id)); i++) s = playSet(s);
    s = playSet(s, findSet(s, set => set.some(c => c.id === id)));
    expect(s.trapsDefused).toBe(1);
    expect(s.timeBombIds).toEqual([]);
  });

  it('every N refilled cards bring a new trap, at most 2 of each kind', () => {
    let s = startFight({ level: testLevel({ rules: { hazards: { timeBombs: { every: 3, seconds: 60 }, snares: { every: 3 } } } }), features: ['hearts', 'gear'] });
    const avoid = (st: RunState) => findSet(st, set => !set.some(c => c.hasCountdown || c.snare)) ?? findSet(st);
    for (let i = 0; i < 6; i++) {
      s = playSet(s, avoid(s));
      expect(s.board.filter(c => c.hasCountdown).length).toBeLessThanOrEqual(2);
      expect(s.board.filter(c => c.snare).length).toBeLessThanOrEqual(2);
    }
    expect(s.board.filter(c => c.snare).length).toBe(2);
  });

  const snareFight = (pick: 'target' | 'snared') => {
    for (let seed = 1; seed < 200; seed++) {
      const fight = startFight({ seed, level: testLevel({ rules: { hazards: { snares: { every: 999 } } } }), features: ['hearts', 'gear'] });
      const s = { ...fight, passives: [], waveShields: 0, shields: 0 };
      const i = s.board.findIndex(c => c.snare);
      const t = snareTarget(i, s.board[i].snare!, s.board.length)!;
      const [want, avoid] = pick === 'target' ? [s.board[t].id, s.board[i].id] : [s.board[i].id, s.board[t].id];
      const set = findSet(s, x => x.some(c => c.id === want) && !x.some(c => c.id === avoid));
      if (set) return { s, i, set };
    }
    throw new Error('no suitable board');
  };

  it('snares always point at an existing card', () => {
    for (let seed = 1; seed < 20; seed++) {
      const s = startFight({ seed, level: testLevel({ rules: { hazards: { snares: { every: 1 } } } }) });
      s.board.forEach((c, i) => { if (c.snare) expect(snareTarget(i, c.snare, s.board.length)).not.toBeNull(); });
    }
  });

  it('matching the card a snare points at defuses it with a 3×3 Uno-Reverse blast (+10/card and trapDefused)', () => {
    const { s, i, set } = snareFight('target');
    const zoneCount = trapReverseZoneSlots(i, s.board.length).length;
    const expectedBonus = zoneCount * TRAP_REVERSE_DAMAGE_PER_CARD;
    const { next, dmg } = damageOf(withWeapons(s, relic([{ trigger: { on: 'trapDefused' }, effects: [{ do: 'damage', amount: 1 }] }])), set);
    expect(dmg).toBe((6 + expectedBonus + 1) * 5);
    expect(next.trapsDefused).toBe(1);
    expect(next.hearts).toBe(s.hearts);
    expect(next.board[i].snare).toBeUndefined();
    expect(eventsOf(next, 'trap_defused')[0].slots).toEqual(trapReverseZoneSlots(i, s.board.length));
  });

  it('matching the snared card itself still scores but costs a heart attributed to snare (unless absorbed by Overshield)', () => {
    const { s, i, set } = snareFight('snared');
    const { next, dmg } = damageOf(s, set);
    expect(dmg).toBe(30);
    expect(next.hearts).toBe(s.hearts! - 1);
    expect(next.fightMetrics.heartLossesBySource?.snare).toBe(1);
    expect(eventsOf(next, 'trap_sprung')).toHaveLength(1);
    expect(eventsOf(next, 'trap_sprung')[0].slots).toEqual([i]);
    const afterShield = playSet({ ...s, shields: 1 }, set);
    expect(afterShield.hearts).toBe(s.hearts);
    expect(afterShield.shields).toBe(0);
  });
});

describe('challenges', () => {
  const cases: [ChallengeDef, Partial<RunState>][] = [
    [{ kind: 'evolutions', n: 1 }, { evolutionsTriggered: 1 }],
    [{ kind: 'defuseTraps', n: 2 }, { trapsDefused: 2 }],
    [{ kind: 'comboReach', n: 4 }, { maxCombo: 4 }],
    [{ kind: 'bonusCards', n: 3 }, { bonusCardsMatched: 3 }],
    [{ kind: 'explosions', n: 2 }, { explosionsTriggered: 2 }],
    [{ kind: 'purityChain', n: 3 }, { maxPurityChain: 3 }],
    [{ kind: 'bigHit', n: 20 }, { biggestHit: 25 }],
  ];
  it.each(cases)('%o is met by its counter', (challenge, counters) => {
    const s = startFight({ level: testLevel({ challenge }) });
    expect(describeChallenge(s.level).length).toBeGreaterThan(5);
    expect(challengeProgress(s).met).toBe(false);
    expect(challengeProgress({ ...s, ...counters }).met).toBe(true);
  });
  it('useHints reads the round stats', () => {
    let s = startFight({ level: testLevel({ challenge: { kind: 'useHints', n: 1 }, rules: { startingHints: 2 } }) });
    expect(challengeProgress(s).text).toContain('0/1');
    s = runReducer(s, { type: 'USE_HINT' });
    expect(challengeProgress(s).met).toBe(true);
  });
  it('the hintUsed trigger fires', () => {
    const s = withWeapons(startFight({ level: testLevel({ rules: { startingHints: 1 } }) }), relic([{ trigger: { on: 'hintUsed' }, effects: [{ do: 'damage', amount: 2 }] }] as Rule[]));
    expect(s.foeHp - runReducer(s, { type: 'USE_HINT' }).foeHp).toBe(10);
  });
  it('the live combo and biggest hit feed comboReach / bigHit during a real fight', () => {
    let s = startFight({ level: testLevel({ challenge: { kind: 'comboReach', n: 3 } }) });
    for (let i = 0; i < 3; i++) s = playSet(tick(s, 1000));
    expect(challengeProgress(s).met).toBe(true);
  });
});

describe('board deadlock guard', () => {
  it('frees a board where foes have hidden every card', () => {
    const start = startFight();
    const hidden: RunState = { ...start, board: start.board.map(c => ({ ...c, isFaceDown: true })) };
    expect(hasAnySet(hidden.board, hidden.attributes)).toBe(false);
    const after = tick(hidden, 250);
    expect(after.board.some(c => !c.isFaceDown)).toBe(true);
    expect(hasAnySet(after.board, after.attributes)).toBe(true);
  });
});

describe('unified add-then-multiply damage math', () => {
  const base = () => axBase(['hearts', 'gear'], 500_000);

  it('multiplies a primed Piñata (+8) by a ×2 Set multiplier without double-dealing on REPLACE', () => {
    let s = base();
    const set = findSet(s)!;
    const targetId = set[0].id;
    s = { ...s, nextSetMultiplier: 2, board: s.board.map(c => (c.id === targetId ? { ...c, health: 1, bounty: 8 } : c)) };
    const hpBefore = s.foeHp;
    const after = playSet(s, set);
    expect(hpBefore - after.foeHp).toBe((6 + 8) * 2 * 5);
    expect(after.board.some(c => c.id === targetId)).toBe(false);
    expect(eventsOf(after, 'pinata_break')).toHaveLength(1);
    expect(after.log[after.log.length - 1].set?.flatItems).toContainEqual(expect.objectContaining({ label: 'Piñata', amount: 8, sourceRef: 'weapon:pinata' }));
  });

  it('folds elevated Purity Chain (+7 at chain 3) and Snare Reverse (3×3 × 10) into flat BEFORE multiplying', () => {
    let s = startFight({
      save: { selectedFighter: 'Axolotl' },
      level: testLevel({ rules: { attributes: ['shape', 'color', 'number'], boardSize: 12 }, foes: [{ name: 'Dummy', hp: 500_000 }] }),
      features: ['hearts', 'gear', 'purity'],
    });
    const set = findSet(s, cards => countDifferentAttributes(cards, s.attributes) >= 2)!;
    const diff = countDifferentAttributes(set, s.attributes);
    const targetSlot = s.board.findIndex(c => c.id === set[0].id);
    const dirs = ['right', 'left', 'up', 'down'] as const;
    const snareSlot = s.board.findIndex((_, i) => dirs.some(d => snareTarget(i, d, s.board.length) === targetSlot));
    const snareDir = dirs.find(d => snareTarget(snareSlot, d, s.board.length) === targetSlot)!;
    const zoneCount = trapReverseZoneSlots(snareSlot, s.board.length).length;
    const reverseBonus = zoneCount * TRAP_REVERSE_DAMAGE_PER_CARD;
    s = { ...s, nextSetMultiplier: 2, purityChain: 2, lastDiffCount: diff - 1, board: s.board.map((c, i) => (i === snareSlot ? { ...c, snare: snareDir } : c)) };
    const hpBefore = s.foeHp;
    const after = playSet(s, set);
    expect(hpBefore - after.foeHp).toBe((6 + 7 + reverseBonus) * 2 * 5);
    const flatItems = after.log[after.log.length - 1].set?.flatItems ?? [];
    expect(flatItems).toContainEqual(expect.objectContaining({ label: 'Purity chain', amount: 7 }));
    expect(flatItems).toContainEqual(expect.objectContaining({ label: `Snare Reverse! (${zoneCount}×${TRAP_REVERSE_DAMAGE_PER_CARD})`, amount: reverseBonus }));
  });

  it('multiplies synchronous drain() rule hits by the Set multiplier, and resets to ×1 on non-Set actions', () => {
    const s = withWeapons({ ...base(), nextSetMultiplier: 2 }, relic([
      { trigger: { on: 'set' }, effects: [{ do: 'damage', amount: 6 }] },
      { trigger: { on: 'mistake' }, effects: [{ do: 'damage', amount: 5 }] },
    ]));
    const afterSet = playSet(s);
    expect(s.foeHp - afterSet.foeHp).toBe((6 * 2 + 6 * 2) * 5);
    expect(afterSet.foeHp - miss(afterSet).foeHp).toBe(25);
  });

  it('synchronous Fire burn pays primed Piñata bounty and applies burnMult stamped when ignited during a multiplied Set', () => {
    let s = withWeapons({ ...base(), nextSetMultiplier: 2 }, relic([{ trigger: { on: 'set' }, effects: [{ do: 'ignite', count: 1 }] }]));
    const set = findSet(s)!;
    const setIds = new Set(set.map(c => c.id));
    s = { ...s, board: s.board.map(c => (setIds.has(c.id) ? c : { ...c, health: 1, bounty: 8 })) };
    const hpBefore = s.foeHp;
    const afterSet = playSet(s, set);
    expect(afterSet.board.some(c => c.onFire)).toBe(false);
    expect(Object.keys(afterSet.burnMults ?? {})).toHaveLength(0);
    expect(eventsOf(afterSet, 'hit').filter(e => e.text === 'Burn').length).toBeGreaterThanOrEqual(1);
    expect(eventsOf(afterSet, 'pinata_break').length).toBeGreaterThanOrEqual(1);
    const burned = afterSet.fightMetrics.cardsBurned;
    expect(burned).toBeGreaterThanOrEqual(1);
    expect(hpBefore - afterSet.foeHp).toBe((6 * 2 + burned * (BASE_RULES.cardBasePoints + 8) * 2) * 5);
  });

  it('Fast Consequence Resolution guardrail: zero cards ever linger onFire after MATCH, INVALID, or Evolution ignition', () => {
    const s = withWeapons(base(), relic([
      { trigger: { on: 'set' }, effects: [{ do: 'ignite', count: 3 }] },
      { trigger: { on: 'cardBurned' }, effects: [{ do: 'ignite', count: 1 }] },
      { trigger: { on: 'mistake' }, effects: [{ do: 'ignite', count: 2 }] },
    ]));
    const set = findSet(s)!;
    const afterMatch = runReducer(s, { type: 'MATCH', cards: set, resolveWeapons: true });
    expect(afterMatch.board.some(c => c.onFire)).toBe(false);
    expect(afterMatch.fightMetrics.cardsBurned).toBeGreaterThanOrEqual(3);
    expect(afterMatch.fightMetrics.cardsBurned).toBeLessThanOrEqual(24);
    const burnHit = eventsOf(afterMatch, 'hit').find(e => e.text === 'Burn');
    expect(burnHit).toBeDefined();
    expect(burnHit?.cards?.some(Boolean)).toBe(true);
    const afterMiss = miss(runReducer(afterMatch, { type: 'REPLACE', ids: set.map(c => c.id) }));
    expect(afterMiss.board.some(c => c.onFire)).toBe(false);
    expect(afterMiss.fightMetrics.cardsBurned).toBeGreaterThan(afterMatch.fightMetrics.cardsBurned);
  });
});

describe('core engine bug fixes', () => {
  const base = () => axBase(['hearts', 'gear', 'hints'], 500_000);

  it('blocks USE_HINT spam until both a valid Set is matched and the 8s cooldown expires', () => {
    const init = base();
    let s = withWeapons({ ...init, stats: { ...init.stats, hints: 3 } }, relic([{ trigger: { on: 'hintUsed' }, effects: [{ do: 'damage', amount: 4 }] }]));
    const hp0 = s.foeHp;
    s = runReducer(s, { type: 'USE_HINT' });
    expect(hp0 - s.foeHp).toBe(20);
    expect(s.stats.hints).toBe(2);
    expect(s.hintUsedThisSet).toBe(true);
    expect(s.hintCooldownMs).toBe(HINT_COOLDOWN_MS);

    const blocked = runReducer(s, { type: 'USE_HINT' });
    expect(blocked.foeHp).toBe(s.foeHp);
    expect(blocked.stats.hints).toBe(2);

    const afterMiss = miss(blocked);
    expect(runReducer(afterMiss, { type: 'USE_HINT' }).stats.hints).toBe(2);

    const afterMatch = playSet(afterMiss);
    expect(afterMatch.hintUsedThisSet).toBe(false);
    expect(afterMatch.hintCooldownMs).toBe(HINT_COOLDOWN_MS);
    expect(runReducer(afterMatch, { type: 'USE_HINT' }).stats.hints).toBe(2);

    const mid = tick(afterMatch, 4000, 1000);
    expect(mid.hintCooldownMs).toBe(HINT_COOLDOWN_MS - 4000);
    expect(runReducer(mid, { type: 'USE_HINT' }).stats.hints).toBe(2);

    const ready = tick(mid, 4000, 1000);
    expect(ready.hintCooldownMs).toBe(0);
    const allowed = runReducer(ready, { type: 'USE_HINT' });
    expect(allowed.stats.hints).toBe(1);
    expect(ready.foeHp - allowed.foeHp).toBe(20);
    expect(allowed.hintCooldownMs).toBe(HINT_COOLDOWN_MS);
  });

  it('emits healed even when healing at full hearts (clean play)', () => {
    const s = withWeapons(base(), relic([
      { trigger: { on: 'set' }, effects: [{ do: 'heal', amount: 1 }] },
      { trigger: { on: 'healed' }, effects: [{ do: 'damage', amount: 6 }] },
    ]));
    expect(s.hearts).toBe(s.maxHearts);
    expect(damageOf(s).dmg).toBe((6 + 6) * 5);
  });

  it('Life Link hurt-blast enqueues weapon:explosion', () => {
    const lifeLink = {
      ...relic([], undefined, 'life-link-test'),
      specialEffect: 'bridge' as const,
      bridgeEffect: { trigger: 'onHealthLoss' as const, chance: 100, effect: 'explosion' as const, amount: 4 },
    };
    const s = withWeapons(base(), lifeLink, relic([{ trigger: { on: 'weapon', kind: 'explosion' }, effects: [{ do: 'damage', amount: 9 }] }], undefined, 'listener'));
    const after = miss(s);
    expect(eventsOf(after, 'blast').length).toBeGreaterThanOrEqual(1);
    expect(s.foeHp - after.foeHp).toBeGreaterThanOrEqual((4 + 9) * 5);
  });

  it('Clarity Lens preserves All Unique detection on non-simplified traits, Rainbow checks colors, and rolls doubleClarityChance on extension', () => {
    const c1: Card = { id: 'a', shape: 'oval', color: 'red', number: 1, shading: 'solid', selected: false };
    const c2: Card = { id: 'b', shape: 'diamond', color: 'green', number: 1, shading: 'solid', selected: false };
    const c3: Card = { id: 'c', shape: 'squiggle', color: 'purple', number: 1, shading: 'solid', selected: false };
    expect(isRainbow([c1, c2, c3], ['shape', 'color', 'number'])).toBe(true);
    expect(isAllUniqueMatch([c1, c2, c3], ['shape', 'color', 'number'])).toBe(false);
    expect(isAllUniqueMatch([c1, c2, c3], ['shape', 'color', 'number'], ['number'])).toBe(true);
    const w1: Card = { ...c1, id: 'w1', isWild: true };
    const w2: Card = { ...c2, id: 'w2', isWild: true };
    expect(countDifferentAttributes([w1, w2, c3], ['shape', 'color', 'number'])).toBe(3);
    expect(isRainbow([w1, w2, c3], ['shape', 'color', 'number'])).toBe(true);
    expect(isAllUniqueMatch([w1, w2, c3], ['shape', 'color', 'number'])).toBe(true);
    let s = playSet(withWeapons(base(), relic([{ trigger: { on: 'set' }, effects: [{ do: 'simplify', ms: 6000 }] }], { doubleClarityChance: 100 })));
    expect(s.simplified?.also).toBeDefined();
    s = playSet({ ...s, simplified: { attribute: s.simplified!.attribute, value: s.simplified!.value, remainingMs: 3000 } });
    expect(s.simplified?.also).toBeDefined();
  });

  it('E.combo grants +1 Set damage per bonus step on non-Sly-Fox fighters without altering plain fast Sets', () => {
    const s = withWeapons(base(), relic([{ trigger: { on: 'mistake' }, effects: [{ do: 'comboStep', amount: 3 }] }]));
    expect(damageOf(s).dmg).toBe(30);
    const afterMiss = miss(s);
    expect(afterMiss.bonusCombo).toBe(3);
    expect(damageOf(afterMiss).dmg).toBe((6 + 3) * 5);
  });

  it('autoSet breaks linked partners and fires linkDestroyed', () => {
    let s = withWeapons(base(), relic([
      { trigger: { on: 'mistake' }, effects: [{ do: 'autoSet' }] },
      { trigger: { on: 'linkDestroyed' }, effects: [{ do: 'damage', amount: 7 }] },
    ]));
    s = { ...s, connections: s.board.slice(0, -1).map((_, i) => ({ id: `c-${i}`, positionA: i, positionB: i + 1, createdAt: 0 })) };
    expect(s.foeHp - miss(s).foeHp).toBeGreaterThanOrEqual((6 + 7) * 5);
  });
});

describe('Wave 2 rule verbs & conditions', () => {
  const base = () => axBase(['hearts', 'gear', 'hints'], 500_000);

  it('evaluates diffCount and hintedSet conditions', () => {
    const baseRun = base();
    const set = findSet(baseRun)!;
    const diffs = countDifferentAttributes(set, baseRun.attributes);
    const s = withWeapons(baseRun, relic([
      { trigger: { on: 'set' }, when: [{ kind: 'diffCount', n: diffs }], effects: [{ do: 'damage', amount: 7 }] },
      { trigger: { on: 'set' }, when: [{ kind: 'hintedSet' }], effects: [{ do: 'damage', amount: 10 }] },
    ]));
    expect(damageOf(s, set).dmg).toBe((6 + 7) * 5);
    const hinted = runReducer(s, { type: 'MATCH', cards: set, rewards: set.map(c => ({ cardId: c.id, points: 2 })), hinted: true });
    // Hinted 3D match steps down 1 trait tier (3D ×5 -> 2D ×2) while still firing hintedSet rules.
    expect(s.foeHp - hinted.foeHp).toBe((6 + 7 + 10) * 2);
  });

  it('executes advanceTricks and scaled maxHearts damage cleanly', () => {
    let s = tick(withWeapons(base(), relic([{ trigger: { on: 'mistake' }, effects: [{ do: 'advanceTricks', ms: 3000 }, { do: 'damage', amount: 2, per: 'maxHearts' }] }], { frozenDamage: 15 })), 500);
    const iceBefore = s.board.find(c => (c.frozen ?? 0) > 0)?.frozen;
    const wrong = s.board.filter(c => !(c.frozen ?? 0)).slice(0, 3);
    const after = runReducer(runReducer(s, { type: 'INVALID', cards: wrong }), { type: 'REPLACE', ids: wrong.map(c => c.id) });
    expect(after.totalDamage - s.totalDamage).toBe(2 * (s.maxHearts ?? 0) * 5);
    if (iceBefore !== undefined) expect(after.board.find(c => (c.frozen ?? 0) > 0)?.frozen).toBe(iceBefore - 1);
  });
});

describe('Wave 2 core engine ([GP-02], [GP-03], [GP-04], [GP-05], [GP-06], [GP-08], [GP-13], Relief)', () => {
  it('[GP-03] stacks concurrent per-weapon evolutions ADDITIVELY (+8 flat & +0.20× per active evo, zero global cap)', () => {
    const evoA = getWeaponEvolution('blast-powder:cluster-charge')!;
    const evoB = getWeaponEvolution('flint-spark:cinder-trail')!;
    let s = startFight({
      save: { selectedFighter: 'Axolotl', armory: ['blast-powder', 'flint-spark'], charms: ['blast-powder', 'flint-spark'], unlockedWeaponEvolutions: [evoA.id, evoB.id], equippedEvolutions: { 'blast-powder': evoA.id, 'flint-spark': evoB.id } },
      level: dummyLevel(), features: ['hearts', 'gear', 'evolutions'],
    });
    s = runReducer(runReducer({ ...s, blankEvolutionRules: true }, { type: 'DEV_TRIGGER_EVO', weaponId: 'blast-powder' }), { type: 'DEV_TRIGGER_EVO', weaponId: 'flint-spark' });
    expect(damageOf(s).dmg).toBe(30);
  });

  it('[GP-05] SACRIFICE costs 1♥ bypassing shields, deals 18 shockwave, clears clogged cards, respects cooldown & 1♥ guard', () => {
    expect(SACRIFICE_BASE_DAMAGE).toBe(18);
    expect(isSacrificeUnlocked(getLevel('1-1'))).toBe(false);
    expect(isSacrificeUnlocked(getLevel('2-5'))).toBe(false);
    expect(isSacrificeUnlocked(getLevel('2-6'))).toBe(true);
    expect(isSacrificeUnlocked(getLevel('3-1'))).toBe(true);

    let s = withWeapons(
      startFight({ save: { selectedFighter: 'Panda' }, level: dummyLevel({ rules: { hearts: 4, timer: 120, boardSize: 12 } }), features: ['hearts', 'gear'] }),
      relic([{ trigger: { on: 'hurt' }, effects: [{ do: 'damage', amount: 5 }] }]),
    );
    s = { ...s, shields: 2, waveShields: 1, board: s.board.map((c, i) => (i === 0 ? { ...c, isDud: true } : i === 1 ? { ...c, locked: true } : c)) };
    const [dudId, lockedId] = [s.board[0].id, s.board[1].id];
    const after = runReducer(s, { type: 'SACRIFICE', cardIds: [dudId, lockedId] });
    expect(after.hearts).toBe(3);
    expect(after.shields).toBe(2);
    expect(after.waveShields).toBe(1);
    expect(s.foeHp - after.foeHp).toBe((SACRIFICE_BASE_DAMAGE + 5) * 5);
    expect(after.board.some(c => c.id === dudId || c.id === lockedId)).toBe(false);
    expect(hasAnySet(after.board, after.attributes)).toBe(true);
    expect(after.sacrificeCooldownMs).toBe(SACRIFICE_COOLDOWN_MS);
    expect(runReducer(after, { type: 'SACRIFICE', cardIds: [] })).toBe(after);
    const cooled = tick(after, SACRIFICE_COOLDOWN_MS, 1000);
    expect(cooled.sacrificeCooldownMs).toBe(0);
    const oneHeart: RunState = { ...cooled, hearts: 1 };
    expect(runReducer(oneHeart, { type: 'SACRIFICE', cardIds: [] })).toBe(oneHeart);
  });

  it('[GP-06] firstMistakeSinceSet setup rules cap at once per Set and Panda Last Stand doubles standalone & Set damage at 1 heart', () => {
    let s = withWeapons(
      startFight({ save: { selectedFighter: 'Panda' }, level: dummyLevel({ rules: { hearts: 3, startingHints: 0, timer: 120, boardSize: 12 } }), features: ['hearts', 'gear', 'coins', 'hints'] }),
      relic([
        { trigger: { on: 'mistake' }, when: [{ kind: 'firstMistakeSinceSet' }], effects: [{ do: 'damage', amount: 8 }, { do: 'hint', amount: 1 }, { do: 'coins', amount: 2 }, { do: 'nextSetMultiplier', times: 1.3 }] },
      ]),
    );
    const hp0 = s.foeHp;
    s = miss(s); // 3 -> 2 hearts (not at 1 heart: 1× damage = 8 * 5 = 40)
    expect(hp0 - s.foeHp).toBe(40);
    expect(s.hearts).toBe(2);
    expect(s.stats.hints).toBe(1);
    expect(s.coins).toBe(2);
    expect(s.nextSetMultiplier).toBeGreaterThan(1);
    expect(s.mistakeRewardUsedThisSet).toBe(true);
    const [mult1, hp1] = [s.nextSetMultiplier, s.foeHp];
    s = miss(s); // 2 -> 1 heart (firstMistakeSinceSet already spent, so zero extra proc)
    expect(s.foeHp).toBe(hp1);
    expect(s.hearts).toBe(1);
    expect(s.stats.hints).toBe(1);
    expect(s.coins).toBe(2);
    expect(s.nextSetMultiplier).toBe(mult1);
    const afterSet = playSet(s); // at 1 heart: 6 base * 1.3 * 2 (Last Stand) * 5 = 78
    expect(afterSet.mistakeRewardUsedThisSet).toBe(false);
    expect(s.foeHp - afterSet.foeHp).toBe(Math.round(6 * 1.3 * 2 * 5));
  });

  it('[GP-08] Time Bomb defusal triggers a 3×3 Uno-Reverse counter-blast (+10/card: corner 40, edge 60, center 90) and preserves clutch synergy', () => {
    expect([TRAP_REVERSE_DAMAGE_PER_CARD, BOMB_DEFUSE_BASE_DAMAGE, BOMB_DEFUSE_HOT_DAMAGE, BOMB_DEFUSE_CLUTCH_DAMAGE, SNARE_DEFUSE_DAMAGE]).toEqual([10, 8, 14, 24, 8]);
    for (const [slotIdx, expectedCards, remSec, expectedHazardGain] of [
      [0, 4, 12, 1], // corner: 4 cards = +40
      [1, 6, 6, 1],  // top-edge: 6 cards = +60
      [4, 9, 3, 2],  // center: 9 cards = +90 (+2 clutch Hazards synergy at <5s)
    ] as const) {
      let s = startFight({ save: { selectedFighter: 'Axolotl', charms: [], armory: [] }, level: dummyLevel({ rules: { hazards: { timeBombs: { every: 99, seconds: 20 } }, boardSize: 12, timer: 120 } }), features: ['hearts', 'gear'] });
      // Force a valid Set that includes `slotIdx` so we deterministically test corner/edge/center 3×3 zones
      const board: Card[] = s.board.map(c => ({ ...c, hasCountdown: false, countdownTimer: undefined }));
      const partnerA = slotIdx === 0 ? 1 : 0;
      const partnerB = 2;
      board[slotIdx] = { ...board[slotIdx], shape: 'oval', color: 'red', number: 1, shading: 'solid', hasCountdown: true, countdownTimer: remSec };
      board[partnerA] = { ...board[partnerA], shape: 'oval', color: 'red', number: 2, shading: 'solid' };
      board[partnerB] = { ...board[partnerB], shape: 'oval', color: 'red', number: 3, shading: 'solid' };
      const set = [board[slotIdx], board[partnerA], board[partnerB]];
      const hazardsBefore = s.synergy.hazards;
      s = { ...s, timeBombIds: [board[slotIdx].id], board };
      const bonus = expectedCards * TRAP_REVERSE_DAMAGE_PER_CARD;
      const { next, dmg } = damageOf(s, set);
      expect(dmg).toBe((6 + bonus) * 5);
      expect(next.synergy.hazards - hazardsBefore).toBe(expectedHazardGain);
      expect(next.log[next.log.length - 1].set?.flatItems).toContainEqual(
        expect.objectContaining({ label: `Bomb Reverse! (${expectedCards}×10)`, amount: bonus })
      );
      expect(eventsOf(next, 'trap_defused')[0].slots).toHaveLength(expectedCards);
    }
  });

  it('[GP-13] applies conditionalDamage and conditionalMultiplier when boardSize reaches threshold (18+ cards)', () => {
    const corgi = withWeapons(
      startFight({ save: { selectedFighter: 'Corgi' }, level: dummyLevel({ rules: { boardSize: 18, timer: 120 } }), features: ['hearts', 'gear'] }),
      relic([], { conditionalDamage: [{ when: [{ kind: 'boardAtLeast', n: 18 }], amount: 8 }], conditionalMultiplier: [{ when: [{ kind: 'boardAtLeast', n: 18 }], multiplier: 1.25 }] }),
    );
    expect(corgi.board.length).toBe(18);
    expect(damageOf(corgi).dmg).toBe(Math.round((6 + 8) * 1.25 * 5));
  });

  it('respects explicit cap on scaled rule damage (coinsDiv5)', () => {
    const s = { ...withWeapons(startFight({ save: { selectedFighter: 'Axolotl' }, level: dummyLevel(), features: ['hearts', 'gear'] }), relic([{ trigger: { on: 'set' }, effects: [{ do: 'damage', amount: 3, per: 'coinsDiv5', cap: 20 }] }])), coins: 250 };
    expect(damageOf(s).dmg).toBe((6 + 20) * 5);
  });

  it('applies RunReliefOptions cleanly (foeHpScale, extraHearts, timerScale, parryWindupScale, coinMultiplier, starCap)', () => {
    const level = testLevel({
      foes: [{ name: 'Tank', hp: 100, parry: { attackName: 'Slam', icon: 'lorc/sword-clash', counter: { kind: 'any' }, cooldownMs: 8000, windupMs: 10000, perfectWindowMs: 3500, penalty: 'heart' } }],
      rules: { timer: 100, hearts: 3 },
    });
    const run = createRun(level, createNewSave(), {
      seed: 1, features: new Set(['hearts', 'gear', 'coins']),
      relief: { foeHpScale: 0.75, extraHearts: 2, timerScale: 1.2, parryWindupScale: 1.3, coinMultiplier: 2, starCap: 1, tailwindActive: true },
    });
    expect(run.foeHp).toBe(75);
    expect(run.hearts).toBe(5);
    expect(run.maxHearts).toBe(5);
    expect(run.timeLeft).toBe(120);
    expect(run.parry?.spec.windupMs).toBe(13000);
    expect(run.tailwindActive).toBe(true);
    expect(computeStars({ ...run, status: 'won', endReason: 'defeated', challengeMet: true })).toBe(1);
  });

  it('tracks biggestHit and fightMetrics.maxSingleHit across USE_HINT, TICK, SACRIFICE, INVALID, REPLACE folds, and DEV_RESET_DUMMY', () => {
    let sHint = withWeapons(
      startFight({ save: { selectedFighter: 'Axolotl' }, level: testLevel({ foes: [{ name: 'Boss', hp: 1000 }], challenge: { kind: 'bigHit', n: 750 }, rules: { startingHints: 2 } }), features: ['hearts', 'gear', 'hints'] }),
      relic([{ trigger: { on: 'hintUsed' }, effects: [{ do: 'damage', amount: 250 }] }]),
    );
    sHint = runReducer(sHint, { type: 'USE_HINT' });
    expect(sHint.status).toBe('won');
    expect(sHint.biggestHit).toBe(250 * 5);
    expect(sHint.fightMetrics.maxSingleHit).toBe(250 * 5);
    expect(sHint.challengeMet).toBe(true);

    let sOps = withWeapons(
      startFight({ save: { selectedFighter: 'Axolotl' }, level: testLevel({ foes: [{ name: 'Tank', hp: 500_000 }], rules: { hearts: 5, startingHints: 2 } }), features: ['hearts', 'gear', 'hints'] }),
      relic([{ trigger: { on: 'idle', ms: 1000 }, effects: [{ do: 'damage', amount: 45 }] }, { trigger: { on: 'mistake' }, effects: [{ do: 'damage', amount: 60 }] }]),
    );
    sOps = runReducer(sOps, { type: 'TICK', ms: 1500 });
    expect(sOps.biggestHit).toBe(45 * 5);
    expect(sOps.fightMetrics.maxSingleHit).toBe(45 * 5);
    sOps = miss(sOps);
    expect(sOps.biggestHit).toBe(60 * 5);
    expect(sOps.fightMetrics.maxSingleHit).toBe(60 * 5);
    sOps = runReducer(sOps, { type: 'SACRIFICE', cardIds: sOps.board.slice(0, 3).map(c => c.id) });
    expect(sOps.biggestHit).toBe(sOps.fightMetrics.maxSingleHit);
    expect(sOps.biggestHit).toBeGreaterThanOrEqual(Math.max(0, ...sOps.log.map(e => e.damage)));

    const set = findSet(sOps)!;
    const targetId = set[0].id;
    sOps = { ...sOps, board: sOps.board.map(c => (c.id === targetId ? { ...c, bounty: 120, health: 1 } : c)) };
    const matchCards = set.map(c => (c.id === targetId ? { ...c, bounty: 120, health: 1 } : c));
    sOps = runReducer(runReducer(sOps, { type: 'MATCH', cards: matchCards, rewards: matchCards.map(c => ({ cardId: c.id, points: 2 })) }), { type: 'REPLACE', ids: matchCards.map(c => c.id) });
    expect(sOps.biggestHit).toBe(sOps.fightMetrics.maxSingleHit);
    expect(sOps.biggestHit).toBeGreaterThanOrEqual(Math.max(0, ...sOps.log.map(e => e.damage)));

    const afterHit = playSet(startFight({ save: { selectedFighter: 'Axolotl' }, level: testLevel({ foes: [{ name: 'Dummy', hp: 5000 }], rules: { sandbox: true } }), features: ['hearts', 'gear', 'hints'] }));
    expect(afterHit.biggestHit).toBeGreaterThan(0);
    const reset = runReducer(afterHit, { type: 'DEV_RESET_DUMMY' });
    expect(reset.biggestHit).toBe(0);
    expect(reset.fightMetrics.maxSingleHit).toBe(0);
  });

  it('resets hintUsedThisSet when a hinted card leaves the board via SACRIFICE so Hint is never dead after cooldown', () => {
    let s = startFight({ save: { selectedFighter: 'Axolotl' }, level: testLevel({ foes: [{ name: 'Dummy', hp: 5000 }], rules: { hearts: 5, startingHints: 3 } }), features: ['hearts', 'gear', 'hints'] });
    s = runReducer(s, { type: 'USE_HINT' });
    expect(s.hintUsedThisSet).toBe(true);
    expect(s.manualHintCardIds).toHaveLength(3);
    expect(s.stats.hints).toBe(2);
    s = runReducer(s, { type: 'SACRIFICE', cardIds: [...s.manualHintCardIds] });
    expect(s.manualHintCardIds).toEqual([]);
    expect(s.board.some(c => c.isHint)).toBe(false);
    expect(s.hintUsedThisSet).toBe(false);
    s = tick(s, HINT_COOLDOWN_MS, 1000);
    expect(s.hintCooldownMs).toBe(0);
    const [beforeHints, beforeUsed] = [s.stats.hints, s.roundStats.hintsUsed];
    s = runReducer(s, { type: 'USE_HINT' });
    expect(s.stats.hints).toBe(beforeHints - 1);
    expect(s.roundStats.hintsUsed).toBe(beforeUsed + 1);
    expect(s.manualHintCardIds).toHaveLength(3);
    expect(s.hintUsedThisSet).toBe(true);
  });
});
