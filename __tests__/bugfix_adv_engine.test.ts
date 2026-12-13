/**
 * Regression test suite for Adventure Engine, Rules, and Balance bug fixes (`BUG-ENG-01`..`BUG-ENG-28`).
 */
import type { Card } from '@/types';
import { getArmoryWeapon } from '@/adventure/data/armory';
import { getWeaponEvolution } from '@/adventure/data/evolutions';
import { getFinaleBossLevel } from '@/adventure/data/levels';
import { computeClearScore } from '@/adventure/balance/gauntlet';
import { chooseSet } from '@/adventure/engine/bot';
import { BOTS } from '@/adventure/engine/botProfiles';
import { explainStarBreakdown } from '@/adventure/engine/challenges';
import { buildDamageStory } from '@/adventure/engine/damageStory';
import { setAdvancesChargingEvo } from '@/adventure/engine/evolutions';
import { begin, ensureBoardHasSet, finish, igniteCardSlots, removeBoardSlots, shrinkBoard, simplify, type FightHooks } from '@/adventure/engine/fight';
import { advanceTricks } from '@/adventure/engine/gear';
import { setWouldGrow } from '@/adventure/engine/growth';
import { applyParryWindowBonus, applyUnparriedStrike, isInPerfectWindow, perfectWindowBounds } from '@/adventure/engine/parry';
import { endStorm, isCardWhiteHotEmber } from '@/adventure/engine/passives';
import { synthesizeHighlightSnapshot } from '@/adventure/engine/replay';
import { createRun, runReducer } from '@/adventure/engine/run';
import { allSets } from '@/adventure/engine/sets';
import { shadeBoard, triggerShading } from '@/adventure/engine/surge';
import { WEAPON_GROWTH, growthKey } from '@/adventure/data/weaponGrowth';
import type { FightReplayData } from '@/adventure/history';
import type { FeatureFlag, FightLogEntry, LevelRules, ParrySpec, RunState } from '@/adventure/types';
import { eventsOf, findSet, plainRewards, playSet, relic, startFight, testLevel, testSave, tick, withWeapons } from './testUtils/adventureFight';

const mkCard = (id: string, shape: Card['shape'], color: Card['color'], number: Card['number'], extra: Partial<Card> = {}): Card =>
  ({ id, shape, color, number, shading: 'solid', selected: false, ...extra });
const NOOP_HOOKS: FightHooks = { autoSet: () => false, burnPending: () => 0 };
const detRng = { state: 1, next: () => 0, int: () => 0, pick: <T,>(xs: readonly T[]): T => xs[0], shuffle: <T,>(xs: readonly T[]): T[] => [...xs] };
const axStart = (hp = 500, rules?: Partial<LevelRules>, features: FeatureFlag[] = ['hearts', 'gear']) =>
  startFight({ save: { selectedFighter: 'Axolotl' }, level: testLevel({ foes: [{ name: 'Dummy', hp }], ...(rules ? { rules } : {}) }), features });
const findGrowthWeapon = (testName: string) =>
  Object.entries(WEAPON_GROWTH).find(([, tracks]) => tracks.some(t => t.watch.on === 'set' && t.watch.test === testName))?.[0];
const parrySpec = (extra: Partial<ParrySpec> = {}): ParrySpec => ({
  attackName: 'Swipe', icon: 'lorc/sword-clash', counter: { kind: 'any' }, cooldownMs: 5000,
  windupMs: 10000, perfectWindowMs: 2000, penalty: 'heart', ...extra,
});

describe('BUG-ENG-01: autoSet preserves full-board geometry and connection indices when d.replacing is non-empty', () => {
  it('breaks the exact linked partner of an Echo Set instead of a shifted unrelated slot', () => {
    let s = withWeapons(axStart(500), relic([{ trigger: { on: 'firstSetOfWave' }, effects: [{ do: 'autoSet' }] }], undefined, 'echo-trigger'));
    const board: Card[] = [
      mkCard('p0', 'oval', 'red', 1), mkCard('p1', 'oval', 'red', 2), mkCard('p2', 'oval', 'red', 3),
      mkCard('f3', 'oval', 'green', 1), mkCard('f4', 'oval', 'green', 1), mkCard('f5', 'oval', 'green', 2),
      mkCard('e6', 'squiggle', 'purple', 1), mkCard('e7', 'squiggle', 'purple', 2), mkCard('e8', 'squiggle', 'purple', 3),
      mkCard('t9', 'oval', 'green', 2), mkCard('u10', 'diamond', 'green', 1), mkCard('u11', 'diamond', 'green', 2),
    ];
    expect(allSets(board.slice(3), ['shape', 'color', 'number'])).toHaveLength(1);
    s = { ...s, board, connections: [{ id: 'conn-6-9', positionA: 6, positionB: 9, createdAt: 0 }] };
    const after = runReducer(s, { type: 'MATCH', cards: board.slice(0, 3), rewards: plainRewards(board.slice(0, 3)) });
    expect(after.board.some(c => c.id === 'e6')).toBe(false);
    expect(after.board.some(c => c.id === 't9')).toBe(false);
    expect(after.board.some(c => c.id === 'u10')).toBe(true);
    expect(after.board.some(c => c.id === 'u11')).toBe(true);
    expect(after.fightMetrics.linksDestroyed).toBe(1);
  });
});

