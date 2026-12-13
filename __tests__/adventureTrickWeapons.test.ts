/**
 * Trick weapons (engine/gear.ts, data/adventureWeapons.ts): weapons with
 * something to hunt for or keep up, plus the Understudy and the Encore Mask.
 */
import type { Card } from '@/types';
import { isValidCombination } from '@/utils/gameUtils';
import { runReducer } from '@/adventure/engine/run';
import { allSets, countDifferentAttributes } from '@/adventure/engine/sets';
import { ALBUM_PAGE_BONUS, albumPageOf } from '@/adventure/engine/gear';
import { cardMarkCount, MAX_CARD_MARKS } from '@/adventure/engine/cardPredicates';
import { SURGE_RULES, TRICK_RULES } from '@/adventure/data/rules';
import { charmWeapons, getArmoryWeapon } from '@/adventure/data/armory';
import { TRICK_WEAPON_IDS } from '@/adventure/data/adventureWeapons';
import { hasWeaponRole } from '@/adventure/data/weaponRoles';
import { getWeaponEvolution } from '@/adventure/data/evolutions';
import { createMaxedSave } from '@/adventure/progress';
import { BOTS, simulateRun } from '@/adventure/engine/bot';
import { getLevel } from '@/adventure/data/levels';
import type { AdventureWeapon, RunState } from '@/adventure/types';
import type { Modifiers } from '@/adventure/rules/types';
import { eventsOf, findSet, miss, playSet, relic, startFight, testLevel, tick, withWeapons } from './testUtils/adventureFight';

/** A fight holding a weapon that brings these trick numbers. */
const withTrick = (modifiers: Modifiers, s: RunState = startFight()): RunState => {
  const w = { ...relic([]), modifiers } as AdventureWeapon;
  return withWeapons(s, w);
};
const slotsOf = (s: RunState, set: Card[]) => set.map(c => s.board.findIndex(b => b.id === c.id));

describe('trick weapon data', () => {
  it('every trick weapon is in the Armory with wording and a number that grows', () => {
    const armory = createMaxedSave().armory;
    for (const id of TRICK_WEAPON_IDS) {
      expect(armory).toContain(id);
      const a = getArmoryWeapon(id, { [id]: { level: 1, tuning: {} } })!;
      const b = getArmoryWeapon(id, { [id]: { level: 5, tuning: {} } })!;
      expect(a.description.length).toBeGreaterThan(20);
      expect(b.description).not.toBe(a.description);
    }
  });
});

describe('Armory shelves', () => {
  it('every Armory weapon has a role', () => {
    for (const id of createMaxedSave().armory) expect({ id, shelved: hasWeaponRole(id) }).toEqual({ id, shelved: true });
  });
});

describe('Marker (formerly Magnet)', () => {
  it('is named Marker, leaves random Marks that stay and stack up to 5 per card, and pays per Mark matched', () => {
    const markerDef = getArmoryWeapon('magnet')!;
    expect(markerDef.name).toBe('Marker');
    let s = withTrick({ magnetDamage: 6 });
    s = tick(s, 1000);
    const totalMarks = (run: RunState) => run.board.reduce((sum, c) => sum + cardMarkCount(c, run.gear.bounty), 0);
    expect(totalMarks(s)).toBe(1);

    // Matching a card with 3 stacked Marks pays 3 × 6 = +18 Marker damage, and leaves a fresh Mark behind
    const triple = findSet(s)!;
    const targetId = triple[0].id;
    s = {
      ...s,
      board: s.board.map(c => (c.id === targetId ? { ...c, marked: true, marks: 3 } : { ...c, marked: false, marks: undefined, magnet: false })),
    };
    const next = playSet(s, s.board.filter(c => triple.some(t => t.id === c.id)));
    expect(next.log[next.log.length - 1].lines).toContainEqual({ type: 'rule', amount: 18, text: 'Marker!' });
    expect(totalMarks(next)).toBe(1);

    // Matching without any Marked card does not pay Marker!, and existing Marks remain while a new random Mark is added
    const without = findSet(next, set => set.every(c => cardMarkCount(c, next.gear.bounty) === 0));
    if (without) {
      const afterUnmarked = playSet(next, without);
      expect(afterUnmarked.log.at(-1)!.lines.some(l => l.text === 'Marker!')).toBe(false);
      expect(totalMarks(afterUnmarked)).toBe(2);
    }

    // Even after many matches without matching Marked cards, no card ever exceeds MAX_CARD_MARKS (5)
    let stacked = withTrick({ magnetDamage: 6, magnetMarks: 3 });
    stacked = tick(stacked, 1000);
    for (let i = 0; i < 30; i++) {
      stacked = playSet(stacked);
      for (const c of stacked.board) {
        expect(cardMarkCount(c, stacked.gear.bounty)).toBeLessThanOrEqual(MAX_CARD_MARKS);
        expect(c.marks ?? 0).toBeLessThanOrEqual(MAX_CARD_MARKS);
      }
    }
  });

  it('pays and scales off Bounty Poster Wanted Marks as well as stacked Marker Marks', () => {
    let s = startFight({ level: testLevel({ foes: [{ name: 'Dummy', hp: 999_000 }] }) });
    s = withWeapons(s, getArmoryWeapon('magnet')!, getArmoryWeapon('bounty-poster')!);
    s = tick(s, 1000);
    const bounty = s.gear.bounty!;
    expect(bounty).toBeTruthy();

    // Build a Set of 3 Wanted cards (0 explicit Marker Marks) -> 3 Marks matched!
    // Marker Lv1 pays 3 × 6 = 18 damage AND grows by 1 stack (3/3 Marks matched)!
    const wantedTriple = findSet(s, set =>
      set.every(c => (c as unknown as Record<string, unknown>)[bounty.attribute] === bounty.value)
    );
    // Construct deterministic 3 Wanted cards in slots 0..2 if board didn't already have an all-Wanted Set
    const wantedVal = bounty.value;
    const mkWantedBoard = () => {
      const base = [...s.board];
      const attr = bounty.attribute;
      const three: [Card, Card, Card] = [
        { ...base[0], shape: 'oval', color: 'red', number: 1, shading: 'solid', marked: false, marks: undefined, magnet: false },
        { ...base[1], shape: 'diamond', color: 'green', number: 2, shading: 'solid', marked: false, marks: undefined, magnet: false },
        { ...base[2], shape: 'squiggle', color: 'purple', number: 3, shading: 'solid', marked: false, marks: undefined, magnet: false },
      ];
      for (const card of three) {
        if (attr === 'shape') card.shape = wantedVal as Card['shape'];
        else if (attr === 'color') card.color = wantedVal as Card['color'];
        else if (attr === 'number') card.number = wantedVal as Card['number'];
      }
      // Make all 3 share the wanted attribute while differing on the other 2 -> always a valid Set!
      base[0] = three[0];
      base[1] = three[1];
      base[2] = three[2];
      return { board: base, set: three };
    };
    const { board, set } = wantedTriple
      ? {
          board: s.board.map(c => ({ ...c, marked: false, marks: undefined, magnet: false })),
          set: wantedTriple.map(c => ({ ...c, marked: false, marks: undefined, magnet: false })),
        }
      : mkWantedBoard();
    s = { ...s, board };
    const after = playSet(s, set);
    const markerDmg = (getArmoryWeapon('magnet') as AdventureWeapon).modifiers!.magnetDamage!;
    expect(after.log.at(-1)!.lines).toContainEqual({ type: 'rule', amount: markerDmg * 3, text: 'Marker!' });
    // Marker grows every 5 Marks matched (3 Wanted Marks -> progress 3, or 1+ stacks if extra Marks matched)
    const mg = after.growth['magnet#0'];
    expect((mg?.stacks ?? 0) * 5 + (mg?.progress ?? 0)).toBeGreaterThanOrEqual(3);
  });
});

