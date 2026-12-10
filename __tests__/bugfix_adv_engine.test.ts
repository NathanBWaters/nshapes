/**
 * Regression test suite for Adventure Engine, Rules, and Balance bug fixes
 * (`BUG-ENG-01` through `BUG-ENG-28`).
 *
 * Every test targets a concrete runtime defect and deterministically verifies the fix.
 */
import type { Card } from '@/types';
import { getArmoryWeapon } from '@/adventure/data/armory';
import { getWeaponEvolution } from '@/adventure/data/evolutions';
import { getLevel } from '@/adventure/data/levels';
import { computeClearScore } from '@/adventure/balance/gauntlet';
import { chooseSet } from '@/adventure/engine/bot';
import { BOTS } from '@/adventure/engine/botProfiles';
import { explainStarBreakdown } from '@/adventure/engine/challenges';
import { buildDamageStory } from '@/adventure/engine/damageStory';
import { setAdvancesChargingEvo } from '@/adventure/engine/evolutions';
import {
  begin,
  ensureBoardHasSet,
  finish,
  removeBoardSlots,
  shrinkBoard,
  simplify,
  type FightHooks,
} from '@/adventure/engine/fight';
import { advanceTricks } from '@/adventure/engine/gear';
import { setWouldGrow } from '@/adventure/engine/growth';
import { applyParryWindowBonus, applyUnparriedStrike, isInPerfectWindow, perfectWindowBounds } from '@/adventure/engine/parry';
import { endStorm, isCardWhiteHotEmber } from '@/adventure/engine/passives';
import { synthesizeHighlightSnapshot } from '@/adventure/engine/replay';
import { createRun, runReducer } from '@/adventure/engine/run';
import { allSets } from '@/adventure/engine/sets';
import { shadeBoard, triggerShading } from '@/adventure/engine/surge';
import type { FightReplayData } from '@/adventure/history';
import type { FightLogEntry, RunState } from '@/adventure/types';
import { eventsOf, findSet, plainRewards, playSet, relic, startFight, testLevel, testSave, tick, withWeapons } from './testUtils/adventureFight';

const mkCard = (
  id: string,
  shape: Card['shape'],
  color: Card['color'],
  number: Card['number'],
  extra: Partial<Card> = {}
): Card => ({
  id,
  shape,
  color,
  number,
  shading: 'solid',
  selected: false,
  ...extra,
});

const NOOP_HOOKS: FightHooks = { autoSet: () => false, burnPending: () => 0 };

describe('BUG-ENG-01: autoSet preserves full-board geometry and connection indices when d.replacing is non-empty', () => {
  it('breaks the exact linked partner of an Echo Set instead of a shifted unrelated slot', () => {
    // 12-card board:
    //   Slots 0,1,2 = primary matched Set (will enter d.replacing when MATCH triggers autoSet)
    //   Slots 6,7,8 = disjoint Echo Set
    //   Connection links slot 6 <-> slot 9 (both surviving!)
    // Before fix: availableBoard spliced out 0,1,2 so slot 6 shifted to index 3 and slot 9 to index 6,
    // causing connection (6, 9) to miss slot 6 (or hit wrong indices!).
    let s = withWeapons(
      startFight({
        save: { selectedFighter: 'Axolotl' },
        level: testLevel({ foes: [{ name: 'Dummy', hp: 500 }] }),
        features: ['hearts', 'gear'],
      }),
      relic([{ trigger: { on: 'firstSetOfWave' }, effects: [{ do: 'autoSet' }] }], undefined, 'echo-trigger')
    );

    const board: Card[] = [
      // Primary Set (0,1,2)
      mkCard('p0', 'oval', 'red', 1),
      mkCard('p1', 'oval', 'red', 2),
      mkCard('p2', 'oval', 'red', 3),
      // Non-set filler (3,4,5) — all green ovals/diamonds with numbers 1,2 only (cannot form any Set with e6..e8 or each other)
      mkCard('f3', 'oval', 'green', 1),
      mkCard('f4', 'oval', 'green', 1),
      mkCard('f5', 'oval', 'green', 2),
      // Disjoint Echo Set (6,7,8) — the ONLY valid Set among slots 3..11
      mkCard('e6', 'squiggle', 'purple', 1),
      mkCard('e7', 'squiggle', 'purple', 2),
      mkCard('e8', 'squiggle', 'purple', 3),
      // Linked target (9) and unlinked neighbors (10,11)
      mkCard('t9', 'oval', 'green', 2),
      mkCard('u10', 'diamond', 'green', 1),
      mkCard('u11', 'diamond', 'green', 2),
    ];
    expect(allSets(board.slice(3), ['shape', 'color', 'number'])).toHaveLength(1);

    s = {
      ...s,
      board,
      connections: [{ id: 'conn-6-9', positionA: 6, positionB: 9, createdAt: 0 }],
    };

    const after = runReducer(s, {
      type: 'MATCH',
      cards: [board[0], board[1], board[2]],
      rewards: plainRewards([board[0], board[1], board[2]]),
    });

    // Echo Set (e6,e7,e8) recycles itself and its true linked partner t9 (slot 9), NOT shifted slots u10/u11
    expect(after.board.some(c => c.id === 'e6')).toBe(false);
    expect(after.board.some(c => c.id === 't9')).toBe(false);
    expect(after.board.some(c => c.id === 'u10')).toBe(true);
    expect(after.board.some(c => c.id === 'u11')).toBe(true);
    expect(after.fightMetrics.linksDestroyed).toBe(1);
  });
});

describe('BUG-ENG-02: fightScaling.snowballStepBonus is not double-counted', () => {
  it('applies snowballStepBonus exactly once per Snowball stack', () => {
    let s = withWeapons(
      startFight({
        save: { selectedFighter: 'Axolotl' },
        level: testLevel({ foes: [{ name: 'Dummy', hp: 500_000 }] }),
        features: ['hearts', 'gear'],
      }),
      relic([], { snowballStep: 2, snowballMax: 10 }, 'snowball')
    );

    s = {
      ...s,
      gear: { ...s.gear, snowball: 4 },
      fightScaling: { ...(s.fightScaling ?? {}), snowballStepBonus: 3 },
    };

    const hpBefore = s.foeHp;
    const after = playSet(s);
    // (Base cards (6) + Snowball (4 stacks * (2 base + 3 scaling) = 20)) × 100 (3D) = 2600
    // Before fix: snowballStepBonus was added in BOTH run.ts (+12) and gear.ts (+20 total -> +12 extra) = 38!
    expect(hpBefore - after.foeHp).toBe(2600);
  });
});