describe('BUG-ENG-02: fightScaling.snowballStepBonus is not double-counted', () => {
  it('applies snowballStepBonus exactly once per Snowball stack', () => {
    let s = withWeapons(axStart(500_000), relic([], { snowballStep: 2, snowballMax: 10 }, 'snowball'));
    s = { ...s, gear: { ...s.gear, snowball: 4 }, fightScaling: { ...(s.fightScaling ?? {}), snowballStepBonus: 3 } };
    expect(s.foeHp - playSet(s).foeHp).toBe(26 * 16);
  });
});

describe('BUG-ENG-03: Adventure Echo Stone roll uses damped-entropy pity bag (procAccum.echo)', () => {
  it('advances procAccum.echo on misses and guarantees an Echo within max dry streak', () => {
    expect(getArmoryWeapon('echo-stone')!.effects.echoChance).toBeLessThanOrEqual(35);
    let s = createRun(testLevel({ foes: [{ name: 'Dummy', hp: 500_000 }] }), testSave({ selectedFighter: 'Axolotl', armory: ['echo-stone'], charms: ['echo-stone'] }), { seed: 42, features: new Set(['hearts', 'gear']) });
    s = { ...s, procAccum: { ...(s.procAccum ?? {}), echo: 0 } };
    const after1 = runReducer(s, { type: 'MATCH', cards: findSet(s)!, resolveWeapons: true });
    expect(after1.procAccum?.echo).not.toBe(0);
    let cur = runReducer(after1, { type: 'REPLACE', ids: after1.replacing });
    let totalEchoes = after1.fightMetrics.echoes;
    for (let i = 1; i < 16 && totalEchoes === 0; i++) {
      const m = runReducer(cur, { type: 'MATCH', cards: findSet(cur)!, resolveWeapons: true });
      totalEchoes = m.fightMetrics.echoes;
      cur = runReducer(m, { type: 'REPLACE', ids: m.replacing });
    }
    expect(totalEchoes).toBeGreaterThanOrEqual(1);
  });
});

describe('BUG-ENG-04: Holo Refraction (laserHitHolo -> drainHolo) fires perpendicular cross laser after laser recycles Holo card', () => {
  it('triggers Holo Refraction even when the laser-hit Holo card was the only Holo on board', () => {
    const evo = getWeaponEvolution('prismatic-ray:prism-refraction')!;
    let s = createRun(
      testLevel({ foes: [{ name: 'Dummy', hp: 1000 }] }),
      testSave({ selectedFighter: 'Axolotl', armory: ['prismatic-ray'], charms: ['prismatic-ray'], unlockedWeaponEvolutions: [evo.id], equippedEvolutions: { 'prismatic-ray': evo.id } }),
      { seed: 11, features: new Set(['hearts', 'gear', 'evolutions']) },
    );
    s = runReducer(s, { type: 'DEV_TRIGGER_EVO', weaponId: 'prismatic-ray' });
    const set = findSet(s)!;
    const setIds = new Set(set.map(c => c.id));
    const s2 = withWeapons({ ...s, board: s.board.map(c => ({ ...c, holo: false })) }, relic([{ trigger: { on: 'firstSetOfWave' }, effects: [{ do: 'laser', area: { shape: 'matched_row' } }] }], undefined, 'force-row-laser'));
    const targetRow = Math.floor(s2.board.findIndex(c => c.id === set[0].id) / 3);
    const holoSlot = [0, 1, 2].map(c => targetRow * 3 + c).find(idx => idx < s2.board.length && !setIds.has(s2.board[idx].id));
    expect(holoSlot).toBeDefined();
    const after = playSet({ ...s2, board: s2.board.map((c, i) => (i === holoSlot ? { ...c, holo: true, health: undefined } : { ...c, holo: false })) }, set);
    expect(after.fightMetrics.lasers).toBeGreaterThanOrEqual(2);
    expect(after.fightScaling?.blastMult).toBeCloseTo(1.2, 2);
    expect(eventsOf(after, 'holo_drained').length).toBeGreaterThanOrEqual(1);
  });
});

