import type { Card, Color, Shape } from '@/types';
import { ALL_ARMORY_WEAPON_IDS, armoryBaseWeapon } from '@/adventure/data/armory';
import { WEAPON_EVOLUTIONS, evolutionsForWeapon, getWeaponEvolution } from '@/adventure/data/evolutions';
import { BASE_RULES } from '@/adventure/data/rules';
import { SYNERGY_ATTR_IDS, SYNERGY_ATTR_META, SYNERGY_FILTER_GROUPS, WEAPON_SYNERGY_PROFILES } from '@/adventure/data/synergy';
import { BASE_BUILD, buildWeapon, weaponStatDefs } from '@/adventure/data/weaponStats';
import { MIN_BOARD } from '@/adventure/engine/dealer';
import { baseCardReward, runReducer } from '@/adventure/engine/run';
import { hasAnySet } from '@/adventure/engine/sets';
import { EVOLUTION_CHASSIS } from '@/adventure/engine/sources';
import {
  filterAndSortArmory, filterAndSortArmoryDetailed, matchArmoryWeaponSynergies,
  selectSynergyGroupAll, toggleSynergyFilterGroup, toggleSynergySubAttr,
} from '@/adventure/loadout';
import { createMaxedSave } from '@/adventure/progress';
import { computePrimedEquation } from '@/adventure/fx/MultiplierIgnition';
import { resolveDamageSourceCopy } from '@/adventure/components/DamageSourceExplainer';
import type { FeatureFlag, FoeDef, LevelRules, RunState, SynergyAttrId } from '@/adventure/types';
import { eventsOf, plainRewards, playSet, relic, startFight, testLevel, tick, withWeapons } from './testUtils/adventureFight';

const mkCard = (id: string, shape: Shape, color: Color, number: 1 | 2 | 3, extra: Partial<Card> = {}): Card => ({
  id, shape, color, number, shading: 'solid', background: 'white', selected: false, ...extra,
});
const triple = (prefix: string, shape: Shape, color: Color, extra?: Partial<Card>): [Card, Card, Card] => [
  mkCard(`${prefix}1`, shape, color, 1, extra),
  mkCard(`${prefix}2`, shape, color, 2, extra),
  mkCard(`${prefix}3`, shape, color, 3, extra),
];

const placeAndMatchSet = (
  s: RunState, cards: [Card, Card, Card],
  opts?: { slots?: [number, number, number]; useBaseRewards?: boolean; resolveWeapons?: boolean },
): RunState => {
  const slots = opts?.slots ?? [0, 1, 2];
  const board = [...s.board];
  for (let i = 0; i < 3; i++) board[slots[i]] = cards[i];
  const rewards = opts?.useBaseRewards ? cards.map(baseCardReward) : plainRewards(cards);
  const next = runReducer({ ...s, board }, { type: 'MATCH', cards, rewards, resolveWeapons: opts?.resolveWeapons });
  return runReducer(next, { type: 'REPLACE', ids: cards.map(c => c.id) });
};

const startRedesignFight = (
  charms: string[], equippedEvolutions: Record<string, string> = {},
  opts?: { rules?: Partial<LevelRules>; foes?: FoeDef[]; features?: FeatureFlag[]; seed?: number },
): RunState =>
  startFight({
    seed: opts?.seed ?? 42,
    save: {
      selectedFighter: 'Axolotl', armory: charms, charms,
      stars: { '1-10': 3, '2-10': 3 },
      unlockedWeaponEvolutions: Object.values(equippedEvolutions), equippedEvolutions,
    },
    level: testLevel({
      foes: opts?.foes ?? [{ name: 'Redesign Dummy', hp: 500_000 }],
      rules: { attributes: ['shape', 'color', 'number'], timer: 300, boardSize: 12, hearts: 5, startingHints: 3, ...opts?.rules },
    }),
    features: opts?.features ?? ['hearts', 'gear', 'rainbow', 'purity', 'coins', 'hints', 'evolutions'],
  });

const trackerOf = (s: RunState, weaponId: string) => s.weaponEvolutions.find(t => t.weaponId === weaponId)!;
const triggerEvo = (s: RunState, weaponId: string) => runReducer(s, { type: 'DEV_TRIGGER_EVO', weaponId });

