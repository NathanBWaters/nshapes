/**
 * End-to-end behavioral & invariant test suite for NShapes'
 * 28-Node Synergy Graph & 192-Evolution Redesign:
 *  1. Zero universal evolution stat-stick chassis (`EVOLUTION_CHASSIS` = 0 flat/burst/mult)
 *  2. Permanent Board-Slot Power (`slotBonus`) persisting across refills vs. temporary Card Power (`card.charge`)
 *  3. Synchronous `Board Wipe` shattering Sticky cards (`health > 1`) & paying Piñata bounties vs. normal blasts, plus `cancelNextWipe`
 *  4. `Field Shrink` down to `MIN_BOARD = 6` (2×3) with guaranteed valid Set & compact overflow
 *  5. Self-triggered `Shading` (`triggerShading`) and `quenchShading` on 3-trait boards
 *  6. Echo full on-match trigger parity + smart targeting (`hazards_marks_holo`, `evo_charge`, `same_number`)
 *  7. 1-shot early-ending evolutions (`endEvolution`) emitting `evolutionEndedEarly` (`Counter Fanfare`, `Harmonic Overload`)
 *  8. Trait sculpting & banishment (`Overvolt Arc` all-Bolts, `Red Rum` all-Orange, `Banish Orange`) with guaranteed valid Set
 *  9. Rally Horn permanent `+8` all-Bolt scaling + `Counter Fanfare` doubling Rally base
 * 10. Multi-select Armory Synergy Filter (`filterAndSortArmory` matching base + 3 evos, `all` vs `any`, `Color`/`Shape`/`Number` sub-chips)
 * 11. 28-Node Synergy Graph & Evolution Craft invariant suite (`>=8` bridges, `>=6` weapons, `>=4` enablers, `>=4` payoffs, `>=2` anti, `<=10` workhorses, `<=155` chars, clean 5% intervals)
 */
import type { Card, Color, Shape } from '@/types';
import { ALL_ARMORY_WEAPON_IDS, armoryBaseWeapon } from '@/adventure/data/armory';
import { WEAPON_EVOLUTIONS, evolutionsForWeapon, getWeaponEvolution } from '@/adventure/data/evolutions';
import { BASE_RULES } from '@/adventure/data/rules';
import {
  SYNERGY_ATTR_IDS,
  SYNERGY_ATTR_META,
  SYNERGY_FILTER_GROUPS,
  WEAPON_SYNERGY_PROFILES,
} from '@/adventure/data/synergy';
import { BASE_BUILD, buildWeapon, weaponStatDefs } from '@/adventure/data/weaponStats';
import { MIN_BOARD } from '@/adventure/engine/dealer';
import { baseCardReward, runReducer } from '@/adventure/engine/run';
import { hasAnySet } from '@/adventure/engine/sets';
import { EVOLUTION_CHASSIS } from '@/adventure/engine/sources';
import {
  filterAndSortArmory,
  filterAndSortArmoryDetailed,
  matchArmoryWeaponSynergies,
  selectSynergyGroupAll,
  toggleSynergyFilterGroup,
  toggleSynergySubAttr,
} from '@/adventure/loadout';
import { createMaxedSave } from '@/adventure/progress';
import { computePrimedEquation } from '@/adventure/fx/MultiplierIgnition';
import { resolveDamageSourceCopy } from '@/adventure/components/DamageSourceExplainer';
import type { FeatureFlag, FoeDef, LevelRules, RunState, SynergyAttrId } from '@/adventure/types';
import { eventsOf, plainRewards, playSet, relic, startFight, testLevel, tick, withWeapons } from './testUtils/adventureFight';

const mkCard = (
  id: string,
  shape: Shape,
  color: Color,
  number: 1 | 2 | 3,
  extra: Partial<Card> = {}
): Card => ({
  id,
  shape,
  color,
  number,
  shading: 'solid',
  background: 'white',
  selected: false,
  ...extra,
});

const placeAndMatchSet = (
  s: RunState,
  cards: [Card, Card, Card],
  opts?: { slots?: [number, number, number]; useBaseRewards?: boolean; resolveWeapons?: boolean }
): RunState => {
  const slots = opts?.slots ?? [0, 1, 2];
  const board = [...s.board];
  for (let i = 0; i < 3; i++) board[slots[i]] = cards[i];
  const rewards = opts?.useBaseRewards ? cards.map(baseCardReward) : plainRewards(cards);
  let next = runReducer(
    { ...s, board },
    { type: 'MATCH', cards, rewards, resolveWeapons: opts?.resolveWeapons }
  );
  next = runReducer(next, { type: 'REPLACE', ids: cards.map(c => c.id) });
  return next;
};

const startRedesignFight = (
  charms: string[],
  equippedEvolutions: Record<string, string> = {},
  opts?: {
    rules?: Partial<LevelRules>;
    foes?: FoeDef[];
    features?: FeatureFlag[];
    seed?: number;
  }
): RunState =>
  startFight({
    seed: opts?.seed ?? 42,
    save: {
      selectedFighter: 'Axolotl',
      armory: charms,
      charms,
      stars: { '1-10': 3, '2-10': 3 },
      unlockedWeaponEvolutions: Object.values(equippedEvolutions),
      equippedEvolutions,
    },
    level: testLevel({
      foes: opts?.foes ?? [{ name: 'Redesign Dummy', hp: 5000 }],
      rules: {
        attributes: ['shape', 'color', 'number'],
        timer: 300,
        boardSize: 12,
        hearts: 5,
        startingHints: 3,
        startingGraces: 2,
        ...opts?.rules,
      },
    }),
    features: opts?.features ?? ['hearts', 'gear', 'rainbow', 'purity', 'coins', 'hints', 'graces', 'xp', 'evolutions'],
  });

const trackerOf = (s: RunState, weaponId: string) =>
  s.weaponEvolutions.find(t => t.weaponId === weaponId)!;

// ─── 1. Zero Universal Evolution Stat Chassis ────────────────────────────────