describe('BUG-ENG-05: trait_cycle and inSingleSet permanent evolutions can Ascend past Tier 2 without soft-locking', () => {
  it('allows Parry Refraction (trait_cycle) to Ascend from Tier 1 -> Tier 2 -> Tier 3', () => {
    const evo = getWeaponEvolution('rainbow-charm:chroma-cascade')!;
    let s = createRun(
      testLevel({ foes: [{ name: 'Dummy', hp: 500_000 }] }),
      testSave({ selectedFighter: 'Axolotl', armory: ['rainbow-charm'], charms: ['rainbow-charm'], unlockedWeaponEvolutions: [evo.id], equippedEvolutions: { 'rainbow-charm': evo.id } }),
      { seed: 7, features: new Set(['hearts', 'gear', 'evolutions']) },
    );
    const playColorCycle = (st: RunState, prefix: string) =>
      (['red', 'green', 'purple'] as const).reduce((cur, color) => {
        const trio: [Card, Card, Card] = [mkCard(`${prefix}${color}0`, 'oval', color, 1), mkCard(`${prefix}${color}1`, 'diamond', color, 2), mkCard(`${prefix}${color}2`, 'squiggle', color, 3)];
        return playSet({ ...cur, board: [...trio, ...cur.board.slice(3)] }, trio);
      }, st);
    s = playColorCycle(s, 'c1');
    expect(s.weaponEvolutions[0].phase).toBe('active');
    expect(s.weaponEvolutions[0].ascensionTier ?? 1).toBe(1);
    s = playColorCycle(s, 'c2');
    expect(s.weaponEvolutions[0].ascensionTier).toBe(2);
    expect(s.weaponEvolutions[0].overchargeTarget).toBeLessThanOrEqual(3);
    s = playColorCycle(s, 'c3');
    expect(s.weaponEvolutions[0].ascensionTier).toBe(3);
  });

  it('setAdvancesChargingEvo respects active attributes on 2-trait boards', () => {
    const numEvo = getWeaponEvolution('blast-powder:supernova-core')!;
    expect(numEvo.condition.kind).toBe('number_set');
    const s2 = createRun(
      testLevel({ rules: { attributes: ['shape', 'color'], boardSize: 9 }, foes: [{ name: 'Dummy', hp: 500 }] }),
      testSave({ selectedFighter: 'Axolotl', armory: [numEvo.weaponId], charms: [numEvo.weaponId], unlockedWeaponEvolutions: [numEvo.id], equippedEvolutions: { [numEvo.weaponId]: numEvo.id } }),
      { seed: 3, features: new Set(['hearts', 'gear', 'evolutions']) },
    );
    const trio: [Card, Card, Card] = [mkCard('n0', 'oval', 'red', 1), mkCard('n1', 'oval', 'red', 2), mkCard('n2', 'oval', 'red', 3)];
    const st: RunState = { ...s2, board: [...trio, ...s2.board.slice(3)] };
    expect(setAdvancesChargingEvo(st, trio, [0, 1, 2], new Set(), st.weaponEvolutions[0])).toBe(false);
  });
});

describe('BUG-ENG-06: tickGear skips Thorn Bush and Cursed Idol cards already leaving in d.replacing', () => {
  it('does not bite hearts or spread curse on cards already matched and awaiting REPLACE', () => {
    let s = withWeapons(axStart(500, { hearts: 5, timer: 120 }), relic([], { thornChance: 50, thornDamage: 10, curseChance: 50 }, 'thorn-curse'));
    const set = findSet(s)!;
    s = { ...s, board: s.board.map(c => (c.id === set[0].id ? { ...c, thornAt: s.elapsedMs + 100 } : c.id === set[1].id ? { ...c, cursedUntil: s.elapsedMs + 100 } : c)) };
    const matched = runReducer(s, { type: 'MATCH', cards: set, rewards: plainRewards(set) });
    expect(matched.replacing).toContain(set[0].id);
    const ticked = tick(matched, 500);
    expect(ticked.hearts).toBe(matched.hearts);
    expect(eventsOf(ticked, 'rule').some(e => e.text === 'Thorns bite' || e.text?.includes('curse'))).toBe(false);
  });
});

describe('BUG-ENG-07: Matching 2+ Greedy Chests in one Set pays out EVERY chest', () => {
  it('sums damage and coins for both chests matched in the same Set', () => {
    let s = withWeapons(axStart(500_000, undefined, ['hearts', 'gear', 'coins']), relic([], { chestStart: 10, chestGrowth: 5 }, 'greedy-chest'));
    const set = findSet(s)!;
    s = { ...s, board: s.board.map(c => (c.id === set[0].id ? { ...c, chest: 15 } : c.id === set[1].id ? { ...c, chest: 20 } : c)) };
    const after = playSet(s, set);
    expect(s.foeHp - after.foeHp).toBe(41 * 16);
    expect(after.coins - s.coins).toBe(10);
  });
});

describe('BUG-ENG-08: advanceTricks honors iceDamageBonus, Frozen Echo Bank thaw release, and chestCompactMode', () => {
  it('applies iceDamageBonus, releases bankedEchoes on thaw, and uses compact chest growth on <12 board', () => {
    let s = withWeapons(axStart(500, { boardSize: 9 }), relic([], { frozenDamage: 12, suppressEchoesWhileFrozen: { maxBank: 3 }, chestStart: 10, chestGrowth: 4, chestCompactMode: { growthPerSet: 14, biteThreshold: 24, biteHearts: 1 } }, 'ice-chest'));
    let autoSetsCalled = 0;
    s = { ...s, bankedEchoes: 2, fightScaling: { ...(s.fightScaling ?? {}), iceDamageBonus: 8 }, board: s.board.map((c, i) => (i === 0 ? { ...c, frozen: 1, locked: true, bonusPoints: 0 } : i === 1 ? { ...c, chest: 10 } : c)) };
    const d = begin(s, { autoSet: () => { autoSetsCalled += 1; return true; }, burnPending: () => 0 });
    advanceTricks(d, 3000);
    const next = finish(d, s);
    expect(next.board[0]).toMatchObject({ thawed: true, bonusPoints: 20 });
    expect([autoSetsCalled, next.bankedEchoes, next.board[1].chest]).toEqual([2, 0, 24]);
  });
});