describe('1. Zero universal evolution stat-stick chassis', () => {
  it('omits universal flat, burst, and mult chassis fields on EVOLUTION_CHASSIS and omits +0 UI pills/copy', () => {
    for (const k of ['ignitionBurstDamage', 'setFlatDamage', 'setAdditiveMult', 'activeFlatDamage', 'activeMultBonus']) {
      expect(k in EVOLUTION_CHASSIS).toBe(false);
    }
    const evo = getWeaponEvolution('blast-powder:cluster-charge')!;
    let s: RunState = { ...startRedesignFight(['blast-powder'], { 'blast-powder': evo.id }), blankEvolutionRules: true };
    const hp0 = s.foeHp;
    s = triggerEvo(s, 'blast-powder');
    expect(trackerOf(s, 'blast-powder').phase).toBe('active');
    expect(hp0 - s.foeHp).toBe(0);

    const primed = computePrimedEquation(s);
    expect(primed.items.some(i => i.label === evo.name)).toBe(false);
    expect(primed.items.some(i => i.value === '+0')).toBe(false);

    const copy = resolveDamageSourceCopy({ sourceId: `evo:${evo.id}` });
    expect(copy.what).toContain(evo.tagline);
    expect(copy.what).not.toMatch(/\+0 opening burst|\+0 flat base|\+0% Set multiplier/);

    const hp1 = s.foeHp;
    s = playSet(s);
    expect(hp1 - s.foeHp).toBe(BASE_RULES.cardBasePoints * 3 * 16);
  });
});

describe('2. Permanent Board-Slot Power (slotBonus) vs. temporary Card Power (card.charge)', () => {
  it('persists slotBonus under newly dealt cards across refills while temporary card.charge clears on match', () => {
    let s = withWeapons(startRedesignFight([]), relic([{
      trigger: { on: 'firstSetOfWave' },
      effects: [{ do: 'empowerSlots', amount: 3, target: 'matched' }, { do: 'empowerBoard', amount: 4 }],
      callout: 'Forge!',
    }], undefined, 'slot-vs-card-test'));

    s = placeAndMatchSet(s, triple('sp1', 'oval', 'red'), { slots: [0, 1, 2] });
    expect([0, 1, 2].map(i => s.slotBonus?.[i])).toEqual([3, 3, 3]);
    expect(s.fightMetrics.slotPowerAdded).toBeGreaterThanOrEqual(9);
    expect(eventsOf(s, 'slot_empower').length).toBeGreaterThanOrEqual(1);
    expect(s.board[0].bonusPoints ?? 0).toBe(0);
    expect(s.board[3].bonusPoints ?? 0).toBe(4);

    const chargedSet = [3, 4, 5].map((idx, i) => ({
      ...s.board[idx], shape: 'diamond' as const, color: 'green' as const, number: (i + 1) as 1 | 2 | 3, shading: 'solid' as const,
    })) as [Card, Card, Card];
    s = placeAndMatchSet(s, chargedSet, { slots: [3, 4, 5], useBaseRewards: true });
    expect([3, 4, 5].map(i => s.board[i].bonusPoints ?? 0)).toEqual([0, 0, 0]);

    const hpBefore = s.foeHp;
    s = placeAndMatchSet(s, triple('sp2', 'squiggle', 'purple'), { slots: [0, 1, 2] });
    expect(s.log[s.log.length - 1].set?.slotBonus).toBe(9);
    expect(hpBefore - s.foeHp).toBe((BASE_RULES.cardBasePoints * 3 + 9) * 16);
    expect([0, 1, 2].map(i => s.slotBonus?.[i])).toEqual([3, 3, 3]);
  });
});

describe('3. Synchronous Board Wipe shatters Sticky cards & pays Piñata bounties while normal blasts only chip 1 HP', () => {
  it('normal explosions only chip 1 Sticky HP, whereas wipeBoard shatters Sticky cards synchronously & pays bounties', () => {
    let sBlast = withWeapons(startRedesignFight([]), relic([{ trigger: { on: 'set' }, effects: [{ do: 'explode', area: { shape: 'row' } }] }], undefined, 'normal-row-blast'));
    sBlast = placeAndMatchSet(
      { ...sBlast, board: sBlast.board.map((c, idx) => (idx >= 3 ? { ...c, health: 2, bounty: 20, marked: true } : c)) },
      triple('nb', 'oval', 'red'), { slots: [0, 1, 2] },
    );
    expect(sBlast.board.some(c => c.wasSticky === true && c.health === undefined && c.bounty === 20)).toBe(true);
    expect(sBlast.fightMetrics.stickyBroken).toBe(0);

    let sWipe = withWeapons(startRedesignFight([]), relic([{ trigger: { on: 'set' }, effects: [{ do: 'wipeBoard' }] }], undefined, 'test-wipe'));
    const hpBeforeWipe = sWipe.foeHp;
    sWipe = placeAndMatchSet(
      { ...sWipe, board: sWipe.board.map((c, idx) => (idx === 4 || idx === 7 ? { ...c, health: 2, bounty: 25, marked: true } : c)) },
      triple('bw', 'oval', 'red'), { slots: [0, 1, 2] },
    );
    expect(sWipe.fightMetrics.boardWipes).toBe(1);
    expect(sWipe.synergy.board_wipe).toBeGreaterThanOrEqual(1);
    expect(sWipe.fightMetrics.stickyBroken).toBeGreaterThanOrEqual(2);
    expect(eventsOf(sWipe, 'board_wipe').length).toBeGreaterThanOrEqual(1);
    expect(hpBeforeWipe - sWipe.foeHp).toBeGreaterThanOrEqual(56);
    expect(sWipe.board.every(c => (c.health ?? 1) === 1)).toBe(true);
    expect(hasAnySet(sWipe.board, sWipe.attributes)).toBe(true);
  });

  it('honors interceptBoardWipe (Wipe Catcher / Wild Anchor) by keeping board intact, firing onCancelEffects, and emitting wipe_cancelled', () => {
    const evo = getWeaponEvolution('wild-card:chaos-royal')!;
    let s = triggerEvo(startRedesignFight(['wild-card'], { 'wild-card': evo.id }), 'wild-card');
    s = withWeapons(s, relic([{ trigger: { on: 'set' }, effects: [{ do: 'wipeBoard' }] }], undefined, 'try-wipe'));
    const untouchedSlotId = s.board[11].id;
    s = placeAndMatchSet(s, triple('cw', 'oval', 'red'), { slots: [0, 1, 2] });
    expect(s.fightMetrics.wipesCancelled).toBe(1);
    expect(s.fightMetrics.boardWipes).toBe(0);
    expect(eventsOf(s, 'wipe_cancelled').length).toBeGreaterThanOrEqual(1);
    expect(s.board[11].id).toBe(untouchedSlotId);
    expect(s.board.filter(c => c.isWild).length).toBeGreaterThanOrEqual(1);
  });
});