describe('BUG-ENG-03: Adventure Echo Stone roll uses damped-entropy pity bag (procAccum.echo)', () => {
  it('advances procAccum.echo on misses and guarantees an Echo within max dry streak', () => {
    const echoWeapon = getArmoryWeapon('echo-stone')!;
    let s = createRun(
      testLevel({ foes: [{ name: 'Dummy', hp: 500_000 }] }),
      testSave({
        selectedFighter: 'Axolotl',
        armory: ['echo-stone'],
        charms: ['echo-stone'],
      }),
      { seed: 42, features: new Set(['hearts', 'gear']) }
    );
    // Start Echo accumulator at 0 so first Set misses cleanly and increments procAccum.echo
    s = { ...s, procAccum: { ...(s.procAccum ?? {}), echo: 0 } };
    expect(echoWeapon.effects.echoChance).toBeLessThanOrEqual(35);

    const set1 = findSet(s)!;
    const after1 = runReducer(s, { type: 'MATCH', cards: set1, resolveWeapons: true });
    // Even if it didn't fire on Set 1, procAccum.echo MUST have changed from 0!
    expect(after1.procAccum?.echo).not.toBe(0);

    // Over 16 Sets at >=10% Echo chance, damped entropy guarantees at least 1 Echo fire (maxDryStreak(10) <= 15)
    let cur = runReducer(after1, { type: 'REPLACE', ids: after1.replacing });
    let totalEchoes = after1.fightMetrics.echoes;
    for (let i = 1; i < 16 && totalEchoes === 0; i++) {
      const set = findSet(cur)!;
      const m = runReducer(cur, { type: 'MATCH', cards: set, resolveWeapons: true });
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
      testSave({
        selectedFighter: 'Axolotl',
        armory: ['prismatic-ray'],
        charms: ['prismatic-ray'],
        unlockedWeaponEvolutions: [evo.id],
        equippedEvolutions: { 'prismatic-ray': evo.id },
      }),
      { seed: 11, features: new Set(['hearts', 'gear', 'evolutions']) }
    );
    // Activate Holo Refraction, then inject a deterministic row laser on firstSetOfWave
    s = runReducer(s, { type: 'DEV_TRIGGER_EVO', weaponId: 'prismatic-ray' });
    s = withWeapons(
      s,
      relic([{ trigger: { on: 'firstSetOfWave' }, effects: [{ do: 'laser', area: { shape: 'row' } }] }], undefined, 'force-laser')
    );

    // Strip all Holo cards, then place a single Holo on row 0 (slot 2) while matching row 0/elsewhere
    const set = findSet(s)!;
    const setIds = new Set(set.map(c => c.id));
    // Put Holo on every non-set card in row 0 so the row laser is guaranteed to cross a Holo,
    // and ensure zero Holo cards exist outside the hit row (Wait: row laser hits a random row!
    // Make ONLY the row laser target slot Holo by putting Holo on slot 0..11? No, just 1 Holo on every row?
    // Even cleaner: use matched_row laser and put the single Holo on the non-matched slot in that row!)
    const s2 = withWeapons(
      {
        ...s,
        weapons: s.weapons.filter(w => w.id !== 'force-laser'),
        board: s.board.map(c => ({ ...c, holo: false })),
      },
      relic([{ trigger: { on: 'firstSetOfWave' }, effects: [{ do: 'laser', area: { shape: 'matched_row' } }] }], undefined, 'force-row-laser')
    );
    const matchedSlot0 = s2.board.findIndex(c => c.id === set[0].id);
    const targetRow = Math.floor(matchedSlot0 / 3);
    const holoSlot = [targetRow * 3, targetRow * 3 + 1, targetRow * 3 + 2].find(
      idx => idx < s2.board.length && !setIds.has(s2.board[idx].id)
    );
    expect(holoSlot).toBeDefined();

    const primed: RunState = {
      ...s2,
      board: s2.board.map((c, i) => (i === holoSlot ? { ...c, holo: true, health: undefined } : { ...c, holo: false })),
    };

    const after = playSet(primed, set);
    // Primary laser + refracted perpendicular laser = 2 lasers fired, and blastMult scaled to 1.35!
    expect(after.fightMetrics.lasers).toBeGreaterThanOrEqual(2);
    expect(after.fightScaling?.blastMult).toBeCloseTo(1.35, 2);
    expect(eventsOf(after, 'holo_drained').length).toBeGreaterThanOrEqual(1);
  });
});

describe('BUG-ENG-05: trait_cycle and inSingleSet permanent evolutions can Ascend past Tier 2 without soft-locking', () => {
  it('allows Parry Refraction (trait_cycle) to Ascend from Tier 1 -> Tier 2 -> Tier 3', () => {
    const evo = getWeaponEvolution('rainbow-charm:chroma-cascade')!;
    let s = createRun(
      testLevel({ foes: [{ name: 'Dummy', hp: 500_000 }] }),
      testSave({
        selectedFighter: 'Axolotl',
        armory: ['rainbow-charm'],
        charms: ['rainbow-charm'],
        unlockedWeaponEvolutions: [evo.id],
        equippedEvolutions: { 'rainbow-charm': evo.id },
      }),
      { seed: 7, features: new Set(['hearts', 'gear', 'evolutions']) }
    );

    const playColorSet = (st: RunState, color: Card['color'], tag: string): RunState => {
      const trio: [Card, Card, Card] = [
        mkCard(`${tag}0`, 'oval', color, 1),
        mkCard(`${tag}1`, 'diamond', color, 2),
        mkCard(`${tag}2`, 'squiggle', color, 3),
      ];
      const board = [...st.board];
      board[0] = trio[0];
      board[1] = trio[1];
      board[2] = trio[2];
      return playSet({ ...st, board }, trio);
    };

    // Cycle 1 -> Tier 1 (ignite)
    s = playColorSet(s, 'red', 'c1r');
    s = playColorSet(s, 'green', 'c1g');
    s = playColorSet(s, 'purple', 'c1p');
    expect(s.weaponEvolutions[0].phase).toBe('active');
    expect(s.weaponEvolutions[0].ascensionTier ?? 1).toBe(1);

    // Cycle 2 -> Tier 2 (Ascend)
    s = playColorSet(s, 'red', 'c2r');
    s = playColorSet(s, 'green', 'c2g');
    s = playColorSet(s, 'purple', 'c2p');
    expect(s.weaponEvolutions[0].ascensionTier).toBe(2);
    expect(s.weaponEvolutions[0].overchargeTarget).toBeLessThanOrEqual(3);

    // Cycle 3 -> Tier 3 (Before fix: overchargeTarget jumped to 5 while only 3 colors exist, soft-locking forever!)
    s = playColorSet(s, 'red', 'c3r');
    s = playColorSet(s, 'green', 'c3g');
    s = playColorSet(s, 'purple', 'c3p');
    expect(s.weaponEvolutions[0].ascensionTier).toBe(3);
  });

  it('setAdvancesChargingEvo respects active attributes on 2-trait boards', () => {
    const numEvo = getWeaponEvolution('blast-powder:supernova-core')!;
    expect(numEvo).toBeDefined();
    expect(numEvo.condition.kind).toBe('number_set');
    const s2 = createRun(
      testLevel({ rules: { attributes: ['shape', 'color'], boardSize: 9 }, foes: [{ name: 'Dummy', hp: 500 }] }),
      testSave({
        selectedFighter: 'Axolotl',
        armory: [numEvo.weaponId],
        charms: [numEvo.weaponId],
        unlockedWeaponEvolutions: [numEvo.id],
        equippedEvolutions: { [numEvo.weaponId]: numEvo.id },
      }),
      { seed: 3, features: new Set(['hearts', 'gear', 'evolutions']) }
    );
    const trio: [Card, Card, Card] = [
      mkCard('n0', 'oval', 'red', 1),
      mkCard('n1', 'oval', 'red', 2),
      mkCard('n2', 'oval', 'red', 3),
    ];
    const st: RunState = { ...s2, board: [trio[0], trio[1], trio[2], ...s2.board.slice(3)] };
    // Even though card.number values are 1,2,3, 'number' is NOT an active board attribute -> must return false!
    expect(setAdvancesChargingEvo(st, trio, [0, 1, 2], new Set(), st.weaponEvolutions[0])).toBe(false);
  });
});