describe('Bounty Poster', () => {
  it('pays per wanted card and changes after three', () => {
    let s = tick(withTrick({ bountyDamage: 2 }), 1000);
    const first = s.gear.bounty!;
    expect(first.left).toBe(3);
    for (let i = 0; i < 12 && s.gear.bounty!.attribute === first.attribute && s.gear.bounty!.value === first.value; i++) {
      const wantedSet = findSet(s, set => set.some(c => (c as unknown as Record<string, unknown>)[first.attribute] === first.value)) ?? findSet(s)!;
      s = playSet(s, wantedSet);
    }
    expect(s.gear.bounty).not.toMatchObject({ attribute: first.attribute, value: first.value });
    expect(s.log.flatMap(e => e.lines).some(l => l.text === 'Bounty!')).toBe(true);
  });
});

describe('Mirror Shard', () => {
  it('pays when a Set reuses a slot of the previous Set', () => {
    let s = withTrick({ mirrorDamage: 5 });
    const first = findSet(s)!;
    const slots = slotsOf(s, first);
    s = playSet(s, first);
    expect(s.gear.lastSetSlots.sort()).toEqual(slots.sort());
    const reuse = findSet(s, set => slotsOf(s, set).some(i => slots.includes(i)));
    expect(reuse).toBeDefined();
    if (!reuse) throw new Error('missing reuse Set');
    s = playSet(s, reuse);
    expect(s.log[s.log.length - 1].lines).toContainEqual({ type: 'rule', amount: 5, text: 'Mirror!' });
  });
});

describe('Odd One Out and the Collector\'s Album', () => {
  it('Odd One Out pays Sets with exactly one trait different', () => {
    const s = withTrick({ oddOneOutDamage: 4 });
    const one = findSet(s, set => countDifferentAttributes(set, s.attributes) === 1);
    expect(one).toBeDefined();
    if (!one) throw new Error('missing 1-diff Set');
    const after = playSet(s, one);
    expect(after.log[after.log.length - 1].lines).toContainEqual({ type: 'rule', amount: 4, text: 'Odd one out!' });
  });

  it('the Album fills one page per trait, pays on the last and starts over', () => {
    let s = withTrick({ albumDamage: 24 });
    let paid = false;
    for (let i = 0; i < 80 && !paid; i++) {
      const page = findSet(s, set => albumPageOf(set, s.attributes, s.gear.album) !== null);
      s = playSet(s, page ?? findSet(s)!);
      paid = s.log[s.log.length - 1].lines.some(l => l.text === 'Album complete!' && l.amount === 24);
    }
    expect(paid).toBe(true);
    expect(s.gear.album).toEqual([]);
  });
});