describe('1. Zero universal evolution stat-stick chassis', () => {
  it('sets EVOLUTION_CHASSIS flat, burst, and mult bonuses strictly to 0 and omits +0 UI pills/copy', () => {
    expect(EVOLUTION_CHASSIS.ignitionBurstDamage).toBe(0);
    expect(EVOLUTION_CHASSIS.setFlatDamage).toBe(0);
    expect(EVOLUTION_CHASSIS.setAdditiveMult).toBe(0);
    expect(EVOLUTION_CHASSIS.activeFlatDamage).toBe(0);
    expect(EVOLUTION_CHASSIS.activeMultBonus).toBe(0);

    const evo = getWeaponEvolution('blast-powder:cluster-charge')!;
    let s = startRedesignFight(['blast-powder'], { 'blast-powder': evo.id });
    s = { ...s, blankEvolutionRules: true };

    const hp0 = s.foeHp;
    s = runReducer(s, { type: 'DEV_TRIGGER_EVO', weaponId: 'blast-powder' });
    expect(trackerOf(s, 'blast-powder').phase).toBe('active');
    expect(hp0 - s.foeHp).toBe(0);

    // Primed UI equation must NOT emit a +0 base or +0× mult pill for active evolutions
    const primed = computePrimedEquation(s);
    expect(primed.items.some(i => i.label === evo.name)).toBe(false);
    expect(primed.items.some(i => i.value === '+0')).toBe(false);

    // DamageSourceExplainer must NOT leak "+0 opening burst / +0 flat / +0% Set multiplier"
    const copy = resolveDamageSourceCopy({ sourceId: `evo:${evo.id}` });
    expect(copy.what).toContain(evo.tagline);
    expect(copy.what).not.toMatch(/\+0 opening burst|\+0 flat base|\+0% Set multiplier/);

    // Blank-rules Set deals pure base card damage (3 × cardBasePoints)
    const hp1 = s.foeHp;
    s = playSet(s);
    expect(hp1 - s.foeHp).toBe(BASE_RULES.cardBasePoints * 3);
  });
});

// ─── 2. Permanent Board-Slot Power vs. Temporary Card Power ──────────────────

describe('2. Permanent Board-Slot Power (slotBonus) vs. temporary Card Power (card.charge)', () => {
  it('persists slotBonus under newly dealt cards across refills while temporary card.charge clears on match', () => {
    let s = startRedesignFight([]);
    // Relic grants +3 permanent slot power to matched slots AND +4 temporary card power to the whole board on Set #1 only
    s = withWeapons(
      s,
      relic(
        [
          {
            trigger: { on: 'firstSetOfWave' },
            effects: [
              { do: 'empowerSlots', amount: 3, target: 'matched' },
              { do: 'empowerBoard', amount: 4 },
            ],
            callout: 'Forge!',
          },
        ],
        undefined,
        'slot-vs-card-test'
      )
    );

    // Set #1 on slots [0, 1, 2]: stamps +3 slotBonus onto slots 0, 1, 2 and +4 card.charge onto remaining cards
    s = placeAndMatchSet(
      s,
      [
        mkCard('sp1a', 'oval', 'red', 1),
        mkCard('sp1b', 'oval', 'red', 2),
        mkCard('sp1c', 'oval', 'red', 3),
      ],
      { slots: [0, 1, 2] }
    );
    expect(s.slotBonus?.[0]).toBe(3);
    expect(s.slotBonus?.[1]).toBe(3);
    expect(s.slotBonus?.[2]).toBe(3);
    expect(s.fightMetrics.slotPowerAdded).toBeGreaterThanOrEqual(9);
    expect(eventsOf(s, 'slot_empower').length).toBeGreaterThanOrEqual(1);
    // Refilled cards in slots [0,1,2] arrived clean (zero carried card.charge), while surviving cards in [3..11] hold temporary charge
    expect(s.board[0].charge ?? 0).toBe(0);
    expect(s.board[3].charge ?? 0).toBe(4);

    // Match slots [3, 4, 5] (which have temporary card.charge = 4, slotBonus = 0) -> temporary charge clears on refill!
    const chargedSet: [Card, Card, Card] = [
      { ...s.board[3], shape: 'diamond', color: 'green', number: 1, shading: 'solid' },
      { ...s.board[4], shape: 'diamond', color: 'green', number: 2, shading: 'solid' },
      { ...s.board[5], shape: 'diamond', color: 'green', number: 3, shading: 'solid' },
    ];
    s = placeAndMatchSet(s, chargedSet, { slots: [3, 4, 5], useBaseRewards: true });
    expect(s.board[3].charge ?? 0).toBe(0);
    expect(s.board[4].charge ?? 0).toBe(0);
    expect(s.board[5].charge ?? 0).toBe(0);

    // Match fresh cards on empowered slots [0, 1, 2] -> folds +9 permanent slotBonus into Set damage AND still persists after refill!
    const hpBefore = s.foeHp;
    s = placeAndMatchSet(
      s,
      [
        mkCard('sp2a', 'squiggle', 'purple', 1),
        mkCard('sp2b', 'squiggle', 'purple', 2),
        mkCard('sp2c', 'squiggle', 'purple', 3),
      ],
      { slots: [0, 1, 2] }
    );
    const lastEntry = s.log[s.log.length - 1];
    expect(lastEntry.set?.slotBonus).toBe(9);
    expect(hpBefore - s.foeHp).toBe(BASE_RULES.cardBasePoints * 3 + 9);
    expect(s.slotBonus?.[0]).toBe(3);
    expect(s.slotBonus?.[1]).toBe(3);
    expect(s.slotBonus?.[2]).toBe(3);
  });
});

// ─── 3. Board Wipe vs. Sticky Cards & cancelNextWipe ─────────────────────────