describe('BUG-ENG-06: tickGear skips Thorn Bush and Cursed Idol cards already leaving in d.replacing', () => {
  it('does not bite hearts or spread curse on cards already matched and awaiting REPLACE', () => {
    let s = withWeapons(
      startFight({
        save: { selectedFighter: 'Axolotl' },
        level: testLevel({ rules: { hearts: 5, timer: 120 }, foes: [{ name: 'Dummy', hp: 500 }] }),
        features: ['hearts', 'gear'],
      }),
      relic([], { thornChance: 50, thornDamage: 10, curseChance: 50 }, 'thorn-curse')
    );

    const set = findSet(s)!;
    // Stamp imminent thorn & curse expiry on matched cards
    s = {
      ...s,
      board: s.board.map(c =>
        c.id === set[0].id
          ? { ...c, thornAt: s.elapsedMs + 100 }
          : c.id === set[1].id
            ? { ...c, cursedUntil: s.elapsedMs + 100 }
            : c
      ),
    };

    // Match the set (cards enter d.replacing; REPLACE hasn't run yet!)
    const matched = runReducer(s, { type: 'MATCH', cards: set, rewards: plainRewards(set) });
    expect(matched.replacing).toContain(set[0].id);
    const heartsBeforeTick = matched.hearts!;

    // Tick past expiry during exit animation before REPLACE
    const ticked = tick(matched, 500);
    expect(ticked.hearts).toBe(heartsBeforeTick);
    expect(eventsOf(ticked, 'rule').some(e => e.text === 'Thorns bite')).toBe(false);
    expect(eventsOf(ticked, 'rule').some(e => e.text?.includes('curse'))).toBe(false);
  });
});

describe('BUG-ENG-07: Matching 2+ Greedy Chests in one Set pays out EVERY chest', () => {
  it('sums damage and coins for both chests matched in the same Set', () => {
    let s = withWeapons(
      startFight({
        save: { selectedFighter: 'Axolotl' },
        level: testLevel({ foes: [{ name: 'Dummy', hp: 500_000 }] }),
        features: ['hearts', 'gear', 'coins'],
      }),
      relic([], { chestStart: 10, chestGrowth: 5 }, 'greedy-chest')
    );

    const set = findSet(s)!;
    s = {
      ...s,
      board: s.board.map(c =>
        c.id === set[0].id
          ? { ...c, chest: 15 }
          : c.id === set[1].id
            ? { ...c, chest: 20 }
            : c
      ),
    };

    const hpBefore = s.foeHp;
    const coinsBefore = s.coins;
    const after = playSet(s, set);
    // (Base (6) + Chest 1 (15) + Chest 2 (20)) × 100 (3D) = 4100
    // Before fix: only the first chest (15) paid out -> 21!
    expect(hpBefore - after.foeHp).toBe(4100);
    // Coins: 3 base card money + chest 1 (2 + 1 grown = 3) + chest 2 (2 + 2 grown = 4) = 10
    expect(after.coins - coinsBefore).toBe(10);
  });
});

describe('BUG-ENG-08: advanceTricks honors iceDamageBonus, Frozen Echo Bank thaw release, and chestCompactMode', () => {
  it('applies iceDamageBonus, releases bankedEchoes on thaw, and uses compact chest growth on <12 board', () => {
    let s = withWeapons(
      startFight({
        save: { selectedFighter: 'Axolotl' },
        level: testLevel({ rules: { boardSize: 9 }, foes: [{ name: 'Dummy', hp: 500 }] }),
        features: ['hearts', 'gear'],
      }),
      relic([], {
        frozenDamage: 12,
        suppressEchoesWhileFrozen: { maxBank: 3 },
        chestStart: 10,
        chestGrowth: 4,
        chestCompactMode: { growthPerSet: 14, biteThreshold: 24, biteHearts: 1 },
      }, 'ice-chest')
    );

    let autoSetsCalled = 0;
    s = {
      ...s,
      bankedEchoes: 2,
      fightScaling: { ...(s.fightScaling ?? {}), iceDamageBonus: 8 },
      board: s.board.map((c, i) =>
        i === 0 ? { ...c, frozen: 1, locked: true, bonusPoints: 0 } : i === 1 ? { ...c, chest: 10 } : c
      ),
    };

    const d = begin(s, {
      autoSet: () => {
        autoSetsCalled += 1;
        return true;
      },
      burnPending: () => 0,
    });
    advanceTricks(d, 3000);
    const next = finish(d, s);

    // Thawed Ice Block must receive frozenDamage (12) + iceDamageBonus (8) = 20
    expect(next.board[0].thawed).toBe(true);
    expect(next.board[0].bonusPoints).toBe(20);
    // Banked echoes must be unleashed on thaw
    expect(autoSetsCalled).toBe(2);
    expect(next.bankedEchoes).toBe(0);
    // Compact board (<12 cards) chest must grow by compact growthPerSet (14), not base (4)
    expect(next.board[1].chest).toBe(24);
  });
});

describe('BUG-ENG-09: placeTargetedCard preserves active shading during self-triggered Shading on Surge levels', () => {
  it('ensureBoardHasSet constructs a valid Set with non-solid shading when shadingOverrideUntilMs is active during calm Surge', () => {
    const s = startFight({
      save: { selectedFighter: 'Axolotl' },
      level: testLevel({ rules: { attributes: ['shape', 'color', 'number'], shadingSurge: true, boardSize: 6 }, foes: [{ name: 'Dummy', hp: 500 }] }),
      features: ['hearts', 'gear'],
    });
    const d = begin(s, NOOP_HOOKS);
    // Surge is calm (`d.surge.active === false`), but self-triggered Shading turned shading ON!
    expect(d.surge?.active).toBe(false);
    triggerShading(d, 10000);
    expect(d.attributes).toContain('shading');

    // Construct a 3-card board with ZERO Sets where the ONLY completing card for slots [1,2] requires shading='open'!
    const candidate: Card[] = [
      mkCard('x0', 'oval', 'red', 1, { shading: 'solid' }),
      mkCard('x1', 'oval', 'red', 1, { shading: 'solid' }),
      mkCard('x2', 'oval', 'red', 2, { shading: 'striped' }),
    ];
    // Before fix: placeTargetedCard forced shading='solid' when d.surge && !d.surge.active, breaking the Set!
    ensureBoardHasSet(d, candidate, [0]);
    expect(allSets(candidate, d.attributes).length).toBeGreaterThanOrEqual(1);
    expect(candidate[0].shading).toBe('open');
  });
});