describe('BUG-ENG-09: placeTargetedCard preserves active shading during self-triggered Shading on Surge levels', () => {
  it('ensureBoardHasSet constructs a valid Set with non-solid shading when shadingOverrideUntilMs is active during calm Surge', () => {
    const s = axStart(500, { attributes: ['shape', 'color', 'number'], shadingSurge: true, boardSize: 6 });
    const d = begin(s, NOOP_HOOKS);
    expect(d.surge?.active).toBe(false);
    triggerShading(d, 10000);
    expect(d.attributes).toContain('shading');
    const candidate: Card[] = [mkCard('x0', 'oval', 'red', 1, { shading: 'solid' }), mkCard('x1', 'oval', 'red', 1, { shading: 'solid' }), mkCard('x2', 'oval', 'red', 2, { shading: 'striped' })];
    ensureBoardHasSet(d, candidate, [0]);
    expect(allSets(candidate, d.attributes).length).toBeGreaterThanOrEqual(1);
    expect(candidate[0].shading).toBe('open');
  });
});

describe('BUG-ENG-10: Dynamic attribute cleanup (Double Clarity also, Storm number reset, shadeBoard fallback, NEXT_WAVE)', () => {
  it('prunes Double Clarity also attribute and resets number to 1 when 2-trait Storm ends', () => {
    const s = startFight({ save: { selectedFighter: 'Chill Capybara' }, level: testLevel({ rules: { attributes: ['shape', 'color'], boardSize: 9 }, foes: [{ name: 'Dummy', hp: 500 }] }), features: ['hearts', 'gear'] });
    const d = begin(s, NOOP_HOOKS);
    d.attributes = ['shape', 'color', 'number', 'shading'];
    d.passive.stormTier = 2;
    d.passive.stormAddedAttrs = ['number', 'shading'];
    d.board = d.board.map((c, i) => ({ ...c, number: ((i % 3) + 1) as Card['number'], shading: 'striped' }));
    d.simplified = { attribute: 'shape', value: 'oval', remainingMs: 5000, also: { attribute: 'number', value: 2 } };
    endStorm(d, { backlash: false, silent: true });
    const next = finish(d, s);
    expect(next.attributes).toEqual(['shape', 'color']);
    expect(next.board.every(c => c.number === 1 && c.shading === 'solid')).toBe(true);
    expect(next.simplified?.attribute).toBe('shape');
    expect(next.simplified?.also).toBeUndefined();
  });

  it('shadeBoard fallback uses current non-shading attributes (including Storm-added background)', () => {
    const s = startFight({ save: { selectedFighter: 'Chill Capybara' }, level: testLevel({ rules: { attributes: ['shape', 'color'], boardSize: 6 }, foes: [{ name: 'Dummy', hp: 500 }] }), features: ['hearts', 'gear'] });
    const d = begin(s, NOOP_HOOKS);
    d.attributes = ['shape', 'color', 'background', 'shading'];
    d.board = [
      mkCard('a0', 'oval', 'red', 1, { background: 'white' }), mkCard('a1', 'diamond', 'green', 1, { background: 'beige' }), mkCard('a2', 'squiggle', 'purple', 1, { background: 'charcoal' }),
      mkCard('a3', 'oval', 'green', 1, { background: 'white' }), mkCard('a4', 'diamond', 'purple', 1, { background: 'white' }), mkCard('a5', 'squiggle', 'red', 1, { background: 'white' }),
    ];
    shadeBoard(d);
    expect(findSet(finish(d, s))).toBeDefined();
  });

  it('NEXT_WAVE prunes simplified shading (including Double Clarity also) when clearing shadingOverrideUntilMs', () => {
    let s = startFight({ save: { selectedFighter: 'Axolotl' }, level: testLevel({ rules: { attributes: ['shape', 'color', 'number'], boardSize: 12 }, foes: [{ name: 'W1', hp: 10 }, { name: 'W2', hp: 100 }] }), features: ['hearts', 'gear'] });
    s = { ...s, status: 'intermission', shadingOverrideUntilMs: s.elapsedMs + 5000, attributes: ['shape', 'color', 'number', 'shading'], simplified: { attribute: 'shape', value: 'oval', remainingMs: 5000, also: { attribute: 'shading', value: 'open' } } };
    const next = runReducer(s, { type: 'NEXT_WAVE' });
    expect(next.attributes).not.toContain('shading');
    expect(next.simplified?.attribute).toBe('shape');
    expect(next.simplified?.also).toBeUndefined();
  });
});

describe('BUG-ENG-12: Removing board slots remaps surviving connections and updates tarRow & traps', () => {
  it('remaps connection positions and drops links touching removed slots when earlier cards are removed', () => {
    let s = axStart(500, { boardSize: 12 });
    const [card2Id, card5Id] = [s.board[2].id, s.board[5].id];
    s = { ...s, connections: [{ id: 'c-survive', positionA: 2, positionB: 5, createdAt: 0 }, { id: 'c-broken', positionA: 0, positionB: 3, createdAt: 0 }], gear: { ...s.gear, tarRow: 3 } };
    const d = begin(s, NOOP_HOOKS);
    removeBoardSlots(d, d.board.map((_, i) => i !== 0));
    const next = finish(d, s);
    expect(next.connections).toHaveLength(1);
    expect(next.connections[0].id).toBe('c-survive');
    expect([next.board[next.connections[0].positionA].id, next.board[next.connections[0].positionB].id]).toEqual([card2Id, card5Id]);
    const d2 = begin({ ...next, board: next.board.map((c, i) => (i === 5 ? { ...c, snare: 'down' as const } : c)) }, NOOP_HOOKS);
    shrinkBoard(d2, 5);
    const shrunk = finish(d2, next);
    expect(shrunk.board.length).toBe(6);
    expect(shrunk.gear.tarRow).toBeLessThan(Math.ceil(shrunk.board.length / 3));
    expect(shrunk.board[5].snare).toBeUndefined();
  });
});