describe('Snowball and the Glass Sword', () => {
  it('Snowball starts at 0, scales infinitely on clean matches, and resets to 0 on an unshielded mistake (Shield protects Snowball)', () => {
    let s = withTrick({ snowballStep: 2 });
    expect(s.gear.snowball).toBe(0);
    // First match scores with 0 bonus, then increments to 1
    s = playSet(s);
    expect(s.gear.snowball).toBe(1);
    expect(s.log[s.log.length - 1].lines.some(l => l.text === 'Snowball')).toBe(false);
    // Scales infinitely past any legacy cap (e.g. 12 clean matches!)
    for (let i = 0; i < 11; i++) s = playSet(s);
    expect(s.gear.snowball).toBe(12);
    expect(s.log[s.log.length - 1].lines).toContainEqual({ type: 'rule', amount: 22, text: 'Snowball' });
    // Shield absorbs first mistake and skips onMistakeGear (D2)
    s = miss(s);
    expect(s.gear.snowball).toBe(12);
    // Unshielded mistake resets Snowball all the way to 0!
    s = miss(s);
    expect(s.gear.snowball).toBe(0);
  });

  it('the Glass Sword pays until an unshielded mistake shatters it (Shield protects Glass Sword)', () => {
    let s = withTrick({ glassDamage: 6, glassWindowMs: 6000 });
    s = playSet(s);
    expect(s.log[s.log.length - 1].lines).toContainEqual({ type: 'rule', amount: 6, text: 'Glass Sword' });
    s = miss(s);
    expect(s.gear.glassBroken).toBe(false);
    s = miss(s);
    expect(s.gear.glassBroken).toBe(true);
    s = playSet(s);
    expect(s.log[s.log.length - 1].lines.some(l => l.text === 'Glass Sword')).toBe(false);
  });

  it('the Glass Sword also shatters after its window without a Set', () => {
    let s = withTrick({ glassDamage: 6, glassWindowMs: 6000 });
    s = tick(s, 5000, 1000);
    expect(s.gear.glassBroken).toBe(false);
    s = tick(s, 2000, 1000);
    expect(s.gear.glassBroken).toBe(true);
  });
});

describe('Devil\'s Bargain', () => {
  it('pays for the heart it took and every other missing heart', () => {
    let s = withTrick({ missingHeartDamage: 4 }, startFight({ save: { selectedFighter: 'Corgi' }, features: ['hearts', 'gear'] }));
    s = playSet(s);
    expect(s.log[s.log.length - 1].lines).toContainEqual({ type: 'rule', amount: 4, text: "Devil's Bargain" });
    s = playSet(miss(s));
    expect(s.log[s.log.length - 1].lines).toContainEqual({ type: 'rule', amount: 8, text: "Devil's Bargain" });
  });
});

describe('Wild Card', () => {
  it('a wild card makes a Set with any two cards', () => {
    const s = startFight();
    const [a, b, c] = s.board;
    const wild = { ...c, isWild: true };
    expect(isValidCombination([a, b, wild], s.attributes).isValid).toBe(true);
    const board = s.board.map(x => (x.id === c.id ? wild : x));
    const n = board.length - 1;
    expect(allSets(board, s.attributes).filter(set => set.some(x => x.isWild))).toHaveLength((n * (n - 1)) / 2);
  });

  it('wild cards are dealt by chance, one at a time, and score as a Set', () => {
    let s = withTrick({ wildChance: 100 });
    s = playSet(s);
    expect(s.board.filter(c => c.isWild)).toHaveLength(1);
    const before = s.matches;
    s = playSet(s, findSet(s, set => set.some(c => c.isWild)));
    expect(s.matches).toBe(before + 1);
    expect(s.board.filter(c => c.isWild).length).toBeLessThanOrEqual(1);
  });
});

describe('Twin Seed', () => {
  it('deals twins that point at each other; matching one destroys the other for damage', () => {
    let s = withTrick({ twinChance: 100, twinDamage: 5 });
    s = playSet(s);
    const twins = s.board.filter(c => c.twinOf);
    expect(twins.length).toBeGreaterThanOrEqual(2);
    for (const t of twins) expect(s.board.find(c => c.id === t.twinOf)?.twinOf).toBe(t.id);
    const set = findSet(s, cards => cards.some(c => c.twinOf));
    expect(set).toBeDefined();
    if (!set) throw new Error('missing Twin Set');
    const partnerIds = set.map(c => c.twinOf).filter(Boolean);
    s = playSet(s, set);
    expect(s.log[s.log.length - 1].lines).toContainEqual({ type: 'hit', amount: 5 * 16, text: 'Twin' });
    for (const id of partnerIds) expect(s.board.some(c => c.id === id)).toBe(false);
  });
});

describe('Fog Lantern', () => {
  it('deals face-down cards that flip up after 8s as power cards', () => {
    let s = withTrick({ fogChance: 100, fogBonus: 7 });
    s = playSet(s);
    const fogged = s.board.filter(c => c.fogFlipAt !== undefined);
    expect(fogged.length).toBeGreaterThan(0);
    expect(fogged.every(c => c.isFaceDown)).toBe(true);
    s = tick(s, 9000, 1000);
    for (const f of fogged) {
      const now = s.board.find(c => c.id === f.id);
      if (!now) continue;
      expect(now.isFaceDown).toBeFalsy();
      expect(now.bonusPoints).toBeGreaterThanOrEqual(7);
    }
  });
});