describe('BUG-ENG-10: Dynamic attribute cleanup (Double Clarity also, Storm number reset, shadeBoard fallback, NEXT_WAVE)', () => {
  it('prunes Double Clarity also attribute and resets number to 1 when 2-trait Storm ends', () => {
    let s = startFight({
      save: { selectedFighter: 'Chill Capybara' },
      level: testLevel({ rules: { attributes: ['shape', 'color'], boardSize: 9 }, foes: [{ name: 'Dummy', hp: 500 }] }),
      features: ['hearts', 'gear'],
    });
    const d = begin(s, NOOP_HOOKS);
    // Simulate a 2-trait Storm that added 'number' and 'shading' + Double Clarity on ('shape', also: 'number')
    d.attributes = ['shape', 'color', 'number', 'shading'];
    d.passive.stormTier = 2;
    d.passive.stormAddedAttrs = ['number', 'shading'];
    d.board = d.board.map((c, i) => ({ ...c, number: ((i % 3) + 1) as Card['number'], shading: 'striped' }));
    d.simplified = {
      attribute: 'shape',
      value: 'oval',
      remainingMs: 5000,
      also: { attribute: 'number', value: 2 },
    };

    endStorm(d, { backlash: false, silent: true });
    const next = finish(d, s);
    expect(next.attributes).toEqual(['shape', 'color']);
    // All cards must have number reset to 1 (not stuck at 2/3)
    expect(next.board.every(c => c.number === 1)).toBe(true);
    expect(next.board.every(c => c.shading === 'solid')).toBe(true);
    // Primary 'shape' stays simplified, while removed 'number' in `.also` is pruned
    expect(next.simplified?.attribute).toBe('shape');
    expect(next.simplified?.also).toBeUndefined();
  });

  it('shadeBoard fallback uses current non-shading attributes (including Storm-added background)', () => {
    const s = startFight({
      save: { selectedFighter: 'Chill Capybara' },
      level: testLevel({ rules: { attributes: ['shape', 'color'], boardSize: 6 }, foes: [{ name: 'Dummy', hp: 500 }] }),
      features: ['hearts', 'gear'],
    });
    const d = begin(s, NOOP_HOOKS);
    d.attributes = ['shape', 'color', 'background', 'shading'];
    // Ensure a valid 3-card Set in (shape, color, background) exists while forcing shadings
    d.board = [
      mkCard('a0', 'oval', 'red', 1, { background: 'white' }),
      mkCard('a1', 'diamond', 'green', 1, { background: 'beige' }),
      mkCard('a2', 'squiggle', 'purple', 1, { background: 'charcoal' }),
      mkCard('a3', 'oval', 'green', 1, { background: 'white' }),
      mkCard('a4', 'diamond', 'purple', 1, { background: 'white' }),
      mkCard('a5', 'squiggle', 'red', 1, { background: 'white' }),
    ];
    shadeBoard(d);
    // Must still have a valid Set under all 4 active attributes
    expect(findSet(finish(d, s))).toBeDefined();
  });

  it('NEXT_WAVE prunes simplified shading (including Double Clarity also) when clearing shadingOverrideUntilMs', () => {
    let s = startFight({
      save: { selectedFighter: 'Axolotl' },
      level: testLevel({
        rules: { attributes: ['shape', 'color', 'number'], boardSize: 12 },
        foes: [{ name: 'W1', hp: 10 }, { name: 'W2', hp: 100 }],
      }),
      features: ['hearts', 'gear'],
    });
    s = {
      ...s,
      status: 'intermission',
      shadingOverrideUntilMs: s.elapsedMs + 5000,
      attributes: ['shape', 'color', 'number', 'shading'],
      simplified: { attribute: 'shape', value: 'oval', remainingMs: 5000, also: { attribute: 'shading', value: 'open' } },
    };
    const next = runReducer(s, { type: 'NEXT_WAVE' });
    expect(next.attributes).not.toContain('shading');
    expect(next.simplified?.attribute).toBe('shape');
    expect(next.simplified?.also).toBeUndefined();
  });
});

describe('BUG-ENG-11: Monkey Sticky Mischief insta-crack folds the insta-cracked Piñata bounty on the 3rd-tapped card', () => {
  it('insta-cracks and pays the bounty of a Sticky Piñata tapped 3rd under monkey-b5-1 (Sticky Mischief)', () => {
    let s = createRun(
      testLevel({ foes: [{ name: 'Dummy', hp: 500 }] }),
      testSave({ selectedFighter: 'Monkey', skillNodes: { Monkey: ['monkey-b5-1'] } }),
      {
        seed: 9,
        features: new Set(['hearts', 'gear']),
      }
    );

    const set = findSet(s)!;
    // Place a Sticky Piñata (health: 2, bounty: 10) as the 3rd-tapped focal card (index 2 of `set`)
    const thirdId = set[2].id;
    s = {
      ...s,
      board: s.board.map(c =>
        c.id === thirdId ? { ...c, health: 2, bounty: 10, bonusPoints: 0, holo: false } : { ...c, bonusPoints: 0, holo: false }
      ),
    };
    const matched = set.map(c => s.board.find(b => b.id === c.id)!);
    const after = runReducer(s, { type: 'MATCH', cards: matched, rewards: plainRewards(matched) });
    const entry = after.log[after.log.length - 1];
    // Sticky Mischief cracks the 3rd-tapped Piñata immediately so its +10 bounty folds into this exact match!
    const pinataItem = entry.set?.flatItems?.find(it => it.label === 'Piñata');
    expect(pinataItem?.amount).toBe(10);
    const crownItem = entry.set?.flatItems?.find(it => it.label === 'Third-Card Crown (×3)');
    expect(crownItem?.amount).toBe(4);
    expect(after.fightMetrics.pinatasBroken).toBe(1);
  });
});

describe('BUG-ENG-12: Removing board slots remaps surviving connections and updates tarRow & traps', () => {
  it('remaps connection positions and drops links touching removed slots when earlier cards are removed', () => {
    let s = startFight({
      save: { selectedFighter: 'Axolotl' },
      level: testLevel({ rules: { boardSize: 12 }, foes: [{ name: 'Dummy', hp: 500 }] }),
      features: ['hearts', 'gear'],
    });
    const card2Id = s.board[2].id;
    const card5Id = s.board[5].id;
    s = {
      ...s,
      connections: [
        { id: 'c-survive', positionA: 2, positionB: 5, createdAt: 0 },
        { id: 'c-broken', positionA: 0, positionB: 3, createdAt: 0 },
      ],
      gear: { ...s.gear, tarRow: 3 },
    };

    const d = begin(s, NOOP_HOOKS);
    // Remove slot 0 (shifts slot 2 -> 1, slot 5 -> 4, destroys c-broken)
    removeBoardSlots(d, d.board.map((_, i) => i !== 0));
    const next = finish(d, s);

    expect(next.connections).toHaveLength(1);
    expect(next.connections[0].id).toBe('c-survive');
    expect(next.board[next.connections[0].positionA].id).toBe(card2Id);
    expect(next.board[next.connections[0].positionB].id).toBe(card5Id);

    // shrinkBoard from 11 -> 6 clamps tarRow into [0, 1] and clears stray snares
    const d2 = begin(
      { ...next, board: next.board.map((c, i) => (i === 5 ? { ...c, snare: 'down' as const } : c)) },
      NOOP_HOOKS
    );
    shrinkBoard(d2, 5);
    const shrunk = finish(d2, next);
    expect(shrunk.board.length).toBe(6);
    expect(shrunk.gear.tarRow).toBeLessThan(Math.ceil(shrunk.board.length / 3));
    // Slot 5's 'down' snare now points off a 6-card board and must be cleared by syncTraps
    expect(shrunk.board[5].snare).toBeUndefined();
  });
});