describe('4. Field Shrink down to MIN_BOARD = 6 (2×3) with guaranteed valid Set & compact overflow', () => {
  it('shrinks to MIN_BOARD = 6 with valid Set guarantee, then overflows into compact burst without ever dropping below 6', () => {
    expect(MIN_BOARD).toBe(6);
    let s = withWeapons(startRedesignFight([]), relic([{ trigger: { on: 'set' }, effects: [{ do: 'shrinkBoard', count: 6, damagePerPruned: 10 }], callout: 'Prune!' }], undefined, 'shrink-test'));
    expect(s.board).toHaveLength(12);

    const hp0 = s.foeHp;
    s = playSet(s);
    expect(s.board).toHaveLength(MIN_BOARD);
    expect(hasAnySet(s.board, s.attributes)).toBe(true);
    expect(s.fightMetrics.minBoardSize).toBe(MIN_BOARD);
    expect(hp0 - s.foeHp).toBeGreaterThanOrEqual((6 + 6 * 10) * 16);
    expect(eventsOf(s, 'shrink').length >= 1).toBe(true);

    const hp1 = s.foeHp;
    s = playSet(s);
    expect(s.board).toHaveLength(MIN_BOARD);
    expect(hasAnySet(s.board, s.attributes)).toBe(true);
    expect(hp1 - s.foeHp).toBeGreaterThanOrEqual((6 + 60) * 16);
    expect(eventsOf(s, 'shrink').some(e => e.text === 'Compact!')).toBe(true);
  });
});

describe('5. Self-triggered Shading (triggerShading) and quenchShading on 3-trait boards', () => {
  it('turns Shading ON during a 3-trait fight with guaranteed 4-trait Set, then quenches back to Solid via Flat World', () => {
    const prismEvo = getWeaponEvolution('rainbow-charm:spectrum-flare')!;
    const flatEvo = getWeaponEvolution('odd-one-out:spot-the-difference')!;
    let s = startRedesignFight(
      ['rainbow-charm', 'odd-one-out'],
      { 'rainbow-charm': prismEvo.id, 'odd-one-out': flatEvo.id },
      { rules: { attributes: ['shape', 'color', 'number'], shadingSurge: false, startingHints: 1 } },
    );
    expect(s.attributes).not.toContain('shading');

    s = triggerEvo(s, 'rainbow-charm');
    expect(s.attributes).toContain('shading');
    expect((s.shadingOverrideUntilMs ?? 0) > s.elapsedMs).toBe(true);
    expect(s.fightMetrics.shadingTriggered).toBeGreaterThanOrEqual(1);
    expect(eventsOf(s, 'shading_on').length).toBeGreaterThanOrEqual(1);
    expect(hasAnySet(s.board, s.attributes)).toBe(true);

    const quenchEff = flatEvo.source.rules?.[0]?.effects.find(e => e.do === 'quenchShading');
    const quenchDmgEff = quenchEff && quenchEff.do === 'quenchShading' ? quenchEff.thenEffects?.find(e => e.do === 'damage') : undefined;
    const expectedQuenchBonus = quenchDmgEff && quenchDmgEff.do === 'damage' ? quenchDmgEff.amount : 0;
    s = triggerEvo(s, 'odd-one-out');
    const hpBefore = s.foeHp;
    const hintsBefore = s.stats.hints;
    s = placeAndMatchSet(s, triple('q', 'oval', 'red', { shading: 'solid' }), { slots: [0, 1, 2] });
    expect(s.attributes).not.toContain('shading');
    expect(s.board.every(c => c.shading === 'solid')).toBe(true);
    expect(s.fightMetrics.shadingQuenched).toBeGreaterThanOrEqual(1);
    expect(eventsOf(s, 'shading_quenched').length).toBeGreaterThanOrEqual(1);
    expect(hpBefore - s.foeHp).toBeGreaterThanOrEqual(expectedQuenchBonus);
    expect(s.stats.hints).toBeGreaterThanOrEqual(hintsBefore);
  });
});