describe('3. Synchronous Board Wipe shatters Sticky cards & pays Piñata bounties while normal blasts only chip 1 HP', () => {
  it('normal explosions only chip 1 Sticky HP, whereas wipeBoard shatters Sticky cards synchronously & pays bounties', () => {
    // 3a. Normal explosion hitting a 2-HP Sticky Piñata card only chips 1 HP (card survives, bounty unpaid)
    let sBlast = startRedesignFight([]);
    sBlast = withWeapons(
      sBlast,
      relic(
        [{ trigger: { on: 'set' }, effects: [{ do: 'explode', area: { shape: 'row' } }] }],
        undefined,
        'normal-row-blast'
      )
    );
    // Make every non-matched card (slots 3..11) a 2-HP Sticky Piñata so whichever row blasts MUST hit Sticky cards
    const stickyBoard = sBlast.board.map((c, idx) =>
      idx >= 3 ? { ...c, health: 2, bounty: 20, marked: true } : c
    );
    sBlast = placeAndMatchSet(
      { ...sBlast, board: stickyBoard },
      [
        mkCard('nb1', 'oval', 'red', 1),
        mkCard('nb2', 'oval', 'red', 2),
        mkCard('nb3', 'oval', 'red', 3),
      ],
      { slots: [0, 1, 2] }
    );
    // Chipped cards dropped from 2 HP -> cracked Sticky (wasSticky: true, health: undefined) without breaking Sticky or paying Piñata bounty
    expect(sBlast.board.some(c => c.wasSticky === true && c.health === undefined && c.bounty === 20)).toBe(true);
    expect(sBlast.fightMetrics.stickyBroken).toBe(0);

    // 3b. Full Board Wipe shatters every Sticky Piñata synchronously, pays bounties, and refills a valid board
    let sWipe = startRedesignFight([]);
    sWipe = withWeapons(
      sWipe,
      relic([{ trigger: { on: 'set' }, effects: [{ do: 'wipeBoard' }] }], undefined, 'test-wipe')
    );
    const wipeBoard = sWipe.board.map((c, idx) =>
      idx === 4 || idx === 7 ? { ...c, health: 2, bounty: 25, marked: true } : c
    );
    const hpBeforeWipe = sWipe.foeHp;
    sWipe = placeAndMatchSet(
      { ...sWipe, board: wipeBoard },
      [
        mkCard('bw1', 'oval', 'red', 1),
        mkCard('bw2', 'oval', 'red', 2),
        mkCard('bw3', 'oval', 'red', 3),
      ],
      { slots: [0, 1, 2] }
    );
    expect(sWipe.boardWipes).toBe(1);
    expect(sWipe.fightMetrics.boardWipes).toBe(1);
    expect(sWipe.synergy.board_wipe).toBeGreaterThanOrEqual(1);
    expect(sWipe.fightMetrics.stickyBroken).toBeGreaterThanOrEqual(2);
    expect(eventsOf(sWipe, 'board_wipe').length).toBeGreaterThanOrEqual(1);
    // Damage includes Set (6) + 2×25 Piñata bounties (50) + wipe card damage
    expect(hpBeforeWipe - sWipe.foeHp).toBeGreaterThanOrEqual(56);
    expect(sWipe.board.every(c => (c.health ?? 1) === 1)).toBe(true);
    expect(hasAnySet(sWipe.board, sWipe.attributes)).toBe(true);
  });

  it('honors cancelNextWipe (Wipe Catcher / Wild Anchor) by keeping board intact, firing onCancelEffects, and emitting wipe_cancelled', () => {
    const evo = getWeaponEvolution('wild-card:chaos-royal')!; // Wild Anchor: cancelNextWipe -> 4 Wilds + empowerBoard 15
    let s = startRedesignFight(['wild-card'], { 'wild-card': evo.id });
    s = runReducer(s, { type: 'DEV_TRIGGER_EVO', weaponId: 'wild-card' });
    expect(s.pendingWipeCancels).toBeGreaterThanOrEqual(1);

    // Attach a relic that attempts a Board Wipe on Set
    s = withWeapons(s, relic([{ trigger: { on: 'set' }, effects: [{ do: 'wipeBoard' }] }], undefined, 'try-wipe'));
    const untouchedSlotId = s.board[11].id;
    s = placeAndMatchSet(
      s,
      [
        mkCard('cw1', 'oval', 'red', 1),
        mkCard('cw2', 'oval', 'red', 2),
        mkCard('cw3', 'oval', 'red', 3),
      ],
      { slots: [0, 1, 2] }
    );
    expect(s.wipesCancelled).toBe(1);
    expect(s.fightMetrics.wipesCancelled).toBe(1);
    expect(s.boardWipes ?? 0).toBe(0);
    expect(eventsOf(s, 'wipe_cancelled').length).toBeGreaterThanOrEqual(1);
    // Board was NOT wiped (slot 11 preserved) and Wild Anchor's onCancelEffects spawned Wild cards
    expect(s.board[11].id).toBe(untouchedSlotId);
    expect(s.board.filter(c => c.isWild).length).toBeGreaterThanOrEqual(1);
  });
});

// ─── 4. Field Shrink down to MIN_BOARD = 6 & Compact Overflow ────────────────

describe('4. Field Shrink down to MIN_BOARD = 6 (2×3) with guaranteed valid Set & compact overflow', () => {
  it('shrinks to MIN_BOARD = 6 with valid Set guarantee, then overflows into compact burst without ever dropping below 6', () => {
    expect(MIN_BOARD).toBe(6);

    let shrankFired = false;
    let s = startRedesignFight([]);
    s = withWeapons(
      s,
      relic(
        [
          { trigger: { on: 'set' }, effects: [{ do: 'shrinkBoard', count: 6, damagePerPruned: 10 }], callout: 'Prune!' },
          { trigger: { on: 'fieldShrank' }, effects: [{ do: 'coins', amount: 7 }], callout: 'Shrank!' },
        ],
        undefined,
        'shrink-test'
      )
    );
    expect(s.board).toHaveLength(12);

    // First shrink: 12 -> 6 cards (+60 pruned damage, guaranteed valid Set, fieldShrank rule fires +7 coins)
    const hp0 = s.foeHp;
    const coins0 = s.coins;
    s = playSet(s);
    expect(s.board).toHaveLength(MIN_BOARD);
    expect(hasAnySet(s.board, s.attributes)).toBe(true);
    expect(s.minBoardSizeReached).toBe(MIN_BOARD);
    expect(s.fightMetrics.minBoardSize).toBe(MIN_BOARD);
    expect(hp0 - s.foeHp).toBeGreaterThanOrEqual(6 + 6 * 10);
    expect(s.coins).toBeGreaterThanOrEqual(coins0 + 7);
    shrankFired = eventsOf(s, 'shrink').length >= 1;
    expect(shrankFired).toBe(true);

    // Second shrink at MIN_BOARD (6): never drops below 6, deals compact overflow burst + empowers cards + keeps valid Set
    const hp1 = s.foeHp;
    s = playSet(s);
    expect(s.board).toHaveLength(MIN_BOARD);
    expect(hasAnySet(s.board, s.attributes)).toBe(true);
    expect(hp1 - s.foeHp).toBeGreaterThanOrEqual(6 + 60);
    expect(eventsOf(s, 'shrink').some(e => e.text === 'Compact!')).toBe(true);
  });
});