describe('BUG-ENG-13: MATCH with graceUsed=true is rejected when 0 graces and no Stamp remain', () => {
  it('blocks free Grace Save triggers when stats.graces === 0', () => {
    const s = withWeapons(
      startFight({
        save: { selectedFighter: 'Sly Fox' },
        level: testLevel({ rules: { startingGraces: 0 }, foes: [{ name: 'Dummy', hp: 500 }] }),
        features: ['hearts', 'gear', 'graces'],
      }),
      relic([{ trigger: { on: 'graceUsed' }, effects: [{ do: 'damage', amount: 15 }] }])
    );
    expect(s.stats.graces).toBe(0);
    const picked = s.board.slice(0, 3);
    const next = runReducer(s, { type: 'MATCH', cards: picked, graceUsed: true });
    expect(next).toBe(s);
    expect(next.foeHp).toBe(500);
    expect(next.roundStats.gracesUsed).toBe(0);
  });
});

describe('BUG-ENG-14: Scaling passive notifications fire for direct Piñata match, Fire burn Piñata, Board Wipe, and linked collateral', () => {
  it('notifies raccoon_black_market_syndicate when breaking a Piñata via direct Match', () => {
    let s = createRun(
      testLevel({ foes: [{ name: 'Dummy', hp: 500_000 }] }),
      testSave({ selectedFighter: 'Bandit Raccoon' }),
      {
        seed: 5,
        features: new Set(['hearts', 'gear', 'graces']),
        overrides: { scalingPassive: 'raccoon_black_market_syndicate' },
      }
    );
    const set = findSet(s)!;
    // Cracked Piñata (bounty: 8, health: undefined, wasSticky: true)
    s = {
      ...s,
      board: s.board.map(c => (c.id === set[0].id ? { ...c, health: undefined, wasSticky: true, bounty: 8 } : c)),
    };
    const after = playSet(s, set.map(c => s.board.find(b => b.id === c.id)!));
    expect(after.passive.scalingStacks).toBeGreaterThanOrEqual(1);
  });

  it('notifies tabby_demolition_fervor when direct linked collateral cards are destroyed by a Set', () => {
    let s = createRun(
      testLevel({ foes: [{ name: 'Dummy', hp: 500_000 }] }),
      testSave({ selectedFighter: 'Orange Tabby' }),
      {
        seed: 5,
        features: new Set(['hearts', 'gear']),
        overrides: { scalingPassive: 'tabby_demolition_fervor' },
      }
    );
    const set = findSet(s)!;
    const slot0 = s.board.findIndex(c => c.id === set[0].id);
    const setIds = new Set(set.map(c => c.id));
    const partnerSlots = s.board
      .map((c, i) => (!setIds.has(c.id) ? i : -1))
      .filter(i => i >= 0)
      .slice(0, 6);
    // Link 6 non-set cards to slot0 so one Set destroys 6 direct linked collateral cards
    s = {
      ...s,
      connections: partnerSlots.map((p, idx) => ({ id: `link-${idx}`, positionA: slot0, positionB: p, createdAt: 0 })),
    };
    const after = runReducer(s, { type: 'MATCH', cards: set, resolveWeapons: true });
    expect(after.passive.scalingStacks).toBeGreaterThanOrEqual(1);
    expect(after.fightMetrics.maxCardsDestroyedInSet).toBeGreaterThanOrEqual(6);
  });
});

describe('BUG-ENG-15: runWeaponEffect does not emit fake weapon triggers or burn maxPerEvo when blocked', () => {
  it('suppresses weapon(heal) and weapon(fire) cascades when blockHealing / suppressFire block them', () => {
    const s = withWeapons(
      startFight({
        save: { selectedFighter: 'Axolotl' },
        level: testLevel({ foes: [{ name: 'Dummy', hp: 500_000 }] }),
        features: ['hearts', 'gear'],
      }),
      relic(
        [
          { trigger: { on: 'set' }, effects: [{ do: 'heal', amount: 1 }, { do: 'ignite', count: 1 }] },
          { trigger: { on: 'weapon', kind: 'heal' }, effects: [{ do: 'damage', amount: 10 }] },
          { trigger: { on: 'weapon', kind: 'fire' }, effects: [{ do: 'damage', amount: 10 }] },
        ],
        { blockHealing: true, suppressFire: true },
        'blocked-test'
      )
    );
    const hpBefore = s.foeHp;
    const after = playSet(s);
    // Only base Set damage (6 × 100 on 3D = 600) should be dealt; neither weapon(heal) nor weapon(fire) listener may fire!
    expect(hpBefore - after.foeHp).toBe(600);
  });
});

describe('BUG-ENG-16: damage effect honors evoCounterKey and thenEffects propagates foldedBase to callouts', () => {
  it('scales { do: damage, evoCounterKey } by the live evolution counter', () => {
    let s = withWeapons(
      startFight({
        save: { selectedFighter: 'Axolotl' },
        level: testLevel({ foes: [{ name: 'Dummy', hp: 500_000 }] }),
        features: ['hearts', 'gear'],
      }),
      relic([
        {
          trigger: { on: 'set' },
          effects: [{ do: 'damage', amount: 5, evoCounterKey: 'supernova123' }],
          callout: 'Nova!',
        },
      ])
    );
    s = { ...s, evoCounters: { supernova123: 4 } };
    const hpBefore = s.foeHp;
    const after = playSet(s);
    // (6 base + (5 * 4 = 20)) × 100 (3D) = 2600
    expect(hpBefore - after.foeHp).toBe(2600);
  });

  it('stamps folded damage from thenEffects onto the parent rule callout event', () => {
    let s = withWeapons(
      startFight({
        save: { selectedFighter: 'Axolotl' },
        level: testLevel({ foes: [{ name: 'Dummy', hp: 500_000 }] }),
        features: ['hearts', 'gear'],
      }),
      relic([
        {
          trigger: { on: 'set' },
          effects: [{ do: 'forfeitShield', amount: 1, thenEffects: [{ do: 'damage', amount: 12 }] }],
          callout: 'Shield Slam!',
        },
      ])
    );
    s = { ...s, shields: 2 };
    const after = playSet(s);
    const calloutEv = eventsOf(after, 'rule').find(e => e.text === 'Shield Slam!');
    expect(calloutEv?.amount).toBe(12);
  });
});