describe('6. Echo full on-match trigger parity + smart targeting (hazards_marks_holo, evo_charge, same_number)', () => {
  it('fires on-match rules (set, echoSet, trick payouts, evo charging) identically on Echo Sets', () => {
    const bpEvo = getWeaponEvolution('blast-powder:napalm-payload')!;
    let s = withWeapons(startRedesignFight(['blast-powder', 'odd-one-out'], { 'blast-powder': bpEvo.id }), relic([
      { trigger: { on: 'firstSetOfWave' }, effects: [{ do: 'autoSet' }] },
      { trigger: { on: 'echoSet' }, effects: [{ do: 'coins', amount: 9 }], callout: 'Echo Parity!' },
    ], undefined, 'echo-parity-test'));
    const fixedBoard = [...triple('epg', 'oval', 'green'), ...triple('epr', 'diamond', 'red')];
    const coins0 = s.coins;
    s = placeAndMatchSet({ ...s, board: fixedBoard }, [fixedBoard[0], fixedBoard[1], fixedBoard[2]], { slots: [0, 1, 2] });
    expect(s.coins).toBeGreaterThanOrEqual(coins0 + 9);
    expect(trackerOf(s, 'blast-powder').progress).toBeGreaterThanOrEqual(1);
    expect(s.log.some(e => e.lines.some(l => l.text === 'Odd one out!'))).toBe(true);
  });

  it('smart Echo targeting prioritizes hazards_marks_holo, same_number, and evo_charge cleanly', () => {
    const buildTwoSetBoard = (tagOnSecond: Partial<Card>): Card[] => [
      ...triple('sm', 'oval', 'purple'),
      ...triple('smA', 'diamond', 'green'),
      mkCard('smB1', 'oval', 'red', 2, tagOnSecond), mkCard('smB2', 'diamond', 'red', 2), mkCard('smB3', 'squiggle', 'red', 2),
      mkCard('sm9', 'oval', 'purple', 1), mkCard('sm10', 'oval', 'purple', 1), mkCard('sm11', 'squiggle', 'green', 1),
    ];

    let sHmh = withWeapons(triggerEvo(startRedesignFight(['echo-stone'], { 'echo-stone': 'echo-stone:resonance-wave' }), 'echo-stone'),
      relic([{ trigger: { on: 'firstSetOfWave' }, effects: [{ do: 'autoSet' }] }]));
    const bHmh = buildTwoSetBoard({ holo: true, marked: true });
    sHmh = placeAndMatchSet({ ...sHmh, board: bHmh }, [bHmh[0], bHmh[1], bHmh[2]], { slots: [0, 1, 2] });
    expect(sHmh.fightMetrics.holoCards).toBeGreaterThanOrEqual(1);
    expect(sHmh.board.some(c => c.id === 'smB1')).toBe(false);

    let sSame = withWeapons(startRedesignFight([]), relic([{ trigger: { on: 'firstSetOfWave' }, effects: [{ do: 'autoSet', priority: 'same_number' }] }]));
    const bSame = buildTwoSetBoard({});
    sSame = placeAndMatchSet({ ...sSame, board: bSame }, [bSame[0], bSame[1], bSame[2]], { slots: [0, 1, 2] });
    expect(sSame.board.some(c => c.id === 'smB1')).toBe(false);
    expect(sSame.board.some(c => c.id === 'smA1')).toBe(true);

    let sEvo = withWeapons(
      triggerEvo(startRedesignFight(['echo-stone', 'blast-powder'], { 'echo-stone': 'echo-stone:lullaby-chime', 'blast-powder': 'blast-powder:napalm-payload' }), 'echo-stone'),
      relic([{ trigger: { on: 'firstSetOfWave' }, effects: [{ do: 'autoSet' }] }]),
    );
    const bEvo = buildTwoSetBoard({});
    sEvo = placeAndMatchSet({ ...sEvo, board: bEvo }, [bEvo[0], bEvo[1], bEvo[2]], { slots: [0, 1, 2] });
    expect(trackerOf(sEvo, 'blast-powder').progress).toBeGreaterThanOrEqual(1);
    expect(sEvo.board.some(c => c.id === 'smB1')).toBe(false);
  });
});