// ─── 5. Self-Triggered Shading & Quench Shading on 3-Trait Boards ────────────

describe('5. Self-triggered Shading (triggerShading) and quenchShading on 3-trait boards', () => {
  it('turns Shading ON during a 3-trait fight with guaranteed 4-trait Set, then quenches back to Solid via Flat World', () => {
    const prismEvo = getWeaponEvolution('rainbow-charm:spectrum-flare')!; // Four-Way Prism: opening triggerShading(15s)
    const flatEvo = getWeaponEvolution('odd-one-out:spot-the-difference')!; // Flat World: 1-diff Set while shadingActive -> quenchShading(+35 dmg, +1 hint)
    let s = startRedesignFight(
      ['rainbow-charm', 'odd-one-out'],
      { 'rainbow-charm': prismEvo.id, 'odd-one-out': flatEvo.id },
      { rules: { attributes: ['shape', 'color', 'number'], shadingSurge: false, startingHints: 1 } }
    );
    expect(s.attributes).not.toContain('shading');

    // Trigger Four-Way Prism -> Shading turns ON on a non-Surge 3-trait board!
    s = runReducer(s, { type: 'DEV_TRIGGER_EVO', weaponId: 'rainbow-charm' });
    expect(s.attributes).toContain('shading');
    expect((s.shadingOverrideUntilMs ?? 0) > s.elapsedMs).toBe(true);
    expect(s.fightMetrics.shadingTriggered).toBeGreaterThanOrEqual(1);
    expect(eventsOf(s, 'shading_on').length).toBeGreaterThanOrEqual(1);
    expect(hasAnySet(s.board, s.attributes)).toBe(true);

    // Activate Flat World and play a 1-diff Set -> quenches Shading back to 3-trait Solid, deals bonus damage & +1 hint!
    const quenchEff = flatEvo.source.rules?.[0]?.effects.find(e => e.do === 'quenchShading');
    const expectedQuenchBonus = quenchEff && quenchEff.do === 'quenchShading' ? (quenchEff.bonusDamage ?? 0) : 0;
    s = runReducer(s, { type: 'DEV_TRIGGER_EVO', weaponId: 'odd-one-out' });
    const hpBefore = s.foeHp;
    const hintsBefore = s.stats.hints;
    s = placeAndMatchSet(
      s,
      [
        mkCard('q1', 'oval', 'red', 1, { shading: 'solid' }),
        mkCard('q2', 'oval', 'red', 2, { shading: 'solid' }),
        mkCard('q3', 'oval', 'red', 3, { shading: 'solid' }),
      ],
      { slots: [0, 1, 2] }
    );
    expect(s.attributes).not.toContain('shading');
    expect(s.board.every(c => c.shading === 'solid')).toBe(true);
    expect(s.fightMetrics.shadingQuenched).toBeGreaterThanOrEqual(1);
    expect(eventsOf(s, 'shading_quenched').length).toBeGreaterThanOrEqual(1);
    expect(hpBefore - s.foeHp).toBeGreaterThanOrEqual(expectedQuenchBonus);
    expect(s.stats.hints).toBeGreaterThanOrEqual(hintsBefore);
  });
});

// ─── 6. Echo Full On-Match Trigger Parity & Smart Targeting ──────────────────