describe('BUG-ENG-17: Parry active-windup widening, glancing non-lethality, and perfectParries count', () => {
  it('immediately expands stamped [perfectStartPct, perfectEndPct] when widenParryWindow runs mid-windup', () => {
    const s = startFight({
      save: { selectedFighter: 'Axolotl' },
      level: testLevel({
        foes: [
          {
            name: 'Parry Foe',
            hp: 500,
            parry: {
              attackName: 'Swipe',
              icon: 'lorc/sword-clash',
              counter: { kind: 'any' },
              cooldownMs: 5000,
              windupMs: 10000,
              perfectWindowMs: 2000,
              penalty: 'heart',
            },
          },
        ],
      }),
      features: ['hearts', 'gear'],
    });
    const d = begin(s, NOOP_HOOKS);
    d.parry = {
      ...d.parry!,
      phase: 'windup',
      msLeft: 5000,
      durationMs: 10000,
      effectivePerfectWindowMs: 2000,
      perfectStartPct: 0.4,
      perfectEndPct: 0.6,
    };
    const widthBefore = perfectWindowBounds(d.parry).endPct - perfectWindowBounds(d.parry).startPct;
    applyParryWindowBonus(d, 100); // +100% -> 4000ms (0.40 width)
    const boundsAfter = perfectWindowBounds(d.parry!);
    expect(boundsAfter.endPct - boundsAfter.startPct).toBeGreaterThan(widthBefore + 0.15);
    // Progress at 0.35 (msLeft=6500) was outside [0.4, 0.6], now inside widened [0.3, 0.7]
    expect(isInPerfectWindow({ ...d.parry!, msLeft: 6500 })).toBe(true);
  });

  it('clamps glancing unparried strike so penaltyAmount >= 2 cannot kill at 2 hearts', () => {
    const s = startFight({
      save: { selectedFighter: 'Axolotl' },
      level: testLevel({ rules: { hearts: 2 }, foes: [{ name: 'Dummy', hp: 500 }] }),
      features: ['hearts'],
    });
    const d = begin(s, NOOP_HOOKS);
    applyUnparriedStrike(d, {
      attackName: 'Glance',
      icon: 'lorc/sword-clash',
      counter: { kind: 'any' },
      cooldownMs: 8000,
      windupMs: 8000,
      perfectWindowMs: 2000,
      penalty: 'glancing',
      penaltyAmount: 3,
    });
    expect(d.hearts).toBe(1);
    expect(d.status).toBe('playing');
  });

  it('increments parry.perfectParries even when staggerMs <= 0', () => {
    let s = startFight({
      save: { selectedFighter: 'Axolotl' },
      level: testLevel({
        foes: [
          {
            name: 'No-Stagger Foe',
            hp: 500,
            parry: {
              attackName: 'Quick Jab',
              icon: 'lorc/sword-clash',
              counter: { kind: 'any' },
              cooldownMs: 8000,
              windupMs: 10000,
              perfectWindowMs: 2500,
              staggerMs: 0,
              penalty: 'heart',
            },
          },
        ],
      }),
      features: ['hearts', 'gear'],
    });
    s = {
      ...s,
      parry: {
        ...s.parry!,
        phase: 'windup',
        msLeft: 5000,
        durationMs: 10000,
        perfectStartPct: 0.4,
        perfectEndPct: 0.6,
      },
    };
    const after = playSet(s);
    expect(after.perfectParriesLanded).toBe(1);
    expect(after.parry?.phase).toBe('calm');
    expect(after.parry?.perfectParries).toBe(1);
  });
});

describe('BUG-ENG-18: Growth Set tests & lastSetColor recognize Wild cards', () => {
  it('grants growth stacks for allCircle & allDiffColor with Wild cards and records Wild same-color lastSetColor', () => {
    const { WEAPON_GROWTH, growthKey } = require('@/adventure/data/weaponGrowth') as typeof import('@/adventure/data/weaponGrowth');
    const findWeaponWithTest = (testName: string) =>
      Object.entries(WEAPON_GROWTH).find(([, tracks]) =>
        tracks.some(t => t.watch.on === 'set' && t.watch.test === testName)
      )?.[0];

    const circleWid = findWeaponWithTest('allCircle');
    expect(circleWid).toBeDefined();
    let s = createRun(
      testLevel({ foes: [{ name: 'Dummy', hp: 500 }] }),
      testSave({ selectedFighter: 'Axolotl', armory: [circleWid!], charms: [circleWid!] }),
      { seed: 1, features: new Set(['hearts', 'gear']) }
    );
    // 2 ovals + 1 Wild card with underlying shape='diamond' & color='purple' (2 red + 1 wild)
    const circleTrio: [Card, Card, Card] = [
      mkCard('wc0', 'oval', 'red', 1),
      mkCard('wc1', 'oval', 'red', 2),
      mkCard('wc2', 'diamond', 'purple', 3, { isWild: true }),
    ];
    s = { ...s, board: [circleTrio[0], circleTrio[1], circleTrio[2], ...s.board.slice(3)] };
    const afterCircle = playSet(s, circleTrio);
    const circleTrackIdx = WEAPON_GROWTH[circleWid!].findIndex(t => t.watch.on === 'set' && t.watch.test === 'allCircle');
    const cTr = afterCircle.growth[growthKey(circleWid!, circleTrackIdx)];
    expect((cTr?.progress ?? 0) + (cTr?.stacks ?? 0)).toBeGreaterThan(0);
    // 2 red + 1 Wild must record lastSetColor = 'red' (not null!)
    expect(afterCircle.growthMemo.lastSetColor).toBe('red');

    const diffColorWid = findWeaponWithTest('allDiffColor');
    expect(diffColorWid).toBeDefined();
    let s2 = createRun(
      testLevel({ foes: [{ name: 'Dummy', hp: 500 }] }),
      testSave({ selectedFighter: 'Axolotl', armory: [diffColorWid!], charms: [diffColorWid!] }),
      { seed: 1, features: new Set(['hearts', 'gear']) }
    );
    // 1 red + 1 green + 1 Wild card with underlying duplicate color='red' -> concrete colors {red, green} are all distinct!
    const diffTrio: [Card, Card, Card] = [
      mkCard('wd0', 'oval', 'red', 1),
      mkCard('wd1', 'oval', 'green', 2),
      mkCard('wd2', 'oval', 'red', 3, { isWild: true }),
    ];
    s2 = { ...s2, board: [diffTrio[0], diffTrio[1], diffTrio[2], ...s2.board.slice(3)] };
    const afterDiff = playSet(s2, diffTrio);
    const diffTrackIdx = WEAPON_GROWTH[diffColorWid!].findIndex(t => t.watch.on === 'set' && t.watch.test === 'allDiffColor');
    const dTr = afterDiff.growth[growthKey(diffColorWid!, diffTrackIdx)];
    expect((dTr?.progress ?? 0) + (dTr?.stacks ?? 0)).toBeGreaterThan(0);
  });
});