describe('Understudy', () => {
  it('copies the charm to its left at the higher of both levels, and does nothing in the first slot', () => {
    const [blast, copy] = charmWeapons(['blast-powder', 'understudy'], { understudy: { level: 2, tuning: {} } });
    expect(copy.id).toBe('understudy');
    expect(copy.effects.explosionChance).toBe(getArmoryWeapon('blast-powder', { 'blast-powder': { level: 2, tuning: {} } })!.effects.explosionChance);
    expect(copy.shortDescription).toContain(blast.name);

    const [, highCopy] = charmWeapons(['blast-powder', 'understudy'], {
      'blast-powder': { level: 4, tuning: { explosionChance: 4 } },
      understudy: { level: 1, tuning: {} },
    });
    expect(highCopy.effects.explosionChance).toBe(
      getArmoryWeapon('blast-powder', { 'blast-powder': { level: 4, tuning: {} } })!.effects.explosionChance
    );

    const [alone] = charmWeapons(['understudy', 'blast-powder']);
    expect(alone.effects).toEqual({});
  });

  it('a copied trick weapon stacks with the original', () => {
    const save = { ...createMaxedSave(), charms: ['magnet', 'understudy'], skillNodes: {}, upgrades: {} };
    const s = startFight({ save });
    expect(s.weapons.map(w => w.id)).toEqual(['magnet', 'understudy']);
    const orig = (s.weapons[0] as AdventureWeapon).modifiers!;
    const copy = (s.weapons[1] as AdventureWeapon).modifiers!;
    const expectedLevel = Math.max(s.weaponBuilds.understudy?.level ?? 1, s.weaponBuilds.magnet?.level ?? 1);
    expect(copy.magnetDamage).toBe(
      (getArmoryWeapon('magnet', { magnet: { level: expectedLevel, tuning: {} } }) as AdventureWeapon).modifiers!.magnetDamage
    );
    expect(orig.magnetDamage).toBeGreaterThan(0);
  });
});

describe('Encore Mask', () => {
  it('extends per-weapon evolutions, boosts Sets while evolved, blasts + arms Curtain Call ×1.3, and resets cleanly to 0 progress after cooldown', () => {
    const evo = getWeaponEvolution('blast-powder:cluster-charge')!;
    const save = {
      ...createMaxedSave(),
      selectedFighter: 'Axolotl' as const,
      charms: ['blast-powder', 'encore-mask'],
      equippedEvolutions: { 'blast-powder': evo.id, 'encore-mask': 'encore-mask:standing-ovation' },
      skillNodes: {},
      upgrades: {},
    };
    let s = startFight({ save, features: ['hearts', 'gear', 'evolutions'] });
    const encore = s.weapons.find(w => w.id === 'encore-mask') as AdventureWeapon;
    const extraMs = encore.modifiers!.evolutionDurationMs!;
    const encoreDmg = encore.modifiers!.encoreDamage!;

    s = runReducer(s, { type: 'DEV_TRIGGER_EVO', weaponId: 'blast-powder' });
    const active = s.weaponEvolutions.find(t => t.weaponId === 'blast-powder')!;
    expect(active.phase).toBe('active');
    expect(active.durationMs).toBe(evo.durationMs + extraMs);

    // Permanent evolution stays active past durationMs; Ascending it triggers Encore blast (grown +4 on ignition and +4 on Ascension) + Curtain Call (×1.3) and resets overcharge cleanly
    s = tick(s, active.durationMs + 1000, 1000);
    expect(s.weaponEvolutions.find(t => t.weaponId === 'blast-powder')!.phase).toBe('active');
    s = runReducer(s, { type: 'DEV_TRIGGER_EVO', weaponId: 'blast-powder' });
    const ascended = s.weaponEvolutions.find(t => t.weaponId === 'blast-powder')!;
    expect(ascended.phase).toBe('active');
    expect(ascended.ascensionTier).toBe(2);
    expect(s.log.flatMap(e => e.lines)).toContainEqual(expect.objectContaining({ type: 'hit', amount: (encoreDmg + 8) * 16, text: 'Encore!' }));
    expect(s.nextSetMultiplier).toBeCloseTo(1.3, 4);
    expect(ascended.overchargeProgress).toBe(0);
    expect(ascended.almostReady).toBe(false);
  });
});

describe('trick weapons in real fights', () => {
  it('bots finish fights holding every trick weapon, and the log still adds up', () => {
    const base = { ...createMaxedSave(), skillNodes: {}, upgrades: {} };
    for (const id of ['2-3', '3-5', '4-2']) {
      for (let i = 0; i < TRICK_WEAPON_IDS.length; i += 3) {
        const charms = ['blast-powder', ...TRICK_WEAPON_IDS.slice(i, i + 3)];
        const { state } = simulateRun(getLevel(id), { ...base, charms }, BOTS.average, 7 + i);
        expect(['won', 'lost']).toContain(state.status);
        expect(state.log.reduce((a, e) => a + e.damage, 0)).toBe(state.totalDamage);
        expect(state.board.filter(c => c.isWild).length).toBeLessThanOrEqual(3);
      }
    }
  });
});

// ─── Board gambles: a harder board for a bigger payoff ──────────────────────

const lastLines = (s: RunState) => s.log[s.log.length - 1].lines;

describe('Cursed Idol', () => {
  it('a cursed card is out of play, then lifts as a ×1.35 card or passes the curse on', () => {
    let s = withTrick({ curseChance: 100 });
    s = playSet(s);
    const cursed = s.board.filter(c => c.cursedUntil !== undefined);
    expect(cursed.length).toBeGreaterThan(0);
    expect(cursed.every(c => c.locked)).toBe(true);
    expect(allSets(s.board, s.attributes).flat().some(c => c.locked)).toBe(false);
    s = tick(s, 11000, 1000);
    for (const c of cursed) {
      const now = s.board.find(b => b.id === c.id);
      if (now) expect(!!now.doubler || !now.locked).toBe(true);
    }
    const doubled = findSet(s, set => set.some(c => c.doubler));
    expect(doubled).toBeDefined();
    if (!doubled) throw new Error('missing doubler Set');
    s = playSet(s, doubled);
    expect(lastLines(s)).toContainEqual({
      type: 'rule',
      amount: TRICK_RULES.curseMultiplier,
      text: `Curse broken ×${TRICK_RULES.curseMultiplier}`,
    });
  });
});