describe('BUG-ENG-13: MATCH with contraband=true is rejected when no Forgery Stamp is ready', () => {
  it('blocks contraband forged matches when fighter lacks counterfeit_stamp or stampReady is false', () => {
    const fox = startFight({ save: { selectedFighter: 'Sly Fox' }, level: testLevel({ foes: [{ name: 'Dummy', hp: 500 }] }), features: ['hearts', 'gear'] });
    expect(runReducer(fox, { type: 'MATCH', cards: fox.board.slice(0, 3), contraband: true })).toBe(fox);
    const rac = startFight({ save: { selectedFighter: 'Bandit Raccoon' }, level: testLevel({ foes: [{ name: 'Dummy', hp: 500 }] }), features: ['hearts', 'gear'] });
    const spent = { ...rac, passive: { ...rac.passive, stampReady: false } };
    const next = runReducer(spent, { type: 'MATCH', cards: spent.board.slice(0, 3), contraband: true });
    expect(next).toBe(spent);
    expect(next.foeHp).toBe(500);
  });
});

describe('BUG-ENG-14: Direct linked collateral cards are counted in maxCardsDestroyedInSet', () => {
  it('tracks direct linked collateral cards destroyed by a Set', () => {
    let s = createRun(testLevel({ foes: [{ name: 'Dummy', hp: 500_000 }] }), testSave({ selectedFighter: 'Orange Tabby' }), { seed: 5, features: new Set(['hearts', 'gear']) });
    const set = findSet(s)!;
    const slot0 = s.board.findIndex(c => c.id === set[0].id);
    const setIds = new Set(set.map(c => c.id));
    const partnerSlots = s.board.map((c, i) => (!setIds.has(c.id) ? i : -1)).filter(i => i >= 0).slice(0, 6);
    s = { ...s, connections: partnerSlots.map((p, idx) => ({ id: `link-${idx}`, positionA: slot0, positionB: p, createdAt: 0 })) };
    expect(runReducer(s, { type: 'MATCH', cards: set, resolveWeapons: true }).fightMetrics.maxCardsDestroyedInSet).toBeGreaterThanOrEqual(6);
  });
});

describe('BUG-ENG-15: runWeaponEffect does not emit fake weapon triggers or burn maxPerEvo when blocked', () => {
  it('suppresses weapon(heal) and weapon(fire) cascades when blockHealing / suppressFire block them', () => {
    const s = withWeapons(axStart(500_000), relic([
      { trigger: { on: 'set' }, effects: [{ do: 'heal', amount: 1 }, { do: 'ignite', count: 1 }] },
      { trigger: { on: 'weapon', kind: 'heal' }, effects: [{ do: 'damage', amount: 10 }] },
      { trigger: { on: 'weapon', kind: 'fire' }, effects: [{ do: 'damage', amount: 10 }] },
    ], { blockHealing: true, suppressFire: true }, 'blocked-test'));
    expect(s.foeHp - playSet(s).foeHp).toBe(96);
  });
});

describe('BUG-ENG-16: damage effect honors evoCounterKey and thenEffects propagates foldedBase to callouts', () => {
  it('scales { do: damage, evoCounterKey } by the live evolution counter', () => {
    let s = withWeapons(axStart(500_000), relic([{ trigger: { on: 'set' }, effects: [{ do: 'damage', amount: 5, evoCounterKey: 'supernova123' }], callout: 'Nova!' }]));
    s = { ...s, evoCounters: { supernova123: 4 } };
    expect(s.foeHp - playSet(s).foeHp).toBe(26 * 16);
  });

  it('stamps folded damage from thenEffects onto the parent rule callout event', () => {
    const s = { ...withWeapons(axStart(500_000), relic([{ trigger: { on: 'set' }, effects: [{ do: 'forfeitShield', amount: 1, thenEffects: [{ do: 'damage', amount: 12 }] }], callout: 'Shield Slam!' }])), shields: 2 };
    expect(eventsOf(playSet(s), 'rule').find(e => e.text === 'Shield Slam!')?.amount).toBe(12);
  });
});