describe('6. Echo full on-match trigger parity + smart targeting (hazards_marks_holo, evo_charge, same_number)', () => {
  it('fires on-match rules (set, echoSet, trick payouts, evo charging) identically on Echo Sets', () => {
    const bpEvo = getWeaponEvolution('blast-powder:napalm-payload')!; // charges on Orange Sets
    let s = startRedesignFight(['blast-powder', 'odd-one-out'], { 'blast-powder': bpEvo.id });
    s = withWeapons(
      s,
      relic(
        [
          { trigger: { on: 'firstSetOfWave' }, effects: [{ do: 'trigger', kind: 'echo' }] },
          { trigger: { on: 'echoSet' }, effects: [{ do: 'coins', amount: 9 }], callout: 'Echo Parity!' },
        ],
        undefined,
        'echo-parity-test'
      )
    );
    // Construct a deterministic 6-card board: manual Blue Set on [0,1,2], ONLY valid Echo Set remaining on [3,4,5] (all Orange 1-diff)
    const fixedBoard: Card[] = [
      mkCard('ep0', 'oval', 'green', 1),
      mkCard('ep1', 'oval', 'green', 2),
      mkCard('ep2', 'oval', 'green', 3),
      mkCard('ep3', 'diamond', 'red', 1),
      mkCard('ep4', 'diamond', 'red', 2),
      mkCard('ep5', 'diamond', 'red', 3),
    ];
    const coins0 = s.coins;
    s = placeAndMatchSet({ ...s, board: fixedBoard }, [fixedBoard[0], fixedBoard[1], fixedBoard[2]], { slots: [0, 1, 2] });
    // Echo fired `echoSet` (+9 coins), advanced Blast Powder's Orange-Set evolution charge (+1), and Odd One Out fired on 1-diff!
    expect(s.coins).toBeGreaterThanOrEqual(coins0 + 9);
    expect(trackerOf(s, 'blast-powder').progress).toBeGreaterThanOrEqual(1);
    expect(s.log.some(e => e.lines.some(l => l.text === 'Odd one out!'))).toBe(true);
  });

  it('smart Echo targeting prioritizes hazards_marks_holo, same_number, and evo_charge cleanly', () => {
    // Helper: board with manual Set on [0,1,2], Plain 1-2-3 Blue Set on [3,4,5], Target Orange Same-# Marked/Holo Set on [6,7,8]
    const buildTwoSetBoard = (tagOnSecond: Partial<Card>): Card[] => [
      mkCard('sm0', 'oval', 'purple', 1),
      mkCard('sm1', 'oval', 'purple', 2),
      mkCard('sm2', 'oval', 'purple', 3),
      // Set A: plain Blue 1-2-3
      mkCard('smA1', 'diamond', 'green', 1),
      mkCard('smA2', 'diamond', 'green', 2),
      mkCard('smA3', 'diamond', 'green', 3),
      // Set B: Orange same-number (all 2s) + optional Holo/Marked tag
      mkCard('smB1', 'oval', 'red', 2, tagOnSecond),
      mkCard('smB2', 'diamond', 'red', 2),
      mkCard('smB3', 'squiggle', 'red', 2),
      // Inert filler cards (no Set with A or B)
      mkCard('sm9', 'oval', 'purple', 1),
      mkCard('sm10', 'oval', 'purple', 1),
      mkCard('sm11', 'squiggle', 'green', 1),
    ];

    // 6a. `hazards_marks_holo` (Resonance Wave): picks Set B with Holo/Marked card over plain Set A
    let sHmh = startRedesignFight(['echo-stone'], { 'echo-stone': 'echo-stone:resonance-wave' });
    sHmh = runReducer(sHmh, { type: 'DEV_TRIGGER_EVO', weaponId: 'echo-stone' });
    sHmh = withWeapons(sHmh, relic([{ trigger: { on: 'firstSetOfWave' }, effects: [{ do: 'trigger', kind: 'echo' }] }]));
    const bHmh = buildTwoSetBoard({ holo: true, marked: true });
    sHmh = placeAndMatchSet({ ...sHmh, board: bHmh }, [bHmh[0], bHmh[1], bHmh[2]], { slots: [0, 1, 2] });
    expect(sHmh.fightMetrics.holoCards).toBeGreaterThanOrEqual(1);
    expect(sHmh.board.some(c => c.id === 'smB1')).toBe(false);

    // 6b. `same_number`: picks same-number Set B (all 2s) over 1-2-3 Set A
    let sSame = startRedesignFight([]);
    sSame = withWeapons(
      sSame,
      relic([{ trigger: { on: 'firstSetOfWave' }, effects: [{ do: 'trigger', kind: 'echo', priority: 'same_number' }] }])
    );
    const bSame = buildTwoSetBoard({});
    sSame = placeAndMatchSet({ ...sSame, board: bSame }, [bSame[0], bSame[1], bSame[2]], { slots: [0, 1, 2] });
    expect(sSame.board.some(c => c.id === 'smB1')).toBe(false);
    expect(sSame.board.some(c => c.id === 'smA1')).toBe(true);

    // 6c. `evo_charge` (Buddy Gem): picks Orange Set B because Blast Powder Napalm Payload needs Orange Sets!
    let sEvo = startRedesignFight(
      ['echo-stone', 'blast-powder'],
      { 'echo-stone': 'echo-stone:lullaby-chime', 'blast-powder': 'blast-powder:napalm-payload' }
    );
    sEvo = runReducer(sEvo, { type: 'DEV_TRIGGER_EVO', weaponId: 'echo-stone' });
    sEvo = withWeapons(sEvo, relic([{ trigger: { on: 'firstSetOfWave' }, effects: [{ do: 'trigger', kind: 'echo' }] }]));
    const bEvo = buildTwoSetBoard({});
    sEvo = placeAndMatchSet({ ...sEvo, board: bEvo }, [bEvo[0], bEvo[1], bEvo[2]], { slots: [0, 1, 2] });
    expect(trackerOf(sEvo, 'blast-powder').progress).toBeGreaterThanOrEqual(1);
    expect(sEvo.board.some(c => c.id === 'smB1')).toBe(false);
  });
});

// ─── 7 & 9. 1-Shot Early-Ending Evos + Rally Horn +8 Bolt & Counter Fanfare ──