describe('BUG-ENG-19: ricochetCompactRebounce does not clamp down ricochetCircleBonus on >=12-card boards', () => {
  it('keeps 100% Circle bounce chance intact on a 12-card board when compact rebounce is also equipped', () => {
    let s = withWeapons(
      startFight({
        save: { selectedFighter: 'Axolotl' },
        level: testLevel({ rules: { boardSize: 12 }, foes: [{ name: 'Dummy', hp: 500 }] }),
        features: ['hearts', 'gear'],
      }),
      relic(
        [{ trigger: { on: 'firstSetOfWave' }, effects: [{ do: 'ricochet', count: 1 }] }],
        {
          ricochetCircleBonus: { pct: 100, maxPct: 100, refillCircle: false },
          ricochetCompactRebounce: { pctPerMissingSlot: 10, maxPct: 0, shrinkPerHit: 0 },
        },
        'ricochet-both'
      )
    );
    // Make every board card an oval so every ricochet target triggers circleSpec (100% bounce)
    s = { ...s, board: s.board.map(c => ({ ...c, shape: 'oval' as const })) };
    const set = findSet(s)!;
    const after = playSet(s, set);
    // With 100% circle bounce (maxExtra = 4), total ricochets must be 1 + 4 = 5 (before fix: clamped to 0% -> 1!)
    expect(after.fightMetrics.ricochets).toBe(5);
  });
});

describe('BUG-ENG-20: quenchFires clears burnMults/burnIgnitedBy so re-ignited cards never inherit stale ×2 burnMult', () => {
  it('clears burnMults on quench and deals ×1 burn when later re-ignited on a ×1 turn', () => {
    // 1. Ignite a specific card with burnMult=2, then immediately quench it via quenchFires in the same turn
    let s = withWeapons(
      startFight({
        save: { selectedFighter: 'Axolotl' },
        level: testLevel({ foes: [{ name: 'Dummy', hp: 500 }] }),
        features: ['hearts', 'gear'],
      }),
      relic([
        { trigger: { on: 'firstSetOfWave' }, effects: [{ do: 'ignite', count: 1 }, { do: 'quenchFires' }] },
      ])
    );
    s = { ...s, nextSetMultiplier: 2 };
    const afterQuench = playSet(s);
    expect(Object.keys(afterQuench.burnMults ?? {})).toHaveLength(0);
    expect(Object.keys(afterQuench.burnIgnitedBy ?? {})).toHaveLength(0);
    expect(afterQuench.board.some(c => c.onFire)).toBe(false);

    // 2. Also verify igniteCardSlots clears a pre-existing stale burnMults[id] when re-ignited with burnMult=1
    const targetId = afterQuench.board[0].id;
    const staleState: RunState = {
      ...afterQuench,
      burnMults: { [targetId]: 2 },
    };
    const d = begin(staleState, NOOP_HOOKS);
    const { igniteCardSlots } = require('@/adventure/engine/fight') as typeof import('@/adventure/engine/fight');
    igniteCardSlots(d, [0], 1);
    expect(d.burnMults?.[targetId]).toBeUndefined();
  });
});

describe('BUG-ENG-21: synthesizeHighlightSnapshot stays in bounds on 6/9-card boards and resets foeHpBefore across waves', () => {
  it('clamps effect slots within board.length and detects wave transitions', () => {
    const entryW1: FightLogEntry = {
      t: 3000,
      kind: 'set',
      wave: 0,
      damage: 50,
      setDamage: 50,
      coins: 3,
      heartsDelta: 0,
      foeHp: 0,
      foeMaxHp: 50,
      hearts: 3,
      lines: [],
    };
    const entryW2: FightLogEntry = {
      t: 6000,
      kind: 'set',
      wave: 1,
      damage: 40,
      setDamage: 20,
      coins: 3,
      heartsDelta: 0,
      foeHp: 160,
      foeMaxHp: 200,
      hearts: 3,
      lines: [
        { type: 'blast', amount: 5 },
        { type: 'laser', amount: 5 },
        { type: 'ricochet', amount: 5 },
        { type: 'hit', amount: 5, text: 'Burn' },
      ],
    };
    const replayData: FightReplayData = {
      levelId: '1-1',
      levelName: 'Test',
      foeName: 'Wave Boss',
      fighter: 'Axolotl',
      status: 'won',
      endReason: 'defeated',
      maxHearts: 3,
      boardSize: 6,
      totalDamage: 90,
      matches: 2,
      mistakes: 0,
      elapsedMs: 6000,
      weapons: [],
      weaponBuilds: {},
      skillNodes: [],
      log: [entryW1, entryW2],
    };

    const snap = synthesizeHighlightSnapshot(replayData, 1, []);
    expect(snap).not.toBeNull();
    expect(snap!.boardBefore).toHaveLength(6);
    expect(snap!.events.some(ev => (ev.slots?.length ?? 0) > 0)).toBe(true);
    // Zero out-of-bounds slots or undefined cards on a 6-card board!
    for (const ev of snap!.events) {
      for (const sl of ev.slots ?? []) {
        expect(sl).toBeGreaterThanOrEqual(0);
        expect(sl).toBeLessThan(6);
      }
      for (const c of ev.cards ?? []) {
        expect(c).toBeDefined();
      }
    }
    // Opening move of Wave 2 must start from Wave 2's foeMaxHp (200), not Wave 1's 0!
    expect(snap!.foeHpBefore).toBe(200);
    expect(snap!.foeHpAfter).toBe(160);
  });
});

describe('BUG-ENG-22: Gauntlet computeClearScore uses total multi-wave encounter HP (not single-wave foeMaxHp)', () => {
  it('computes accurate damageRatio on 3-wave 5-5 The Hydra when losing on Wave 2', () => {
    const hydra = getLevel('5-5');
    const totalHydraHp = hydra.foes.reduce((sum, f) => sum + f.hp, 0);
    expect(hydra.foes.length).toBe(3);

    const baseRun = startFight({ level: hydra });
    // Simulate dying on Wave 2 with 35,000 total damage (Wave 1 15k + 20k into Wave 2's 23k)
    const lostWave2: RunState = {
      ...baseRun,
      status: 'lost',
      endReason: 'hearts',
      wave: 1,
      foeMaxHp: hydra.foes[1].hp,
      foeHp: hydra.foes[1].hp - 20000,
      totalDamage: 35000,
    };

    const metrics = computeClearScore(lostWave2, hydra);
    // 35,000 / 84,000 ≈ 0.4167 (Before fix: min(1.5, 35000 / 23000) = 1.50!!)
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
    const log: FightLogEntry[] = [
      {
        t: 2000,
        kind: 'set',
        wave: 0,
        damage: 26,
        setDamage: 6,
        coins: 3,
        heartsDelta: 0,
        foeHp: 974,
        foeMaxHp: 1000,
        hearts: 5,
        set: {
          cards: 6,
          baseCards: 6,
          cardBonus: 0,
          collateral: {},
          flatBonus: 0,
          multiplier: 1,
          rainbow: false,
          extra: 0,
          hit: 6,
          diffTraits: 1,
          graceUsed: false,
          sinceLastMs: 2000,
          combo: 1,
        },
        lines: [
          { type: 'fire', amount: 3, sourceRef: 'weapon:flint-spark' },
          { type: 'blast', amount: 20, sourceRef: 'weapon:blast-powder' },
        ],
      },
    ];
    const story = buildDamageStory({ ...s, log, totalDamage: 26 });
    const blastSrc = story.sources.find(src => src.id === 'weapon:blast-powder');
    const flintSrc = story.sources.find(src => src.id === 'weapon:flint-spark');
    // The 20 follow-up damage came 100% from Blast Powder; Flint Spark only ignited 3 cards (0 damage)!
    expect(blastSrc?.totalDamage).toBe(20);
    expect(flintSrc).toBeUndefined();
  });
});