describe('7 & 9. 1-shot early-ending evolutions (Harmonic Overload, Counter Fanfare) & Rally Horn permanent scaling', () => {
  it('Harmonic Overload (1-shot) applies 3× multiplier, ends early into cooldown, and records evo_ended_early', () => {
    const evo = getWeaponEvolution('amplifier-coil:harmonic-overload')!;
    expect(evo.oneShot).toBe(true);
    let s = triggerEvo(startRedesignFight(['amplifier-coil'], { 'amplifier-coil': evo.id }), 'amplifier-coil');
    expect(trackerOf(s, 'amplifier-coil').phase).toBe('active');
    expect(s.nextSetMultiplier).toBeGreaterThanOrEqual(3);

    const hpBefore = s.foeHp;
    s = playSet(s);
    expect(hpBefore - s.foeHp).toBeGreaterThanOrEqual(Math.round(BASE_RULES.cardBasePoints * 3 * 3));
    expect(trackerOf(s, 'amplifier-coil').phase).toBe('cooldown');
    expect(s.fightMetrics.evosEndedEarly).toBeGreaterThanOrEqual(1);
    expect(eventsOf(s, 'evo_ended_early').length).toBeGreaterThanOrEqual(1);
  });

  it('Rally Horn permanently gains +8 on all-Bolt Rally Sets and Counter Fanfare doubles Rally base & ends early on Perfect Parry', () => {
    const rallyBase = weaponStatDefs(armoryBaseWeapon('rally-horn')!).damage.base;
    const fanfare = getWeaponEvolution('rally-horn:counter-fanfare')!;
    expect(fanfare.oneShot).toBe(true);

    let s = startRedesignFight(['rally-horn'], { 'rally-horn': fanfare.id }, {
      foes: [{ name: 'Fanfare Dummy', hp: 500_000, parry: { attackName: 'Strike', icon: 'lorc/sword-clash', counter: { kind: 'any' }, cooldownMs: 1000, windupMs: 5000, perfectWindowMs: 3000, penalty: 'heart' } }],
    });
    const hp0 = s.foeHp;
    s = placeAndMatchSet(s, [mkCard('rh1a', 'squiggle', 'red', 1), mkCard('rh1b', 'squiggle', 'green', 2), mkCard('rh1c', 'squiggle', 'purple', 3)], { slots: [0, 1, 2] });
    expect(hp0 - s.foeHp).toBe((BASE_RULES.cardBasePoints * 3 + rallyBase) * 16);
    expect(s.fightScaling?.rallyDamageBonus).toBe(10);

    s = playSet(playSet(s));
    s = triggerEvo(s, 'rally-horn');
    expect(trackerOf(s, 'rally-horn').phase).toBe('active');
    let fanfareGuard = 0;
    while (s.status === 'playing' && s.parry && s.parry.phase !== 'windup' && fanfareGuard++ < 60) s = tick(s, 500, 500);
    if (s.parry && s.parry.msLeft > s.parry.spec.perfectWindowMs) s = tick(s, s.parry.msLeft - s.parry.spec.perfectWindowMs + 250, 250);
    s = placeAndMatchSet(s, triple('rh4', 'oval', 'red'), { slots: [0, 1, 2] });
    expect(s.fightScaling?.rallyDamageMult).toBe(2);
    expect(trackerOf(s, 'rally-horn').phase).toBe('cooldown');
    expect(eventsOf(s, 'evo_ended_early').length).toBeGreaterThanOrEqual(1);

    s = tick(s, 15000, 1000);
    while (s.parry?.phase === 'windup') s = tick(s, 1000, 1000);
    s = playSet(playSet(playSet(s)));
    if (s.parry?.phase === 'windup' || s.parry?.phase === 'staggered') s = { ...s, parry: { ...s.parry, phase: 'calm', msLeft: 99999 } };
    const hpBeforeDoubled = s.foeHp;
    s = placeAndMatchSet(s, triple('rh7', 'oval', 'green'), { slots: [0, 1, 2] });
    expect(hpBeforeDoubled - s.foeHp).toBe(Math.round((BASE_RULES.cardBasePoints * 3 + (rallyBase + 10) * 2) * 1.25 * 1.75 * 16));
  });
});