describe('BUG-ENG-17: Parry active-windup widening, glancing non-lethality, and perfectParries count', () => {
  it('immediately expands stamped [perfectStartPct, perfectEndPct] when widenParryWindow runs mid-windup', () => {
    const s = startFight({ save: { selectedFighter: 'Axolotl' }, level: testLevel({ foes: [{ name: 'Parry Foe', hp: 500, parry: parrySpec() }] }), features: ['hearts', 'gear'] });
    const d = begin(s, NOOP_HOOKS);
    d.parry = { ...d.parry!, phase: 'windup', msLeft: 5000, durationMs: 10000, effectivePerfectWindowMs: 2000, perfectStartPct: 0.4, perfectEndPct: 0.6 };
    const widthBefore = perfectWindowBounds(d.parry).endPct - perfectWindowBounds(d.parry).startPct;
    applyParryWindowBonus(d, 100);
    const boundsAfter = perfectWindowBounds(d.parry!);
    expect(boundsAfter.endPct - boundsAfter.startPct).toBeGreaterThan(widthBefore + 0.15);
    expect(isInPerfectWindow({ ...d.parry!, msLeft: 6500 })).toBe(true);
  });

  it('clamps glancing unparried strike so penaltyAmount >= 2 cannot kill at 2 hearts', () => {
    const d = begin(axStart(500, { hearts: 2 }, ['hearts']), NOOP_HOOKS);
    applyUnparriedStrike(d, parrySpec({ attackName: 'Glance', cooldownMs: 8000, windupMs: 8000, penalty: 'glancing', penaltyAmount: 3 }));
    expect([d.hearts, d.status]).toEqual([1, 'playing']);
  });

  it('increments parry.perfectParries even when staggerMs <= 0', () => {
    let s = startFight({ save: { selectedFighter: 'Axolotl' }, level: testLevel({ foes: [{ name: 'No-Stagger Foe', hp: 500, parry: parrySpec({ attackName: 'Quick Jab', cooldownMs: 8000, perfectWindowMs: 2500, staggerMs: 0 }) }] }), features: ['hearts', 'gear'] });
    s = { ...s, parry: { ...s.parry!, phase: 'windup', msLeft: 5000, durationMs: 10000, perfectStartPct: 0.4, perfectEndPct: 0.6 } };
    const after = playSet(s);
    expect([after.perfectParriesLanded, after.parry?.phase, after.parry?.perfectParries]).toEqual([1, 'calm', 1]);
  });
});

describe('BUG-ENG-18: Growth Set tests & lastSetColor recognize Wild cards', () => {
  it('grants growth stacks for allCircle & rainbow with Wild cards and records Wild same-color lastSetColor', () => {
    const circleWid = findGrowthWeapon('allCircle')!;
    expect(circleWid).toBeDefined();
    let s = createRun(testLevel({ foes: [{ name: 'Dummy', hp: 500 }] }), testSave({ selectedFighter: 'Axolotl', armory: [circleWid], charms: [circleWid] }), { seed: 1, features: new Set(['hearts', 'gear']) });
    const circleTrio: [Card, Card, Card] = [mkCard('wc0', 'oval', 'red', 1), mkCard('wc1', 'oval', 'red', 2), mkCard('wc2', 'diamond', 'purple', 3, { isWild: true })];
    const afterCircle = playSet({ ...s, board: [...circleTrio, ...s.board.slice(3)] }, circleTrio);
    const cTr = afterCircle.growth[growthKey(circleWid, WEAPON_GROWTH[circleWid].findIndex(t => t.watch.on === 'set' && t.watch.test === 'allCircle'))];
    expect((cTr?.progress ?? 0) + (cTr?.stacks ?? 0)).toBeGreaterThan(0);
    expect(afterCircle.growthMemo.lastSetColor).toBe('red');

    const rainbowWid = findGrowthWeapon('rainbow')!;
    expect(rainbowWid).toBeDefined();
    const s2 = createRun(testLevel({ foes: [{ name: 'Dummy', hp: 500 }] }), testSave({ selectedFighter: 'Axolotl', armory: [rainbowWid], charms: [rainbowWid] }), { seed: 1, features: new Set(['hearts', 'gear', 'rainbow']) });
    const diffTrio: [Card, Card, Card] = [mkCard('wd0', 'oval', 'red', 1), mkCard('wd1', 'oval', 'green', 2), mkCard('wd2', 'oval', 'red', 3, { isWild: true })];
    const afterDiff = playSet({ ...s2, board: [...diffTrio, ...s2.board.slice(3)] }, diffTrio);
    const dTr = afterDiff.growth[growthKey(rainbowWid, WEAPON_GROWTH[rainbowWid].findIndex(t => t.watch.on === 'set' && t.watch.test === 'rainbow'))];
    expect((dTr?.progress ?? 0) + (dTr?.stacks ?? 0)).toBeGreaterThan(0);
  });
});

describe('BUG-ENG-19: ricochetCompactRebounce does not clamp down ricochetCircleBonus on >=12-card boards', () => {
  it('keeps 100% Circle bounce chance intact on a 12-card board when compact rebounce is also equipped', () => {
    let s = withWeapons(axStart(500, { boardSize: 12 }), relic([{ trigger: { on: 'firstSetOfWave' }, effects: [{ do: 'ricochet', count: 1 }] }], { ricochetCircleBonus: { pct: 100, maxPct: 100, refillCircle: false }, ricochetCompactRebounce: { pctPerMissingSlot: 10, maxPct: 0, shrinkPerHit: 0 } }, 'ricochet-both'));
    s = { ...s, board: s.board.map(c => ({ ...c, shape: 'oval' as const })) };
    expect(playSet(s, findSet(s)!).fightMetrics.ricochets).toBe(5);
  });
});