describe('BUG-ENG-25: Bot prioritizes cracked Sticky Piñatas and recognizes Wild cards in colorSets', () => {
  it('scores cracked Piñata (health: undefined, wasSticky: true) higher than uncracked Piñata (health: 2)', () => {
    const s = startFight({
      save: { selectedFighter: 'Axolotl' },
      level: testLevel({ foes: [{ name: 'Dummy', hp: 500 }] }),
      features: ['hearts', 'gear'],
    });
    const board: Card[] = [
      // Set A (slots 0,1,2): contains UNCRACKED Piñata (health: 2, bounty: 10)
      mkCard('a0', 'oval', 'red', 1, { health: 2, bounty: 10 }),
      mkCard('a1', 'oval', 'red', 2),
      mkCard('a2', 'oval', 'red', 3),
      // Set B (slots 3,4,5): contains CRACKED Piñata (health: undefined, wasSticky: true, bounty: 10)
      mkCard('b0', 'diamond', 'green', 1, { health: undefined, wasSticky: true, bounty: 10 }),
      mkCard('b1', 'diamond', 'green', 2),
      mkCard('b2', 'diamond', 'green', 3),
    ];
    const state: RunState = { ...s, board };
    // Put uncracked Set A first so any tie would deterministically pick Set A under detRng.pick(xs => xs[0])
    const setA = [board[0], board[1], board[2]];
    const setB = [board[3], board[4], board[5]];
    const detRng = {
      state: 1,
      next: () => 0,
      int: () => 0,
      pick: <T,>(xs: readonly T[]): T => xs[0],
      shuffle: <T,>(xs: readonly T[]): T[] => [...xs],
    };
    const picked = chooseSet(state, [setA, setB], BOTS.expert, detRng, {});
    expect(picked.some((c: Card) => c.id === 'b0')).toBe(true);
  });

  it('recognizes Wild cards when pursuing colorSets / sameColorSets challenges', () => {
    const lvl = testLevel({ challenge: { kind: 'colorSets', color: 'red', n: 3 } });
    const s = startFight({
      save: { selectedFighter: 'Axolotl' },
      level: lvl,
      features: ['hearts', 'gear'],
    });
    const nonRedSet = [
      mkCard('g0', 'oval', 'green', 1),
      mkCard('g1', 'oval', 'green', 2),
      mkCard('g2', 'oval', 'green', 3),
    ];
    const wildRedSet = [
      mkCard('r0', 'diamond', 'red', 1),
      mkCard('r1', 'diamond', 'red', 2),
      mkCard('w2', 'squiggle', 'purple', 3, { isWild: true }),
    ];
    const state: RunState = { ...s, board: [...nonRedSet, ...wildRedSet] };
    const detRng = {
      state: 1,
      next: () => 0,
      int: () => 0,
      pick: <T,>(xs: readonly T[]): T => xs[0],
      shuffle: <T,>(xs: readonly T[]): T[] => [...xs],
    };
    const picked = chooseSet(state, [nonRedSet, wildRedSet], BOTS.expert, detRng, {});
    expect(picked.some((c: Card) => c.id === 'w2')).toBe(true);
  });
});

describe('BUG-ENG-26: explainStarBreakdown displays "Best hit X!" for bigHit challenges instead of unreachable branch', () => {
  it('renders Best hit message for 3-star bigHit completion', () => {
    const lvl = testLevel({ challenge: { kind: 'bigHit', n: 12 } });
    const s: RunState = {
      ...startFight({ level: lvl }),
      status: 'won',
      endReason: 'defeated',
      foeHp: 0,
      challengeMet: true,
      biggestHit: 42,
    };
    const rows = explainStarBreakdown(lvl, s, 3);
    expect(rows[2].reason).toBe('Best hit 42!');
  });
});

describe('BUG-ENG-27: simplify() Double Clarity extension reflashes Crafty Platypus Veiled Shells', () => {
  it('reflashes face-down Veiled Shells when Double Clarity mutates a second trait during simplify extension', () => {
    let s = withWeapons(
      startFight({
        save: { selectedFighter: 'Crafty Platypus' },
        level: testLevel({ foes: [{ name: 'Dummy', hp: 500 }] }),
        features: ['hearts', 'gear'],
      }),
      relic([], { doubleClarityChance: 100 }, 'double-clarity')
    );
    s = {
      ...s,
      elapsedMs: 5000,
      simplified: { attribute: 'shape', value: 'oval', remainingMs: 4000 },
      board: s.board.map((c, i) => (i === 0 ? { ...c, veiled: true, veiledFlashUntilMs: undefined } : c)),
    };
    const d = begin(s, NOOP_HOOKS);
    simplify(d, 6000);
    const next = finish(d, s);
    expect(next.simplified?.also).toBeDefined();
    // Veiled Shell at slot 0 must be reflashed face-up so player can see its mutated trait!
    expect(next.board[0].veiled).toBe(false);
    expect(next.board[0].veiledFlashUntilMs).toBe(5000 + 1500);
  });
});

describe('BUG-ENG-28: setWouldGrow recognizes allCircle and allDiffColor (and Wild cards) (reported by @adv-data #12)', () => {
  it('returns true for allCircle and allDiffColor growth weapons', () => {
    const { WEAPON_GROWTH } = require('@/adventure/data/weaponGrowth') as typeof import('@/adventure/data/weaponGrowth');
    const findWeaponWithTest = (testName: string) =>
      Object.entries(WEAPON_GROWTH).find(([, tracks]) =>
        tracks.some(t => t.watch.on === 'set' && t.watch.test === testName)
      )?.[0];

    const circleWid = findWeaponWithTest('allCircle');
    expect(circleWid).toBeDefined();
    const sCircle = createRun(
      testLevel({ foes: [{ name: 'Dummy', hp: 500 }] }),
      testSave({ selectedFighter: 'Axolotl', armory: [circleWid!], charms: [circleWid!] }),
      { seed: 1, features: new Set(['hearts', 'gear']) }
    );
    const circleSet = [
      mkCard('c0', 'oval', 'red', 1),
      mkCard('c1', 'oval', 'green', 2),
      mkCard('c2', 'diamond', 'purple', 3, { isWild: true }),
    ];
    expect(setWouldGrow(sCircle, circleSet, sCircle.attributes)).toBe(true);

    const diffColorWid = findWeaponWithTest('allDiffColor');
    expect(diffColorWid).toBeDefined();
    const sDiff = createRun(
      testLevel({ foes: [{ name: 'Dummy', hp: 500 }] }),
      testSave({ selectedFighter: 'Axolotl', armory: [diffColorWid!], charms: [diffColorWid!] }),
      { seed: 1, features: new Set(['hearts', 'gear']) }
    );
    const diffColorSet = [
      mkCard('d0', 'oval', 'red', 1),
      mkCard('d1', 'oval', 'green', 1),
      mkCard('d2', 'oval', 'purple', 1),
    ];
    expect(setWouldGrow(sDiff, diffColorSet, sDiff.attributes)).toBe(true);
  });
});