describe('8. Trait sculpting & banishment (Overvolt Arc, Red Rum, Banish Orange) with guaranteed valid Set', () => {
  it('Overvolt Arc refills cleared slots as all-Bolts when Amplifier Coil fires and preserves valid Sets', () => {
    const evo = getWeaponEvolution('amplifier-coil:overvolt-arc')!;
    let s = triggerEvo(startRedesignFight(['amplifier-coil'], { 'amplifier-coil': evo.id }), 'amplifier-coil');
    let sawOvervolt = false;
    for (let i = 0; i < 15 && !sawOvervolt; i++) {
      s = playSet(s);
      if (s.log[s.log.length - 1]?.lines.some(l => l.text === 'Overvolt!')) sawOvervolt = true;
    }
    expect(sawOvervolt).toBe(true);
    expect(s.board.filter(c => c.shape === 'squiggle').length).toBeGreaterThanOrEqual(3);
    expect(hasAnySet(s.board, s.attributes)).toBe(true);
  });

  it('Red Rum refills Echo-cleared cards as Orange (red) and preserves valid Sets', () => {
    const evo = getWeaponEvolution('echo-stone:echo-bomb-chorus')!;
    let s = withWeapons(triggerEvo(startRedesignFight(['echo-stone'], { 'echo-stone': evo.id }), 'echo-stone'),
      relic([{ trigger: { on: 'firstSetOfWave' }, effects: [{ do: 'autoSet' }] }]));
    const noOrangeBoard: Card[] = [
      ...triple('rr0', 'oval', 'green'), ...triple('rr3', 'diamond', 'purple'),
      mkCard('rr6', 'squiggle', 'green', 1), mkCard('rr7', 'squiggle', 'green', 2), mkCard('rr8', 'squiggle', 'purple', 3),
      mkCard('rr9', 'oval', 'purple', 1), mkCard('rr10', 'diamond', 'green', 2), mkCard('rr11', 'squiggle', 'purple', 1),
    ];
    s = placeAndMatchSet({ ...s, board: noOrangeBoard }, [noOrangeBoard[0], noOrangeBoard[1], noOrangeBoard[2]], { slots: [0, 1, 2] });
    expect(s.board.filter(c => c.color === 'red').length).toBeGreaterThanOrEqual(3);
    expect(hasAnySet(s.board, s.attributes)).toBe(true);
  });

  it('Banish Orange (odd-one-out:outlier-surge) deals zero Orange refills and keeps a valid Set on the board', () => {
    const evo = getWeaponEvolution('odd-one-out:outlier-surge')!;
    let s = triggerEvo(startRedesignFight(['odd-one-out'], { 'odd-one-out': evo.id }), 'odd-one-out');
    for (let k = 0; k < 3; k++) {
      const beforeIds = new Set(s.board.map(c => c.id));
      s = playSet(s);
      const newlyDealt = s.board.filter(c => !beforeIds.has(c.id));
      expect(newlyDealt.length).toBeGreaterThanOrEqual(3);
      expect(newlyDealt.every(c => c.color !== 'red')).toBe(true);
      expect(hasAnySet(s.board, s.attributes)).toBe(true);
    }
  });
});