describe('BUG-ENG-20: quenchFires clears burnMults/burnIgnitedBy so re-ignited cards never inherit stale ×2 burnMult', () => {
  it('clears burnMults on quench and deals ×1 burn when later re-ignited on a ×1 turn', () => {
    const s = { ...withWeapons(axStart(500), relic([{ trigger: { on: 'firstSetOfWave' }, effects: [{ do: 'ignite', count: 1 }, { do: 'quenchFires' }] }])), nextSetMultiplier: 2 };
    const afterQuench = playSet(s);
    expect(Object.keys(afterQuench.burnMults ?? {})).toHaveLength(0);
    expect(Object.keys(afterQuench.burnIgnitedBy ?? {})).toHaveLength(0);
    expect(afterQuench.board.some(c => c.onFire)).toBe(false);
    const targetId = afterQuench.board[0].id;
    const d = begin({ ...afterQuench, burnMults: { [targetId]: 2 } }, NOOP_HOOKS);
    igniteCardSlots(d, [0], 1);
    expect(d.burnMults?.[targetId]).toBeUndefined();
  });
});

describe('BUG-ENG-21: synthesizeHighlightSnapshot stays in bounds on 6/9-card boards and resets foeHpBefore across waves', () => {
  it('clamps effect slots within board.length and detects wave transitions', () => {
    const replayData: FightReplayData = {
      levelId: '1-1', levelName: 'Test', foeName: 'Wave Boss', fighter: 'Axolotl', status: 'won', endReason: 'defeated',
      maxHearts: 3, boardSize: 6, totalDamage: 90, matches: 2, mistakes: 0, elapsedMs: 6000, weapons: [], weaponBuilds: {},
      log: [
        { t: 3000, kind: 'set', wave: 0, damage: 50, setDamage: 50, coins: 3, heartsDelta: 0, foeHp: 0, foeMaxHp: 50, hearts: 3, lines: [] },
        { t: 6000, kind: 'set', wave: 1, damage: 40, setDamage: 20, coins: 3, heartsDelta: 0, foeHp: 160, foeMaxHp: 200, hearts: 3, lines: [{ type: 'blast', amount: 5 }, { type: 'laser', amount: 5 }, { type: 'ricochet', amount: 5 }, { type: 'hit', amount: 5, text: 'Burn' }] },
      ],
    };
    const snap = synthesizeHighlightSnapshot(replayData, 1, [])!;
    expect(snap.boardBefore).toHaveLength(6);
    expect(snap.events.some(ev => (ev.slots?.length ?? 0) > 0)).toBe(true);
    for (const ev of snap.events) {
      for (const sl of ev.slots ?? []) { expect(sl).toBeGreaterThanOrEqual(0); expect(sl).toBeLessThan(6); }
      for (const c of ev.cards ?? []) expect(c).toBeDefined();
    }
    expect([snap.foeHpBefore, snap.foeHpAfter]).toEqual([200, 160]);
  });
});

describe('BUG-ENG-22: Gauntlet computeClearScore uses total multi-wave encounter HP (not single-wave foeMaxHp)', () => {
  it('computes accurate damageRatio on 3-wave 5-5 Nebula Tri-Hydra when losing on Wave 2', () => {
    const hydra = getFinaleBossLevel('nebula-tri-hydra');
    const totalHydraHp = hydra.foes.reduce((sum, f) => sum + f.hp, 0);
    expect(hydra.foes).toHaveLength(3);
    const lostWave2: RunState = { ...startFight({ level: hydra }), status: 'lost', endReason: 'hearts', wave: 1, foeMaxHp: hydra.foes[1].hp, foeHp: hydra.foes[1].hp - 20000, totalDamage: 35000 };
    const metrics = computeClearScore(lostWave2, hydra);
    expect(metrics.damageRatio).toBeCloseTo(35000 / totalHydraHp, 3);
    expect(metrics.damageRatio).toBeLessThan(0.5);
  });
});

describe('BUG-ENG-23: isCardWhiteHotEmber does not mutate immutable RunState objects', () => {
  it('evaluates White-Hot window on a frozen RunState without throwing or attaching _mods', () => {
    const s = startFight({ save: { selectedFighter: 'Ember Tiger' } });
    const frozen = Object.freeze({ ...s });
    const emberCard = mkCard('emb1', 'oval', 'red', 1, { emberUntil: s.elapsedMs + 1500 });
    expect(() => isCardWhiteHotEmber(emberCard, frozen)).not.toThrow();
    expect(isCardWhiteHotEmber(emberCard, frozen)).toBe(true);
    expect('_mods' in frozen).toBe(false);
  });
});

describe('BUG-ENG-24: damageStory does not count non-damage fire ignition events as damage', () => {
  it('credits 100% of follow-up damage to the actual Burn damage line without skew from fire card-count lines', () => {
    const s = startFight({ save: { selectedFighter: 'Axolotl' } });
    const log: FightLogEntry[] = [{
      t: 2000, kind: 'set', wave: 0, damage: 26, setDamage: 6, coins: 3, heartsDelta: 0, foeHp: 974, foeMaxHp: 1000, hearts: 5,
      set: { cards: 6, baseCards: 6, cardBonus: 0, collateral: {}, flatBonus: 0, multiplier: 1, rainbow: false, extra: 0, hit: 6, diffTraits: 1, sinceLastMs: 2000, combo: 1 },
      lines: [{ type: 'fire', amount: 3, sourceRef: 'weapon:flint-spark' }, { type: 'blast', amount: 20, sourceRef: 'weapon:blast-powder' }],
    }];
    const story = buildDamageStory({ ...s, log, totalDamage: 26 });
    expect(story.sources.find(src => src.id === 'weapon:blast-powder')?.totalDamage).toBe(20);
    expect(story.sources.find(src => src.id === 'weapon:flint-spark')).toBeUndefined();
  });
});