describe('7 & 9. 1-shot early-ending evolutions (Harmonic Overload, Counter Fanfare) & Rally Horn permanent scaling', () => {
  it('Harmonic Overload (1-shot) applies 3× multiplier, ends early into cooldown, and fires evolutionEndedEarly', () => {
    const evo = getWeaponEvolution('amplifier-coil:harmonic-overload')!;
    expect(evo.oneShot).toBe(true);
    let s = startRedesignFight(['amplifier-coil'], { 'amplifier-coil': evo.id });
    s = withWeapons(
      s,
      relic(
        [{ trigger: { on: 'evolutionEndedEarly' }, effects: [{ do: 'coins', amount: 11 }], callout: 'Early End!' }],
        undefined,
        'early-end-watcher'
      )
    );

    s = runReducer(s, { type: 'DEV_TRIGGER_EVO', weaponId: 'amplifier-coil' });
    expect(trackerOf(s, 'amplifier-coil').phase).toBe('active');
    expect(s.nextSetMultiplier).toBeGreaterThanOrEqual(BASE_RULES.maxNextSetMultiplier);

    const coinsBefore = s.coins;
    const hpBefore = s.foeHp;
    s = playSet(s);
    expect(hpBefore - s.foeHp).toBeGreaterThanOrEqual(Math.round(BASE_RULES.cardBasePoints * 3 * BASE_RULES.maxNextSetMultiplier));
    expect(trackerOf(s, 'amplifier-coil').phase).toBe('cooldown');
    expect(s.fightMetrics.evosEndedEarly).toBeGreaterThanOrEqual(1);
    expect(eventsOf(s, 'evo_ended_early').length).toBeGreaterThanOrEqual(1);
    expect(s.coins).toBeGreaterThanOrEqual(coinsBefore + 11);
  });

  it('Rally Horn permanently gains +8 on all-Bolt Rally Sets and Counter Fanfare doubles Rally base & ends early on Perfect Parry', () => {
    const rallyBase = weaponStatDefs(armoryBaseWeapon('rally-horn')!).damage.base;
    const fanfare = getWeaponEvolution('rally-horn:counter-fanfare')!;
    expect(fanfare.oneShot).toBe(true);

    let s = startRedesignFight(
      ['rally-horn'],
      { 'rally-horn': fanfare.id },
      {
        foes: [
          {
            name: 'Fanfare Dummy',
            hp: 5000,
            parry: {
              attackName: 'Strike',
              icon: 'lorc/sword-clash',
              counter: { kind: 'any' },
              cooldownMs: 1000,
              windupMs: 5000,
              perfectWindowMs: 3000,
              penalty: 'heart',
            },
          },
        ],
      }
    );
    s = withWeapons(
      s,
      relic([{ trigger: { on: 'evolutionEndedEarly' }, effects: [{ do: 'coins', amount: 13 }] }], undefined, 'cf-watcher')
    );

    // Set #1 (Wave-1 Rally opener) with ALL-BOLTS (squiggle) -> deals rallyBase + permanently adds +8 Rally damage!
    const hp0 = s.foeHp;
    s = placeAndMatchSet(
      s,
      [
        mkCard('rh1a', 'squiggle', 'red', 1),
        mkCard('rh1b', 'squiggle', 'green', 2),
        mkCard('rh1c', 'squiggle', 'purple', 3),
      ],
      { slots: [0, 1, 2] }
    );
    expect(hp0 - s.foeHp).toBe(BASE_RULES.cardBasePoints * 3 + rallyBase);
    expect(s.fightScaling?.rallyDamageBonus).toBe(8);

    // Sets #2 & #3 (plain non-Rally)
    s = playSet(s);
    s = playSet(s);

    // Activate Counter Fanfare, tick into Perfect Parry window, and land Set #4 (Rally!) -> doubles Rally base (×2) & ends early!
    s = runReducer(s, { type: 'DEV_TRIGGER_EVO', weaponId: 'rally-horn' });
    expect(trackerOf(s, 'rally-horn').phase).toBe('active');
    while (s.parry && s.parry.phase !== 'windup') s = tick(s, 500, 500);
    if (s.parry && s.parry.msLeft > s.parry.spec.perfectWindowMs) {
      s = tick(s, s.parry.msLeft - s.parry.spec.perfectWindowMs + 250, 250);
    }
    const coinsBefore = s.coins;
    s = placeAndMatchSet(
      s,
      [
        mkCard('rh4a', 'oval', 'red', 1),
        mkCard('rh4b', 'oval', 'red', 2),
        mkCard('rh4c', 'oval', 'red', 3),
      ],
      { slots: [0, 1, 2] }
    );
    expect(s.fightScaling?.rallyDamageMult).toBe(2);
    expect(trackerOf(s, 'rally-horn').phase).toBe('cooldown');
    expect(eventsOf(s, 'evo_ended_early').length).toBeGreaterThanOrEqual(1);
    expect(s.coins).toBeGreaterThanOrEqual(coinsBefore + 13);

    // Advance to next Rally (Sets #5, #6 -> Set #7 without stagger/parry) and confirm doubled Rally damage = (rallyBase + 8) × 2!
    s = tick(s, 15000, 1000); // expire stagger
    while (s.parry?.phase === 'windup') s = tick(s, 1000, 1000); // avoid another parry
    s = playSet(s);
    s = playSet(s);
    if (s.parry?.phase === 'windup' || s.parry?.phase === 'staggered') {
      s = { ...s, parry: { ...s.parry, phase: 'calm', msLeft: 99999 } };
    }
    const hpBeforeDoubled = s.foeHp;
    s = placeAndMatchSet(
      s,
      [
        mkCard('rh7a', 'oval', 'green', 1),
        mkCard('rh7b', 'oval', 'green', 2),
        mkCard('rh7c', 'oval', 'green', 3),
      ],
      { slots: [0, 1, 2] }
    );
    expect(hpBeforeDoubled - s.foeHp).toBe(BASE_RULES.cardBasePoints * 3 + (rallyBase + 8) * 2);
  });
});

// ─── 8. Trait Sculpting & Banishment with Guaranteed Valid Set ───────────────