describe('10. Multi-select Armory Synergy Filter (base + 3 evos, all vs any, Color/Shape/Number sub-chips)', () => {
  const maxedSave = createMaxedSave();
  const baseOpts = { query: '', quick: 'all' as const, sort: 'az' as const };

  it('matches both base weapons and evolution-only bridges, returning matchingEvoIds for UI highlighting', () => {
    const detailed = filterAndSortArmoryDetailed(maxedSave, { ...baseOpts, synergyFilters: ['board_wipe'], synergyMatchMode: 'all' });
    expect(detailed.length).toBeGreaterThanOrEqual(6);
    const evoOnlyBridges = detailed.filter(m => !m.baseMatches && m.matchingEvoIds.length > 0);
    expect(evoOnlyBridges.length).toBeGreaterThanOrEqual(1);
    for (const m of evoOnlyBridges) {
      const validIds = new Set(evolutionsForWeapon(m.weapon.id).map(e => e.id));
      for (const eid of m.matchingEvoIds) expect(validIds.has(eid)).toBe(true);
    }
  });

  it('supports multi-select `all` (AND bridge) vs `any` (OR union) modes', () => {
    const andList = filterAndSortArmory(maxedSave, { ...baseOpts, synergyFilters: ['destruction', 'burn'], synergyMatchMode: 'all' });
    const orList = filterAndSortArmory(maxedSave, { ...baseOpts, synergyFilters: ['destruction', 'burn'], synergyMatchMode: 'any' });
    expect(andList.length).toBeGreaterThan(0);
    expect(orList.length).toBeGreaterThan(andList.length);
    const orIds = new Set(orList.map(w => w.id));
    for (const w of andList) expect(orIds.has(w.id)).toBe(true);
    expect(andList.some(w => w.id === 'blast-powder')).toBe(true);
    const bpMatch = matchArmoryWeaponSynergies('blast-powder', ['destruction', 'burn'], 'all');
    expect(bpMatch.matches).toBe(true);
    expect(bpMatch.matchingEvoIds).toContain('blast-powder:napalm-payload');
  });

  it('expands Color / Shape / Number filter groups and narrows cleanly via sub-chips', () => {
    let sel = toggleSynergyFilterGroup([], 'color');
    expect(sel).toEqual(['color']);
    const allColor = filterAndSortArmory(maxedSave, { ...baseOpts, synergyFilters: sel });

    sel = toggleSynergySubAttr(sel, 'color_orange');
    expect(sel).toEqual(['color_orange']);
    const onlyOrange = filterAndSortArmory(maxedSave, { ...baseOpts, synergyFilters: sel });
    expect(onlyOrange.length).toBeGreaterThanOrEqual(6);
    expect(onlyOrange.length).toBeLessThanOrEqual(allColor.length);
    expect(allColor.length).toBeGreaterThan(onlyOrange.length);

    sel = selectSynergyGroupAll(sel, 'color');
    expect(sel).toEqual(['color']);

    const boltWeapons = filterAndSortArmory(maxedSave, { ...baseOpts, synergyFilters: ['shape_bolt'] });
    expect(boltWeapons.some(w => w.id === 'rally-horn')).toBe(true);
    expect(boltWeapons.some(w => w.id === 'amplifier-coil')).toBe(true);

    const allNumber = filterAndSortArmory(maxedSave, { ...baseOpts, synergyFilters: ['number'] });
    const sameNum = filterAndSortArmory(maxedSave, { ...baseOpts, synergyFilters: ['number_same'] });
    const diffNum = filterAndSortArmory(maxedSave, { ...baseOpts, synergyFilters: ['number_diff'] });
    expect(sameNum.length).toBeGreaterThanOrEqual(6);
    expect(diffNum.length).toBeGreaterThanOrEqual(6);
    expect(allNumber.length).toBeGreaterThanOrEqual(Math.max(sameNum.length, diffNum.length));
  });

  it('restricts Armory Synergy & text filtering strictly to UNLOCKED evolutions (locked evos never match or highlight)', () => {
    const lockedSave = { ...maxedSave, unlockedWeaponEvolutions: [] };
    const clusterEvo = evolutionsForWeapon('blast-powder').find(e => e.id === 'blast-powder:cluster-charge')!;
    const napalmEvo = evolutionsForWeapon('blast-powder').find(e => e.id === 'blast-powder:napalm-payload')!;
    expect(clusterEvo).toBeDefined();
    expect(napalmEvo).toBeDefined();

    const lockedMarks = filterAndSortArmoryDetailed(lockedSave, { ...baseOpts, synergyFilters: ['marks'], synergyMatchMode: 'all' });
    expect(lockedMarks.some(m => m.weapon.id === 'blast-powder')).toBe(false);
    expect(lockedMarks.every(m => m.matchingEvoIds.length === 0)).toBe(true);

    const unlockedClusterSave = { ...lockedSave, unlockedWeaponEvolutions: [clusterEvo.id] };
    const bpMarks = filterAndSortArmoryDetailed(unlockedClusterSave, { ...baseOpts, synergyFilters: ['marks'], synergyMatchMode: 'all' }).find(m => m.weapon.id === 'blast-powder');
    expect(bpMarks).toBeDefined();
    expect(bpMarks!.baseMatches).toBe(false);
    expect(bpMarks!.matchingEvoIds).toEqual([clusterEvo.id]);

    expect(filterAndSortArmory(lockedSave, { ...baseOpts, synergyFilters: ['destruction', 'burn'], synergyMatchMode: 'all' }).some(w => w.id === 'blast-powder')).toBe(false);
    const bpBridge = filterAndSortArmoryDetailed({ ...lockedSave, unlockedWeaponEvolutions: [napalmEvo.id] }, { ...baseOpts, synergyFilters: ['destruction', 'burn'], synergyMatchMode: 'all' }).find(m => m.weapon.id === 'blast-powder');
    expect(bpBridge).toBeDefined();
    expect(bpBridge!.matchingEvoIds).toEqual([napalmEvo.id]);

    expect(matchArmoryWeaponSynergies('blast-powder', ['marks'], 'all', new Set())).toEqual({ matches: false, baseMatches: false, matchingEvoIds: [] });
    expect(matchArmoryWeaponSynergies('blast-powder', ['marks'], 'all', [clusterEvo.id])).toEqual({ matches: true, baseMatches: false, matchingEvoIds: [clusterEvo.id] });

    expect(filterAndSortArmory(lockedSave, { ...baseOpts, query: clusterEvo.name }).some(w => w.id === 'blast-powder')).toBe(false);
    expect(filterAndSortArmory(unlockedClusterSave, { ...baseOpts, query: clusterEvo.name }).some(w => w.id === 'blast-powder')).toBe(true);
  });
});