describe('BUG-ENG-25: Bot prioritizes cracked Sticky Piñatas and recognizes Wild cards in colorSets', () => {
  it('scores cracked Piñata (health: undefined, wasSticky: true) higher than uncracked Piñata (health: 2)', () => {
    const board: Card[] = [
      mkCard('a0', 'oval', 'red', 1, { health: 2, bounty: 10 }), mkCard('a1', 'oval', 'red', 2), mkCard('a2', 'oval', 'red', 3),
      mkCard('b0', 'diamond', 'green', 1, { health: undefined, wasSticky: true, bounty: 10 }), mkCard('b1', 'diamond', 'green', 2), mkCard('b2', 'diamond', 'green', 3),
    ];
    const picked = chooseSet({ ...axStart(500), board }, [board.slice(0, 3), board.slice(3, 6)], BOTS.expert, detRng, {});
    expect(picked.some((c: Card) => c.id === 'b0')).toBe(true);
  });

  it('recognizes Wild cards when pursuing colorSets / sameColorSets challenges', () => {
    const s = startFight({ save: { selectedFighter: 'Axolotl' }, level: testLevel({ challenge: { kind: 'colorSets', color: 'red', n: 3 } }), features: ['hearts', 'gear'] });
    const nonRedSet = [mkCard('g0', 'oval', 'green', 1), mkCard('g1', 'oval', 'green', 2), mkCard('g2', 'oval', 'green', 3)];
    const wildRedSet = [mkCard('r0', 'diamond', 'red', 1), mkCard('r1', 'diamond', 'red', 2), mkCard('w2', 'squiggle', 'purple', 3, { isWild: true })];
    const picked = chooseSet({ ...s, board: [...nonRedSet, ...wildRedSet] }, [nonRedSet, wildRedSet], BOTS.expert, detRng, {});
    expect(picked.some((c: Card) => c.id === 'w2')).toBe(true);
  });
});

describe('BUG-ENG-26: explainStarBreakdown displays "Best hit X!" for bigHit challenges instead of unreachable branch', () => {
  it('renders Best hit message for 3-star bigHit completion', () => {
    const lvl = testLevel({ challenge: { kind: 'bigHit', n: 12 } });
    const s: RunState = { ...startFight({ level: lvl }), status: 'won', endReason: 'defeated', foeHp: 0, challengeMet: true, biggestHit: 42 };
    expect(explainStarBreakdown(lvl, s, 3)[2].reason).toBe('Best hit 42!');
  });
});

describe('BUG-ENG-27: simplify() Double Clarity extension reflashes Crafty Platypus Veiled Shells', () => {
  it('reflashes face-down Veiled Shells when Double Clarity mutates a second trait during simplify extension', () => {
    let s = withWeapons(startFight({ save: { selectedFighter: 'Crafty Platypus' }, level: testLevel({ foes: [{ name: 'Dummy', hp: 500 }] }), features: ['hearts', 'gear'] }), relic([], { doubleClarityChance: 100 }, 'double-clarity'));
    s = { ...s, elapsedMs: 5000, simplified: { attribute: 'shape', value: 'oval', remainingMs: 4000 }, board: s.board.map((c, i) => (i === 0 ? { ...c, veiled: true, veiledFlashUntilMs: undefined } : c)) };
    const d = begin(s, NOOP_HOOKS);
    simplify(d, 6000);
    const next = finish(d, s);
    expect(next.simplified?.also).toBeDefined();
    expect([next.board[0].veiled, next.board[0].veiledFlashUntilMs]).toEqual([false, 6500]);
  });
});

describe('BUG-ENG-28: setWouldGrow recognizes allCircle and rainbow (and Wild cards) (reported by @adv-data #12)', () => {
  it('returns true for allCircle and rainbow growth weapons', () => {
    const circleWid = findGrowthWeapon('allCircle')!;
    const sCircle = createRun(testLevel({ foes: [{ name: 'Dummy', hp: 500 }] }), testSave({ selectedFighter: 'Axolotl', armory: [circleWid], charms: [circleWid] }), { seed: 1, features: new Set(['hearts', 'gear']) });
    expect(setWouldGrow(sCircle, [mkCard('c0', 'oval', 'red', 1), mkCard('c1', 'oval', 'green', 2), mkCard('c2', 'diamond', 'purple', 3, { isWild: true })], sCircle.attributes)).toBe(true);

    const rainbowWid = findGrowthWeapon('rainbow')!;
    const sDiff = createRun(testLevel({ foes: [{ name: 'Dummy', hp: 500 }] }), testSave({ selectedFighter: 'Axolotl', armory: [rainbowWid], charms: [rainbowWid] }), { seed: 1, features: new Set(['hearts', 'gear', 'rainbow']) });
    expect(setWouldGrow(sDiff, [mkCard('d0', 'oval', 'red', 1), mkCard('d1', 'oval', 'green', 1), mkCard('d2', 'oval', 'purple', 1)], sDiff.attributes)).toBe(true);
  });
});