describe('8. Trait sculpting & banishment (Overvolt Arc, Red Rum, Banish Orange) with guaranteed valid Set', () => {
  it('Overvolt Arc refills cleared slots as all-Bolts when Amplifier Coil fires and preserves valid Sets', () => {
    const evo = getWeaponEvolution('amplifier-coil:overvolt-arc')!;
    let s = startRedesignFight(['amplifier-coil'], { 'amplifier-coil': evo.id });
    s = runReducer(s, { type: 'DEV_TRIGGER_EVO', weaponId: 'amplifier-coil' });
    // Play Sets until Amplifier Coil (35% chance) procs and triggers Overvolt!
    let sawOvervolt = false;
    for (let i = 0; i < 15 && !sawOvervolt; i++) {
      s = playSet(s);
      if (s.log[s.log.length - 1]?.lines.some(l => l.text === 'Overvolt!')) {
        sawOvervolt = true;
      }
    }
    expect(sawOvervolt).toBe(true);
    expect(s.board.filter(c => c.shape === 'squiggle').length).toBeGreaterThanOrEqual(3);
    expect(hasAnySet(s.board, s.attributes)).toBe(true);
  });

  it('Red Rum refills Echo-cleared cards as Orange (red) and preserves valid Sets', () => {
    const evo = getWeaponEvolution('echo-stone:echo-bomb-chorus')!;
    let s = startRedesignFight(['echo-stone'], { 'echo-stone': evo.id });
    s = runReducer(s, { type: 'DEV_TRIGGER_EVO', weaponId: 'echo-stone' });
    s = withWeapons(s, relic([{ trigger: { on: 'firstSetOfWave' }, effects: [{ do: 'trigger', kind: 'echo' }] }]));
    // Start with all-Blue/Pink board (0 Orange) so any Orange card after Echo proves Red Rum sculpted the Echo refill!
    const noOrangeBoard: Card[] = [
      mkCard('rr0', 'oval', 'green', 1),
      mkCard('rr1', 'oval', 'green', 2),
      mkCard('rr2', 'oval', 'green', 3),
      mkCard('rr3', 'diamond', 'purple', 1),
      mkCard('rr4', 'diamond', 'purple', 2),
      mkCard('rr5', 'diamond', 'purple', 3),
      mkCard('rr6', 'squiggle', 'green', 1),
      mkCard('rr7', 'squiggle', 'green', 2),
      mkCard('rr8', 'squiggle', 'purple', 3),
      mkCard('rr9', 'oval', 'purple', 1),
      mkCard('rr10', 'diamond', 'green', 2),
      mkCard('rr11', 'squiggle', 'purple', 1),
    ];
    s = placeAndMatchSet({ ...s, board: noOrangeBoard }, [noOrangeBoard[0], noOrangeBoard[1], noOrangeBoard[2]], {
      slots: [0, 1, 2],
    });
    expect(s.board.filter(c => c.color === 'red').length).toBeGreaterThanOrEqual(3);
    expect(hasAnySet(s.board, s.attributes)).toBe(true);
  });

  it('Banish Orange (odd-one-out:outlier-surge) deals zero Orange refills and keeps a valid Set on the board', () => {
    const evo = getWeaponEvolution('odd-one-out:outlier-surge')!;
    let s = startRedesignFight(['odd-one-out'], { 'odd-one-out': evo.id });
    s = runReducer(s, { type: 'DEV_TRIGGER_EVO', weaponId: 'odd-one-out' });

    // Replace all 3 matched slots across 3 consecutive Sets -> zero newly refilled cards are Orange ('red')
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

// ─── 10. Multi-Select Armory Synergy Filter ──────────────────────────────────

describe('10. Multi-select Armory Synergy Filter (base + 3 evos, all vs any, Color/Shape/Number sub-chips)', () => {
  const maxedSave = createMaxedSave();
  const baseOpts = { query: '', quick: 'all' as const, sort: 'az' as const };

  it('matches both base weapons and evolution-only bridges, returning matchingEvoIds for UI highlighting', () => {
    const detailed = filterAndSortArmoryDetailed(maxedSave, {
      ...baseOpts,
      synergyFilters: ['board_wipe'],
      synergyMatchMode: 'all',
    });
    expect(detailed.length).toBeGreaterThanOrEqual(6);
    // Includes weapons that match via their evolutions even if base profile doesn't have board_wipe
    const evoOnlyBridges = detailed.filter(m => !m.baseMatches && m.matchingEvoIds.length > 0);
    expect(evoOnlyBridges.length).toBeGreaterThanOrEqual(1);
    for (const m of evoOnlyBridges) {
      const validIds = new Set(evolutionsForWeapon(m.weapon.id).map(e => e.id));
      for (const eid of m.matchingEvoIds) expect(validIds.has(eid)).toBe(true);
    }
  });

  it('supports multi-select `all` (AND bridge) vs `any` (OR union) modes', () => {
    const andList = filterAndSortArmory(maxedSave, {
      ...baseOpts,
      synergyFilters: ['destruction', 'burn'],
      synergyMatchMode: 'all',
    });
    const orList = filterAndSortArmory(maxedSave, {
      ...baseOpts,
      synergyFilters: ['destruction', 'burn'],
      synergyMatchMode: 'any',
    });
    expect(andList.length).toBeGreaterThan(0);
    expect(orList.length).toBeGreaterThan(andList.length);
    const orIds = new Set(orList.map(w => w.id));
    for (const w of andList) expect(orIds.has(w.id)).toBe(true);
    // Blast Powder bridges destruction + burn via Napalm Payload
    expect(andList.some(w => w.id === 'blast-powder')).toBe(true);
    const bpMatch = matchArmoryWeaponSynergies('blast-powder', ['destruction', 'burn'], 'all');
    expect(bpMatch.matches).toBe(true);
    expect(bpMatch.matchingEvoIds).toContain('blast-powder:napalm-payload');
  });

  it('expands Color / Shape / Number filter groups and narrows cleanly via sub-chips', () => {
    // 1. Color group -> narrow to Orange (`color_orange`) -> restore all Color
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

    // 2. Shape group -> Bolt sub-chip (`shape_bolt`) includes Rally Horn & Amplifier Coil
    const boltWeapons = filterAndSortArmory(maxedSave, { ...baseOpts, synergyFilters: ['shape_bolt'] });
    expect(boltWeapons.some(w => w.id === 'rally-horn')).toBe(true);
    expect(boltWeapons.some(w => w.id === 'amplifier-coil')).toBe(true);

    // 3. Number group -> Same Number sub-chip (`number_same`) vs 1-2-3 (`number_diff`)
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

    // 1. Filtering by `marks` does NOT match `blast-powder` while `blast-powder:cluster-charge` is locked
    const lockedMarks = filterAndSortArmoryDetailed(lockedSave, {
      ...baseOpts,
      synergyFilters: ['marks'],
      synergyMatchMode: 'all',
    });
    expect(lockedMarks.some(m => m.weapon.id === 'blast-powder')).toBe(false);
    expect(lockedMarks.every(m => m.matchingEvoIds.length === 0)).toBe(true);

    // Unlocking `blast-powder:cluster-charge` immediately makes `blast-powder` match `marks` and highlights ONLY that evo
    const unlockedClusterSave = { ...lockedSave, unlockedWeaponEvolutions: [clusterEvo.id] };
    const unlockedMarks = filterAndSortArmoryDetailed(unlockedClusterSave, {
      ...baseOpts,
      synergyFilters: ['marks'],
      synergyMatchMode: 'all',
    });
    const bpMarks = unlockedMarks.find(m => m.weapon.id === 'blast-powder');
    expect(bpMarks).toBeDefined();
    expect(bpMarks!.baseMatches).toBe(false);
    expect(bpMarks!.matchingEvoIds).toEqual([clusterEvo.id]);

    // 2. Multi-select bridge `destruction + burn` excludes `blast-powder` while Napalm Payload is locked, includes once unlocked
    expect(
      filterAndSortArmory(lockedSave, { ...baseOpts, synergyFilters: ['destruction', 'burn'], synergyMatchMode: 'all' })
        .some(w => w.id === 'blast-powder')
    ).toBe(false);
    const unlockedNapalmSave = { ...lockedSave, unlockedWeaponEvolutions: [napalmEvo.id] };
    const bpBridge = filterAndSortArmoryDetailed(unlockedNapalmSave, {
      ...baseOpts,
      synergyFilters: ['destruction', 'burn'],
      synergyMatchMode: 'all',
    }).find(m => m.weapon.id === 'blast-powder');
    expect(bpBridge).toBeDefined();
    expect(bpBridge!.matchingEvoIds).toEqual([napalmEvo.id]);

    // 3. Direct helper `matchArmoryWeaponSynergies` honors explicit `unlockedEvoIds`
    expect(matchArmoryWeaponSynergies('blast-powder', ['marks'], 'all', new Set())).toEqual({
      matches: false,
      baseMatches: false,
      matchingEvoIds: [],
    });
    expect(matchArmoryWeaponSynergies('blast-powder', ['marks'], 'all', [clusterEvo.id])).toEqual({
      matches: true,
      baseMatches: false,
      matchingEvoIds: [clusterEvo.id],
    });

    // 4. Text search matches unlocked evolution names/taglines and NEVER matches locked evolutions
    const lockedSearch = filterAndSortArmory(lockedSave, { ...baseOpts, query: clusterEvo.name });
    expect(lockedSearch.some(w => w.id === 'blast-powder')).toBe(false);
    const unlockedSearch = filterAndSortArmory(unlockedClusterSave, { ...baseOpts, query: clusterEvo.name });
    expect(unlockedSearch.some(w => w.id === 'blast-powder')).toBe(true);
  });
});

// ─── 11. 28-Node Synergy Graph & Evolution Craft Invariants ──────────────────

describe('11. 28-Node Synergy Graph & Evolution Craft Invariants', () => {
  const isMultipleOf5 = (n: number): boolean => {
    const rem = Math.abs(n % 5);
    return rem < 1e-6 || Math.abs(rem - 5) < 1e-6;
  };
  const isMultiSentence = (text: string): boolean => {
    const masked = text.trim().replace(/\d+\.\d+/g, '0').replace(/[.!?]+$/, '');
    return /[.!?]\s+\S/.test(masked);
  };

  it('enforces all 5 density invariants on EVERY ONE of the 28 Synergy nodes (>=8 bridges, >=6 weapons, >=4 enablers, >=4 payoffs, >=2 anti)', () => {
    expect(SYNERGY_ATTR_IDS).toHaveLength(28);
    expect(Object.keys(SYNERGY_ATTR_META)).toHaveLength(28);
    expect(SYNERGY_FILTER_GROUPS).toHaveLength(23);
    expect(ALL_ARMORY_WEAPON_IDS).toHaveLength(64);
    expect(WEAPON_EVOLUTIONS).toHaveLength(192);

    const scores = new Map<
      SynergyAttrId,
      { bridges: number; weapons: Set<string>; enablers: number; payoffs: number; anti: number }
    >();
    for (const id of SYNERGY_ATTR_IDS) {
      scores.set(id, { bridges: 0, weapons: new Set(), enablers: 0, payoffs: 0, anti: 0 });
    }

    const recordItem = (
      weaponId: string,
      enables: readonly SynergyAttrId[],
      payoffs: readonly SynergyAttrId[],
      anti: readonly SynergyAttrId[]
    ) => {
      const enSet = new Set(enables);
      const paSet = new Set(payoffs);
      const anSet = new Set(anti);
      const all = new Set<SynergyAttrId>([...enSet, ...paSet, ...anSet]);
      for (const a of enSet) scores.get(a)!.enablers += 1;
      for (const a of paSet) scores.get(a)!.payoffs += 1;
      for (const a of anSet) scores.get(a)!.anti += 1;
      if (all.size >= 2) {
        for (const a of all) {
          scores.get(a)!.bridges += 1;
          scores.get(a)!.weapons.add(weaponId);
        }
      }
    };

    for (const wId of ALL_ARMORY_WEAPON_IDS) {
      const p = WEAPON_SYNERGY_PROFILES[wId];
      expect(p).toBeDefined();
      recordItem(wId, p.enables, p.payoffs, p.anti);
    }
    for (const evo of WEAPON_EVOLUTIONS) {
      recordItem(evo.weaponId, evo.enables ?? [], evo.payoffs ?? [], evo.anti ?? []);
    }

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
    const workhorses = WEAPON_EVOLUTIONS.filter(e => e.isWorkhorse);
    expect(workhorses.length).toBeLessThanOrEqual(10);

    for (const evo of WEAPON_EVOLUTIONS) {
      const tag = evo.tagline.trim();
      expect(tag.length).toBeLessThanOrEqual(155);
      expect(isMultiSentence(tag)).toBe(false);
      for (const m of tag.matchAll(/(\d+(?:\.\d+)?)%/g)) {
        expect(isMultipleOf5(Number(m[1]))).toBe(true);
      }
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
      for (const [, def] of Object.entries(weaponStatDefs(base))) {
        if (def.unit !== '%') continue;
        if (def.byLevel) {
          for (const v of def.byLevel) expect(isMultipleOf5(v)).toBe(true);
        } else {
          expect(isMultipleOf5(def.base)).toBe(true);
          expect(isMultipleOf5(def.perLevel)).toBe(true);
        }
      }
      const built = buildWeapon(base, BASE_BUILD);
      for (const m of built.description.matchAll(/(\d+(?:\.\d+)?)%/g)) {
        expect(isMultipleOf5(Number(m[1]))).toBe(true);
      }
    }
  });
});