describe('Chain Gang', () => {
  it('chains two cards; together they pay, alone a chained card stays', () => {
    let s = tick(withTrick({ chainDamage: 12 }), 1000);
    const chained = s.board.filter(c => c.shackle);
    expect(chained).toHaveLength(2);
    expect(chained[0].shackle).toBe(chained[1].id);
    const alone = findSet(s, set => set.filter(c => c.shackle).length === 1);
    if (alone) {
      const after = playSet(s, alone);
      const kept = alone.find(c => c.shackle)!;
      expect(after.board.some(c => c.id === kept.id)).toBe(true);
    }
    const both = findSet(s, set => set.filter(c => c.shackle).length === 2);
    expect(both).toBeDefined();
    if (!both) throw new Error('missing Chain Gang both Set');
    s = playSet(s, both);
    expect(lastLines(s)).toContainEqual({ type: 'rule', amount: 12, text: 'Chain Gang!' });
    expect(s.board.filter(c => c.shackle)).toHaveLength(2);
  });
});

describe('Thorn Bush', () => {
  it('thorn cards pay when matched in time and cost a heart when left', () => {
    let s = withTrick({ thornChance: 100, thornDamage: 6 }, startFight({ save: { selectedFighter: 'Corgi' }, features: ['hearts', 'gear'] }));
    s = playSet(s);
    const thorny = s.board.filter(c => c.thornAt !== undefined);
    expect(thorny.length).toBeGreaterThan(0);
    const paid = playSet(s, findSet(s, set => set.some(c => c.thornAt !== undefined)));
    expect(lastLines(paid).some(l => l.text === 'Thorns' && (l.amount ?? 0) >= 6)).toBe(true);
    const hearts = s.hearts!;
    s = tick(s, 31000 + 6000 * Math.max(0, s.attributes.length - 3), 1000);
    expect(s.hearts).toBeLessThan(hearts);
    expect(s.board.some(c => thorny.some(t => t.id === c.id) && c.thornAt !== undefined)).toBe(false);
  });
});

describe('Rust', () => {
  it('cards lose damage as they sit, never below nothing, and the oldest turns golden (+8¢) after 7 Sets', () => {
    let s = withTrick({ rustGold: 18 });
    s = playSet(s);
    expect(s.board.some(c => c.rust === 1)).toBe(true);
    for (let i = 0; i < 12; i++) s = playSet(s, findSet(s, set => !set.some(c => c.rusted)) ?? findSet(s));
    const golden = s.board.filter(c => c.rusted);
    expect(golden.length).toBeGreaterThan(0);
    expect(golden.every(c => (c.bonusPoints ?? 0) >= 18 && (c.bonusMoney ?? 0) >= TRICK_RULES.rustCoins && c.rust === undefined)).toBe(true);
    let rustyState = s;
    let rusty = findSet(rustyState, set => set.every(c => (c.rust ?? 0) >= 1 && !c.bonusPoints));
    for (let seed = 1; !rusty && seed <= 20; seed++) {
      rustyState = withTrick({ rustGold: 18 }, startFight({ seed }));
      for (let step = 0; !rusty && step < 8; step++) {
        rustyState = playSet(rustyState);
        rusty = findSet(rustyState, set => set.every(c => (c.rust ?? 0) >= 1 && !c.bonusPoints));
      }
    }
    expect(rusty).toBeDefined();
    if (!rusty) throw new Error('missing rusty Set');
    const before = rustyState.totalDamage;
    rustyState = playSet(rustyState, rusty);
    expect(rustyState.totalDamage).toBeGreaterThanOrEqual(before);
    expect(rustyState.log[rustyState.log.length - 1].setDamage).toBeGreaterThanOrEqual(0);
  });
});

describe('Tar Pit', () => {
  it('one row is sticky: its cards take two matches, and Sets there pay', () => {
    let s = tick(withTrick({ tarDamage: 5 }), 1000);
    const row = s.gear.tarRow!;
    expect(row).not.toBeNull();
    const inRow = s.board.filter((_, i) => Math.floor(i / 3) === row);
    expect(inRow.every(c => c.tar === 1)).toBe(true);
    expect(s.board.filter((_, i) => Math.floor(i / 3) !== row).some(c => c.tar)).toBe(false);
    const set = findSet(s, cards => cards.some(c => c.tar));
    expect(set).toBeDefined();
    if (!set) throw new Error('missing Tar Pit Set');
    const sticky = set.filter(c => c.tar);
    s = playSet(s, set);
    expect(lastLines(s)).toContainEqual({ type: 'rule', amount: 5, text: 'Tar Pit' });
    for (const c of sticky) expect(s.board.find(b => b.id === c.id)?.tar).toBe(2);
  });
});