describe('11. 28-Node Synergy Graph & Evolution Craft Invariants', () => {
  const isMultipleOf5 = (n: number): boolean => {
    const rem = Math.abs(n % 5);
    return rem < 1e-6 || Math.abs(rem - 5) < 1e-6;
  };
  const isMultiSentence = (text: string): boolean => /[.!?]\s+\S/.test(text.trim().replace(/\d+\.\d+/g, '0').replace(/[.!?]+$/, ''));

  it('enforces all 5 density invariants on EVERY ONE of the 30 Synergy nodes (>=8 bridges, >=6 weapons, >=4 enablers, >=4 payoffs, >=2 anti)', () => {
    expect(SYNERGY_ATTR_IDS).toHaveLength(30);
    expect(Object.keys(SYNERGY_ATTR_META)).toHaveLength(30);
    expect(SYNERGY_FILTER_GROUPS).toHaveLength(24);
    expect(ALL_ARMORY_WEAPON_IDS).toHaveLength(56);
    expect(WEAPON_EVOLUTIONS).toHaveLength(168);

    const scores = new Map<SynergyAttrId, { bridges: number; weapons: Set<string>; enablers: number; payoffs: number; anti: number }>(
      SYNERGY_ATTR_IDS.map(id => [id, { bridges: 0, weapons: new Set(), enablers: 0, payoffs: 0, anti: 0 }]),
    );
    const recordItem = (weaponId: string, enables: readonly SynergyAttrId[], payoffs: readonly SynergyAttrId[], anti: readonly SynergyAttrId[]) => {
      const enSet = new Set(enables), paSet = new Set(payoffs), anSet = new Set(anti);
      const all = new Set<SynergyAttrId>([...enSet, ...paSet, ...anSet]);
      for (const a of enSet) scores.get(a)!.enablers += 1;
      for (const a of paSet) scores.get(a)!.payoffs += 1;
      for (const a of anSet) scores.get(a)!.anti += 1;
      if (all.size >= 2) for (const a of all) { scores.get(a)!.bridges += 1; scores.get(a)!.weapons.add(weaponId); }
    };

    for (const wId of ALL_ARMORY_WEAPON_IDS) {
      const p = WEAPON_SYNERGY_PROFILES[wId];
      expect(p).toBeDefined();
      recordItem(wId, p.enables, p.payoffs, p.anti);
    }
    for (const evo of WEAPON_EVOLUTIONS) recordItem(evo.weaponId, evo.enables ?? [], evo.payoffs ?? [], evo.anti ?? []);

    for (const id of SYNERGY_ATTR_IDS) {
      const sc = scores.get(id)!;
      expect({ id, bridges: sc.bridges }).toEqual({ id, bridges: expect.any(Number) });
      expect(sc.bridges).toBeGreaterThanOrEqual(8);
      expect(sc.weapons.size).toBeGreaterThanOrEqual(6);
      expect(sc.enablers).toBeGreaterThanOrEqual(4);
      expect(sc.payoffs).toBeGreaterThanOrEqual(4);
      expect(sc.anti).toBeGreaterThanOrEqual(2);
    }
  });

  it('enforces <=10 workhorse evolutions, 1-sentence <=155 char taglines, and 100% clean 5% intervals across weapons & evolutions', () => {
    expect(WEAPON_EVOLUTIONS.filter(e => e.isWorkhorse).length).toBeLessThanOrEqual(10);

    for (const evo of WEAPON_EVOLUTIONS) {
      const tag = evo.tagline.trim();
      expect(tag.length).toBeLessThanOrEqual(155);
      expect(isMultiSentence(tag)).toBe(false);
      for (const m of tag.matchAll(/(\d+(?:\.\d+)?)%/g)) expect(isMultipleOf5(Number(m[1]))).toBe(true);
      for (const r of evo.source.rules ?? []) {
        for (const c of r.when ?? []) {
          if (c.kind === 'chance') {
            expect(isMultipleOf5(c.pct)).toBe(true);
            if (c.bonusPerStack) expect(isMultipleOf5(c.bonusPerStack.pctPerStack)).toBe(true);
          }
        }
      }
    }

    for (const wId of ALL_ARMORY_WEAPON_IDS) {
      const base = armoryBaseWeapon(wId)!;
      for (const def of Object.values(weaponStatDefs(base))) {
        if (def.unit !== '%') continue;
        if (def.byLevel) for (const v of def.byLevel) expect(isMultipleOf5(v)).toBe(true);
        else { expect(isMultipleOf5(def.base)).toBe(true); expect(isMultipleOf5(def.perLevel)).toBe(true); }
      }
      for (const m of buildWeapon(base, BASE_BUILD).description.matchAll(/(\d+(?:\.\d+)?)%/g)) expect(isMultipleOf5(Number(m[1]))).toBe(true);
    }
  });
});