describe('Decoy', () => {
  it('deals unmarked near-copies; matching one with its original pays', () => {
    let s = withTrick({ decoyChance: 100, decoyDamage: 10 });
    s = playSet(s);
    const decoys = s.board.filter(c => c.decoyOf && s.board.some(o => o.id === c.decoyOf));
    expect(decoys.length).toBeGreaterThan(0);
    for (const dcy of decoys) {
      const original = s.board.find(o => o.id === dcy.decoyOf)!;
      expect(s.attributes.filter(a => (dcy as unknown as Record<string, unknown>)[a] !== (original as unknown as Record<string, unknown>)[a])).toHaveLength(1);
    }
    let pair = findSet(s, set => set.some(c => c.decoyOf && set.some(o => o.id === c.decoyOf)));
    for (let seed = 1; !pair && seed <= 25; seed++) {
      s = withTrick({ decoyChance: 100, decoyDamage: 10 }, startFight({ seed }));
      for (let step = 0; !pair && step < 10; step++) {
        s = playSet(s);
        pair = findSet(s, set => set.some(c => c.decoyOf && set.some(o => o.id === c.decoyOf)));
      }
    }
    expect(pair).toBeDefined();
    if (!pair) throw new Error('missing Decoy pair Set');
    s = playSet(s, pair);
    expect(lastLines(s)).toContainEqual({ type: 'rule', amount: 10, text: 'Decoy found!' });
  });
});

describe('Long Fuse', () => {
  it('fused cards pay in their last 8 seconds and burn out as duds, without ever leaving the board Set-less', () => {
    let s = withTrick({ fuseChance: 100, fuseDamage: 6 });
    s = playSet(s);
    expect(s.board.some(c => c.fuseAt !== undefined)).toBe(true);
    s = tick(s, 10000, 1000);
    expect(s.board.some(c => c.fuseHot)).toBe(true);
    const hot = findSet(s, set => set.some(c => c.fuseHot));
    if (hot) expect(lastLines(playSet(s, hot)).some(l => l.text === 'Short fuse' && (l.amount ?? 0) >= 6)).toBe(true);
    s = tick(s, 9000, 1000);
    expect(s.board.filter(c => c.fuseDud).length).toBeLessThanOrEqual(2);
    for (let i = 0; i < 20; i++) {
      expect(findSet(s)).toBeDefined();
      s = tick(playSet(s), 18000, 1000);
    }
  });
});

describe('Ice Block', () => {
  it('one card is frozen out of play, thaws after 4 Sets worth +25, then another freezes', () => {
    let s = tick(withTrick({ frozenDamage: 25 }), 1000);
    const ice = s.board.find(c => (c.frozen ?? 0) > 0)!;
    expect(ice).toMatchObject({ frozen: 4, locked: true });
    for (let i = 0; i < 4; i++) s = playSet(s, findSet(s, set => !set.some(c => c.id === ice.id)));
    const thawed = s.board.find(c => c.id === ice.id);
    expect(thawed).toBeDefined();
    if (!thawed) throw new Error('missing thawed card');
    expect(thawed).toMatchObject({ thawed: true });
    expect(thawed.locked).toBeFalsy();
    expect(thawed.bonusPoints).toBeGreaterThanOrEqual(25);
    expect(s.board.filter(c => (c.frozen ?? 0) > 0)).toHaveLength(0);
    const set = findSet(s, cards => cards.some(c => c.id === ice.id));
    expect(set).toBeDefined();
    if (!set) throw new Error('missing thawed Set');
    s = playSet(s, set);
    expect(s.board.filter(c => (c.frozen ?? 0) > 0)).toHaveLength(1);
  });
});

describe('Greedy Chest', () => {
  it('grows every Set you leave it, pays when matched, and a mistake drops it back to its floor', () => {
    let s = tick(withTrick({ chestStart: 10, chestGrowth: 2 }), 1000);
    const chest = s.board.find(c => c.chest !== undefined)!;
    expect(chest.chest).toBe(10);
    s = playSet(s, findSet(s, set => !set.some(c => c.id === chest.id)));
    expect(s.board.find(c => c.id === chest.id)?.chest).toBe(12);
    const open = findSet(s, set => set.some(c => c.id === chest.id));
    if (open) {
      const paid = playSet(s, open);
      expect(lastLines(paid)).toContainEqual({ type: 'rule', amount: 12, text: 'Greedy Chest!' });
      expect(paid.board.filter(c => c.chest !== undefined)).toHaveLength(1);
    }
    s = miss(s);
    expect(s.board.find(c => c.chest !== undefined)?.chest).toBe(10);
  });
});

describe('Tightrope', () => {
  it('pays Sets that touch the last Set and applies ×0.7 to off-rope Sets', () => {
    let s = withTrick({ tightropeDamage: 5 });
    const first = findSet(s)!;
    const slots = slotsOf(s, first);
    s = playSet(s, first);
    expect(lastLines(s)).toContainEqual({ type: 'rule', amount: 5, text: 'Tightrope' });
    const near = new Set(slots.flatMap(i => [i, i - 3, i + 3, ...(i % 3 > 0 ? [i - 1] : []), ...(i % 3 < 2 ? [i + 1] : [])]));
    const off = findSet(s, set => !slotsOf(s, set).some(i => near.has(i)));
    if (off) {
      const r = playSet(s, off);
      expect(lastLines(r)).toContainEqual({ type: 'rule', amount: TRICK_RULES.offRopeMultiplier, text: 'Off the rope' });
      expect(r.log[r.log.length - 1].set!.multiplier).toBeCloseTo(TRICK_RULES.offRopeMultiplier * 16, 2);
    }
    const onRope = findSet(s, set => slotsOf(s, set).some(i => near.has(i)));
    if (onRope) expect(lastLines(playSet(s, onRope))).toContainEqual({ type: 'rule', amount: 5, text: 'Tightrope' });
  });
});

describe('Hot Potato', () => {
  it('one hot card that jumps every 16s, pays when matched, and makes mistakes cost more', () => {
    let s = tick(withTrick({ potatoDamage: 8 }, startFight({ features: ['hearts', 'gear'] })), 1000);
    const hot = s.board.find(c => c.hot)!;
    expect(s.board.filter(c => c.hot)).toHaveLength(1);
    const moved = tick(s, 17000, 1000);
    expect(moved.board.filter(c => c.hot)).toHaveLength(1);
    expect(moved.board.find(c => c.hot)!.id).not.toBe(hot.id);
    const set = findSet(s, cards => cards.some(c => c.hot));
    if (set) expect(lastLines(playSet(s, set))).toContainEqual({ type: 'rule', amount: 8, text: 'Hot Potato!' });
    const plainStart = { ...startFight({ features: ['hearts', 'gear'] }), waveShields: 0, shields: 0 };
    const plain = miss(plainStart);
    const lostPlain = plain.maxHearts! - plain.hearts!;
    const unshielded = { ...s, waveShields: 0, shields: 0 };
    const burned = miss(unshielded);
    expect(unshielded.hearts! - burned.hearts!).toBe(lostPlain + 1);
  });
});

describe('trick & gamble engine bug fixes', () => {
  it('frozenMs pauses elapsedMs and tickGear (Glass Sword and Thorn Bush timers freeze cleanly)', () => {
    let s = withTrick(
      { glassDamage: 8, thornChance: 100, thornDamage: 6 },
      startFight({ features: ['hearts', 'gear'] })
    );
    s = playSet(s);
    const elapsedBefore = s.elapsedMs;
    const heartsBefore = s.hearts!;
    s = { ...s, frozenMs: 25000 };
    s = tick(s, 20000, 1000);
    expect(s.elapsedMs).toBe(elapsedBefore);
    expect(s.gear.glassBroken).toBe(false);
    expect(s.hearts).toBe(heartsBefore);
  });

  it('Bounty Poster never rolls shading during Shading Surge and rerolls stale shading once Surge ends', () => {
    let s = withTrick(
      { bountyDamage: 12 },
      startFight({ level: testLevel({ rules: { attributes: ['shape', 'color', 'number'], shadingSurge: true, timer: 300 } }), features: ['hearts', 'gear'] })
    );
    s = tick(s, SURGE_RULES.calmMs, 1000);
    expect(s.surge?.active).toBe(true);
    expect(s.attributes).toContain('shading');
    for (let i = 0; i < 6; i++) {
      s = { ...s, gear: { ...s.gear, bounty: { attribute: 'shading', value: 'striped', left: 1 } } };
      s = tick(s, 500);
      expect(s.gear.bounty?.attribute).not.toBe('shading');
    }
  });

  it('Fog Lantern friendly fogFlipAt cards are preserved untouched by cleanseBoard while enemy hazards are cleansed', () => {
    let s = withWeapons(
      startFight({ features: ['hearts', 'gear'] }),
      { ...relic([{ trigger: { on: 'mistake' }, effects: [{ do: 'cleanse' }] }]), modifiers: { fogChance: 100, fogBonus: 7 } } as AdventureWeapon
    );
    s = playSet(s);
    const fogged = s.board.find(c => c.isFaceDown && c.fogFlipAt !== undefined && (c.fogBonus ?? 0) > 0)!;
    expect(fogged).toBeDefined();
    // Place an enemy face-down card (no fogFlipAt) and an enemy dud on other slots
    const enemyFaceDown = s.board.find(c => c.id !== fogged.id && !c.isFaceDown)!;
    const enemyDud = s.board.find(c => c.id !== fogged.id && c.id !== enemyFaceDown.id && !c.isFaceDown)!;
    s = {
      ...s,
      board: s.board.map(c =>
        c.id === enemyFaceDown.id
          ? { ...c, isFaceDown: true }
          : c.id === enemyDud.id
            ? { ...c, isDud: true }
            : c
      ),
    };
    const wrong = s.board.filter(c => c.id !== fogged.id && c.id !== enemyFaceDown.id && c.id !== enemyDud.id).slice(0, 3);
    const afterInvalid = runReducer(s, { type: 'INVALID', cards: wrong });
    const after = runReducer(afterInvalid, { type: 'REPLACE', ids: wrong.map(c => c.id) });

    // D6: cleanseBoard executes a clean full Board Wipe replacing enemy hazards cleanly
    expect(after.fightMetrics.boardWipes).toBe(1);
    expect(after.board.some(c => c.id === enemyDud.id || c.id === enemyFaceDown.id)).toBe(false);
    expect(after.board.every(c => !c.isDud && (!c.isFaceDown || c.fogFlipAt !== undefined))).toBe(true);
  });

  it('Rust pays rustGold delta on already-gilded cards when rustGold increases later without double-counting', () => {
    let s = startFight({ features: ['hearts', 'gear'], level: testLevel({ foes: [{ name: 'Dummy', hp: 500 }] }) });
    const set = findSet(s)!;
    const gildedId = set[0].id;
    s = withWeapons(
      {
        ...s,
        gear: { ...s.gear, rustGoldStamped: { [gildedId]: 10 } },
        board: s.board.map(c => (c.id === gildedId ? { ...c, rusted: true, bonusPoints: 10 } : c)),
      },
      { ...relic([]), modifiers: { rustGold: 15 } } as AdventureWeapon
    );
    const after = playSet(s, set);
    expect(after.log[after.log.length - 1].set?.flatItems).toContainEqual(
      expect.objectContaining({ label: 'Golden Rust', amount: 5, sourceRef: 'weapon:rust' })
    );
  });

  it('Tar + Thorn refreshes thornAt when a card stays via stay:true so it does not bite immediately', () => {
    let s = withTrick({ tarDamage: 5, thornChance: 100, thornDamage: 4 }, startFight({ features: ['hearts', 'gear'] }));
    const set = findSet(s)!;
    const cardId = set[0].id;
    const slot = s.board.findIndex(c => c.id === cardId);
    s = {
      ...s,
      gear: { ...s.gear, tarRow: Math.floor(slot / 3) },
      board: s.board.map(c => (c.id === cardId ? { ...c, tar: 1, thornAt: s.elapsedMs + 100 } : c)),
    };
    const afterMatch = playSet(s, set);
    const stayed = afterMatch.board.find(c => c.id === cardId)!;
    expect(stayed.tar).toBe(2);
    expect(stayed.thornAt).toBeGreaterThanOrEqual(afterMatch.elapsedMs + TRICK_RULES.thornMs - 500);
    const heartsBefore = afterMatch.hearts!;
    const afterTick = tick(afterMatch, 1000, 500);
    expect(afterTick.hearts).toBe(heartsBefore);
  });

  it('Glass Sword scales its window by +1.5s per trait beyond 3 and reforges on a Rainbow Set or 3 clean Sets', () => {
    let four = withTrick(
      { glassDamage: 9, glassWindowMs: 5000 },
      startFight({ level: testLevel({ rules: { attributes: ['shape', 'color', 'number', 'shading'], boardSize: 12 } }), features: ['hearts', 'gear'] })
    );
    four = tick(four, 6000, 500);
    expect(four.gear.glassBroken).toBe(false);
    four = tick(four, 1000, 500);
    expect(four.gear.glassBroken).toBe(true);

    let s = {
      ...withTrick({ glassDamage: 9 }, startFight({ features: ['hearts', 'gear'], level: testLevel({ foes: [{ name: 'Dummy', hp: 500 }] }) })),
      waveShields: 0,
      shields: 0,
    };
    s = miss(s);
    expect(s.gear.glassBroken).toBe(true);
    for (let i = 0; i < 3 && s.gear.glassBroken; i++) s = playSet(s);
    expect(s.gear.glassBroken).toBe(false);
    expect(eventsOf(s, 'rule').some(e => e.text === 'Glass Sword reforged!')).toBe(true);
  });

  it('Collectors Album freezes pages at wave start, allows <=3 diff on 5-trait boards, and pays +6 mini-stamp per page', () => {
    expect(ALBUM_PAGE_BONUS).toBe(6);
    const c1: Card = { id: '1', shape: 'oval', color: 'red', number: 1, shading: 'solid', background: 'white', selected: false };
    const c2: Card = { id: '2', shape: 'diamond', color: 'green', number: 2, shading: 'solid', background: 'white', selected: false };
    const c3: Card = { id: '3', shape: 'squiggle', color: 'purple', number: 3, shading: 'solid', background: 'white', selected: false };
    expect(albumPageOf([c1, c2, c3], ['shape', 'color', 'number', 'shading', 'background'])).toBe('shape');

    let surgeFight = withTrick(
      { albumDamage: 24 },
      startFight({ level: testLevel({ rules: { attributes: ['shape', 'color', 'number'], shadingSurge: true, timer: 300 } }), features: ['hearts', 'gear'] })
    );
    expect(surgeFight.gear.albumPages).toEqual(['shape', 'color', 'number']);
    surgeFight = tick(surgeFight, SURGE_RULES.calmMs, 1000);
    expect(surgeFight.attributes).toContain('shading');
    expect(surgeFight.gear.albumPages).toEqual(['shape', 'color', 'number']);

    let s = withTrick({ albumDamage: 24 }, startFight({ features: ['hearts', 'gear'], level: testLevel({ foes: [{ name: 'Dummy', hp: 500 }] }) }));
    const oneDiff = findSet(s, cards => countDifferentAttributes(cards, s.attributes) === 1);
    if (oneDiff) {
      const after = playSet(s, oneDiff);
      expect(after.gear.album.length).toBe(1);
      expect(after.log[after.log.length - 1].set?.flatItems).toContainEqual(
        expect.objectContaining({ amount: ALBUM_PAGE_BONUS, sourceRef: 'weapon:collectors-album' })
      );
    }
  });
});

describe('every board gamble keeps the board playable', () => {
  it('bots finish fights holding them all, the log adds up, and a Set is always there', () => {
    const base = { ...createMaxedSave(), skillNodes: {}, upgrades: {} };
    const gambles = ['cursed-idol', 'chain-gang', 'thorn-bush', 'rust', 'tar-pit', 'decoy', 'long-fuse', 'ice-block', 'greedy-chest', 'tightrope', 'hot-potato'];
    for (const id of ['2-3', '3-5', '4-2', '5-3']) {
      for (let i = 0; i < gambles.length; i += 4) {
        const { state } = simulateRun(getLevel(id), { ...base, charms: ['blast-powder', ...gambles.slice(i, i + 4)] }, BOTS.average, 11 + i);
        expect(['won', 'lost']).toContain(state.status);
        expect(state.log.reduce((a, e) => a + e.damage, 0)).toBe(state.totalDamage);
        expect(state.log.every(e => e.setDamage >= 0)).toBe(true);
        expect(state.matches).toBeGreaterThan(3);
      }
    }
  });
});
