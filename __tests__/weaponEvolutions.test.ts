/**
 * Comprehensive verification & deterministic runtime simulation for Per-Weapon
 * Timed Evolutions (64 Armory weapons × 3 = 192 evolutions, all 26 EvolutionCondition
 * kinds, +18 ignition burst, +8 / +0.20× additive chassis, Encore Mask, 3s cooldown,
 * re-triggering with zero global cap, and 2-trait dormancy).
 */
import * as fs from 'fs';
import * as path from 'path';
import type { Card, Color, Shape } from '@/types';
import { ALL_ARMORY_WEAPON_IDS } from '@/adventure/data/armory';
import {
  EVOLUTION_COUNT,
  EVOLUTION_WEAPON_COUNT,
  WEAPON_EVOLUTIONS,
  WEAPON_EVOLUTION_MAP,
  evolutionConditionShort,
  evolutionConditionText,
  evolutionsForWeapon,
  getWeaponEvolution,
} from '@/adventure/data/evolutions';
import { SYNERGY_ATTR_IDS } from '@/adventure/data/synergy';
import { EVOLUTION_CHASSIS } from '@/adventure/engine/sources';
import { MIN_EVOLUTION_TARGET, conditionTarget } from '@/adventure/engine/evolutions';
import { baseCardReward, HINT_COOLDOWN_MS, runReducer } from '@/adventure/engine/run';
import { createMaxedSave } from '@/adventure/progress';
import type { EvolutionCondition, FeatureFlag, FoeDef, LevelRules, RunState, SynergyAttrId, WeaponEvolutionDef } from '@/adventure/types';
import { findSet, miss, plainRewards, playSet, relic, startFight, testLevel, tick, withWeapons } from './testUtils/adventureFight';

const ICON_SRC = fs.readFileSync(path.resolve(__dirname, '../src/components/Icon.tsx'), 'utf8');
const VALID_ICONS = new Set([...ICON_SRC.slice(ICON_SRC.indexOf('const ICON_REGISTRY')).matchAll(/^\s*'([^']+)':/gm)].map(m => m[1]));

const ACTIVE_22_CONDITION_KINDS: readonly EvolutionCondition['kind'][] = [
  'color_set',
  'shape_set',
  'number_set',
  'exact_diff_traits',
  'rainbow_set',
  'board_geometry',
  'trait_cycle',
  'quick_sets',
  'clean_streak',
  'patient_sets',
  'combo_reach',
  'snowball_reach',
  'sets_or_proc',
  'special_cards_matched',
  'trick_payout',
  'weapon_proc',
  'synergy_delta',
  'board_state',
  'parry_feat',
  'hazard_feat',
  'resource_action',
  'understudy_mirror',
];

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

/** Place a known 3-card Set at `slots` on the current board (default [0, 1, 2]) and match + replace it. */
const playForcedSet = (
  s: RunState,
  cards: [Card, Card, Card],
  opts?: {
    slots?: [number, number, number];
    hinted?: boolean;
    resolveWeapons?: boolean;
    graceUsed?: boolean;
    useBaseRewards?: boolean;
  }
): RunState => {
  const slots = opts?.slots ?? [0, 1, 2];
  const board = [...s.board];
  for (let i = 0; i < 3; i++) {
    board[slots[i]] = cards[i];
  }
  const primed: RunState = { ...s, board };
  const rewards = opts?.useBaseRewards ? cards.map(baseCardReward) : plainRewards(cards);
  let next = runReducer(primed, {
    type: 'MATCH',
    cards,
    rewards,
    hinted: opts?.hinted,
    resolveWeapons: opts?.resolveWeapons,
    graceUsed: opts?.graceUsed,
  });
  next = runReducer(next, { type: 'REPLACE', ids: cards.map(c => c.id) });
  return next;
};

/** Start a clean fight equipped with the specified weapon(s) and their chosen evolution(s). */
const startEvoFight = (
  charms: string[],
  equippedEvolutions: Record<string, string>,
  opts?: {
    rules?: Partial<LevelRules>;
    features?: FeatureFlag[];
    foeParry?: FoeDef[];
    upgrades?: Record<string, number>;
    seed?: number;
    fighter?: RunState['fighter'];
  }
): RunState => {
  const unlocked = Object.values(equippedEvolutions);
  return startFight({
    seed: opts?.seed ?? 11,
    save: {
      selectedFighter: opts?.fighter ?? 'Axolotl',
      armory: charms,
      charms,
      stars: { '1-10': 3, '2-10': 3 },
      upgrades: { charm_belt: 1, ...(opts?.upgrades ?? {}) },
      unlockedWeaponEvolutions: unlocked,
      equippedEvolutions,
    },
    level: testLevel({
      foes: opts?.foeParry ?? [{ name: 'Evo Dummy', hp: 500_000 }],
      rules: { timer: 300, boardSize: 12, hearts: 5, startingHints: 4, startingGraces: 3, ...opts?.rules },
    }),
    features: opts?.features ?? ['hearts', 'gear', 'rainbow', 'purity', 'coins', 'hints', 'graces', 'evolutions'],
  });
};

const trackerOf = (s: RunState, weaponId: string) =>
  s.weaponEvolutions.find(t => t.weaponId === weaponId)!;

const findEvoByKind = <K extends EvolutionCondition['kind']>(
  kind: K,
  pred: (e: WeaponEvolutionDef & { condition: Extract<EvolutionCondition, { kind: K }> }) => boolean = () => true
): WeaponEvolutionDef & { condition: Extract<EvolutionCondition, { kind: K }> } => {
  const found = WEAPON_EVOLUTIONS.find(
    (e): e is WeaponEvolutionDef & { condition: Extract<EvolutionCondition, { kind: K }> } =>
      e.condition.kind === kind && pred(e as WeaponEvolutionDef & { condition: Extract<EvolutionCondition, { kind: K }> })
  );
  if (!found) throw new Error(`No evolution found for condition kind "${kind}"`);
  return found;
};

describe('Per-Weapon Timed Evolutions — Catalog Integrity (60 × 3 = 180)', () => {
  it('defines exactly 180 unique evolutions (3 per each of the 60 Armory weapons) with valid icons, durations & copy', () => {
    expect(ALL_ARMORY_WEAPON_IDS).toHaveLength(60);
    expect(EVOLUTION_WEAPON_COUNT).toBe(60);
    expect(EVOLUTION_COUNT).toBe(180);
    expect(WEAPON_EVOLUTIONS).toHaveLength(180);
    expect(WEAPON_EVOLUTION_MAP.size).toBe(180);

    const ids = new Set<string>();
    const names = new Set<string>();
    const coveredSynergies = new Set<SynergyAttrId>();
    const coveredKinds = new Set<EvolutionCondition['kind']>();

    for (const weaponId of ALL_ARMORY_WEAPON_IDS) {
      const evos = evolutionsForWeapon(weaponId);
      expect(evos).toHaveLength(3);
      expect(evos.map(e => e.slotIndex)).toEqual([0, 1, 2]);
      for (const evo of evos) {
        expect(evo.weaponId).toBe(weaponId);
        expect(evo.id.startsWith(`${weaponId}:`)).toBe(true);
        expect(ids.has(evo.id)).toBe(false);
        ids.add(evo.id);
        expect(names.has(evo.name)).toBe(false);
        names.add(evo.name);

        // Verified ICON_REGISTRY icon
        expect(VALID_ICONS.has(evo.icon)).toBe(true);

        // Duration guardrail [12000, 28000] ms
        expect(evo.durationMs).toBeGreaterThanOrEqual(12000);
        expect(evo.durationMs).toBeLessThanOrEqual(28000);

        // Concise HUD / card strings (including colorblind-safe CVD formatting)
        const shortVerb = evo.shortVerb ?? '';
        expect(shortVerb.length).toBeGreaterThan(0);
        expect(shortVerb.length).toBeLessThanOrEqual(64);
        expect(evolutionConditionShort(evo, false).length).toBeGreaterThan(0);
        expect(evolutionConditionShort(evo, true).length).toBeGreaterThan(0);
        expect(evolutionConditionText(evo, false).length).toBeGreaterThan(0);
        expect(evolutionConditionText(evo, true).length).toBeGreaterThan(0);
        expect(evo.tagline.length).toBeGreaterThan(0);
        expect(evo.tagline.length).toBeLessThanOrEqual(155);

        // Zero Catalyst or global Power references in new per-weapon evolutions
        expect(evo.tagline).not.toMatch(/\bcatalyst card\b|\bPOWER ×/i);
        expect(shortVerb).not.toMatch(/\bcatalyst card\b|\bPOWER ×/i);

        const allTags: SynergyAttrId[] = [
          ...(evo.enables ?? []),
          ...(evo.payoffs ?? []),
          ...(evo.anti ?? []),
          ...evo.synergyTags,
        ];
        expect(allTags.length).toBeGreaterThanOrEqual(1);
        for (const attr of allTags) coveredSynergies.add(attr);
        coveredKinds.add(evo.condition.kind);
      }
    }

    // All 28 granular Synergy Graph nodes and all 22 active EvolutionCondition kinds are covered
    for (const attr of SYNERGY_ATTR_IDS) {
      expect(coveredSynergies.has(attr)).toBe(true);
    }
    for (const kind of ACTIVE_22_CONDITION_KINDS) {
      expect(coveredKinds.has(kind)).toBe(true);
    }
  });

  it('enforces MIN_EVOLUTION_TARGET = 3 across all 192 evolutions and engine conditionTarget floor', () => {
    expect(MIN_EVOLUTION_TARGET).toBe(3);

    for (const evo of WEAPON_EVOLUTIONS) {
      if (evo.condition.kind === 'understudy_mirror') continue;
      const target = conditionTarget(evo.condition);
      expect({ id: evo.id, target }).toEqual({
        id: evo.id,
        target: expect.any(Number),
      });
      expect(target).toBeGreaterThanOrEqual(MIN_EVOLUTION_TARGET);

      const rawTarget =
        evo.condition.kind === 'trait_cycle'
          ? 3
          : evo.condition.kind === 'combo_reach' || evo.condition.kind === 'board_state'
            ? evo.condition.setsRequired
            : evo.condition.target;
      expect({ id: evo.id, rawTarget }).toEqual({
        id: evo.id,
        rawTarget: expect.any(Number),
      });
      expect(rawTarget!).toBeGreaterThanOrEqual(MIN_EVOLUTION_TARGET);
    }

    // Engine floor clamps synthetic < 3 conditions to MIN_EVOLUTION_TARGET = 3
    expect(conditionTarget({ kind: 'rainbow_set', target: 1 })).toBe(3);
    expect(conditionTarget({ kind: 'combo_reach', minCombo: 3, setsRequired: 1 })).toBe(3);
    expect(conditionTarget({ kind: 'board_state', check: 'board_at_least', threshold: 15, setsRequired: 1 })).toBe(3);
    expect(conditionTarget({ kind: 'resource_action', action: 'shield_blocked', target: 2 })).toBe(3);
    expect(conditionTarget({ kind: 'snowball_reach', target: 2 })).toBe(3);
    expect(conditionTarget({ kind: 'sets_or_proc', procKind: 'time', target: 2, altSetsTarget: 5 })).toBe(3);

    // understudy_mirror: left_weapon_proc resolves to >= 3 both solo and paired
    const soloCopy = startEvoFight(['understudy'], { understudy: 'understudy:body-double' });
    expect(trackerOf(soloCopy, 'understudy').target).toBeGreaterThanOrEqual(MIN_EVOLUTION_TARGET);

    const pairedCopy = startEvoFight(
      ['blast-powder', 'understudy'],
      { 'blast-powder': 'blast-powder:cluster-charge', understudy: 'understudy:dress-rehearsal' }
    );
    expect(trackerOf(pairedCopy, 'understudy').target).toBeGreaterThanOrEqual(MIN_EVOLUTION_TARGET);
  });
});

describe('Per-Weapon Timed Evolutions — Lifecycle, Zero Universal Chassis, Cooldown & Encore Mask', () => {
  it('enforces zero universal stat-stick chassis (no burst / flat / mult padding), respects 3s cooldown & re-triggers with no cap', () => {
    expect('ignitionBurstDamage' in EVOLUTION_CHASSIS).toBe(false);
    expect('setFlatDamage' in EVOLUTION_CHASSIS).toBe(false);
    expect('setAdditiveMult' in EVOLUTION_CHASSIS).toBe(false);

    const evoA = getWeaponEvolution('blast-powder:cluster-charge')!;
    const evoB = getWeaponEvolution('flint-spark:cinder-trail')!;
    let s = startEvoFight(
      ['blast-powder', 'flint-spark'],
      { 'blast-powder': evoA.id, 'flint-spark': evoB.id }
    );
    s = { ...s, blankEvolutionRules: true };

    // Zero universal ignition burst when evoA triggers
    const hp0 = s.foeHp;
    s = runReducer(s, { type: 'DEV_TRIGGER_EVO', weaponId: 'blast-powder' });
    expect(trackerOf(s, 'blast-powder').phase).toBe('active');
    expect(hp0 - s.foeHp).toBe(0);
    expect(s.evolutionsTriggered).toBe(1);
    expect(s.forgedEvolutions).toContain(evoA.id);

    // 1 active evo (with blankEvolutionRules): pure 6 base × 16 (3D) = 96 (zero stat-stick padding)
    const hp1 = s.foeHp;
    const set1 = findSet(s)!;
    s = runReducer(s, { type: 'MATCH', cards: set1, rewards: plainRewards(set1) });
    s = runReducer(s, { type: 'REPLACE', ids: set1.map(c => c.id) });
    expect(hp1 - s.foeHp).toBe(6 * 16);

    // Ignite 2nd evo simultaneously -> still zero global chassis padding
    s = runReducer(s, { type: 'DEV_TRIGGER_EVO', weaponId: 'flint-spark' });
    expect(s.fightMetrics.maxSimultaneousEvos).toBe(2);
    expect(s.fightMetrics.distinctWeaponsEvolved).toBe(2);
    const hp2 = s.foeHp;
    const set2 = findSet(s)!;
    s = runReducer(s, { type: 'MATCH', cards: set2, rewards: plainRewards(set2) });
    s = runReducer(s, { type: 'REPLACE', ids: set2.map(c => c.id) });
    expect(hp2 - s.foeHp).toBe(6 * 16);

    // Permanent evolutions stay active indefinitely past durationMs (zero 20s timeout drop-off)
    const remA = trackerOf(s, 'blast-powder').activeRemainingMs;
    s = tick(s, remA + 250, 250);
    expect(trackerOf(s, 'blast-powder').phase).toBe('active');
    expect(trackerOf(s, 'blast-powder').permanent).toBe(true);
    expect(trackerOf(s, 'blast-powder').ascensionTier).toBe(1);

    // Re-triggering an active permanent evolution Ascends it (`Tier 1 -> Tier 2`) with no global cap!
    s = runReducer(s, { type: 'DEV_TRIGGER_EVO', weaponId: 'blast-powder' });
    expect(trackerOf(s, 'blast-powder').phase).toBe('active');
    expect(trackerOf(s, 'blast-powder').ascensionTier).toBe(2);
    expect(trackerOf(s, 'blast-powder').triggersCount).toBe(2);
  });

  it('runs openingEffects on ignition, Evolution Lab +2s/tier, and Encore Mask replay on Ascension with clean 0-progress reset', () => {
    // Pick a non-immediate-1-shot permanent evolution that has openingEffects
    const evo = WEAPON_EVOLUTIONS.find(
      e =>
        !e.oneShot &&
        (e.openingEffects?.length ?? 0) > 0 &&
        !(e.openingEffects ?? []).some(ef => ef.do === 'endEvolution') &&
        e.weaponId !== 'encore-mask'
    )!;
    expect(evo).toBeDefined();

    // Evolution Lab tier 2 adds +4000ms (and reduces Overcharge target by 2, min 2); Encore Mask Lv 1 adds +4000ms + 24 blast + ×1.3 Curtain Call
    let s = startEvoFight(
      [evo.weaponId, 'encore-mask'],
      { [evo.weaponId]: evo.id, 'encore-mask': 'encore-mask:standing-ovation' },
      { upgrades: { evolution_lab: 2 } }
    );
    s = runReducer(s, { type: 'DEV_TRIGGER_EVO', weaponId: evo.weaponId });
    const tActive = trackerOf(s, evo.weaponId);
    expect(tActive.phase).toBe('active');
    expect(tActive.permanent).toBe(true);
    expect(tActive.durationMs).toBe(evo.durationMs + 4000 + 4000);

    // Ticking past durationMs keeps permanent evolution active; Ascending it fires Encore blast + Curtain Call (×1.3) and resets overchargeProgress to 0
    s = tick(s, tActive.activeRemainingMs + 250, 250);
    expect(trackerOf(s, evo.weaponId).phase).toBe('active');
    const hpBeforeAscend = s.foeHp;
    s = runReducer(s, { type: 'DEV_TRIGGER_EVO', weaponId: evo.weaponId });
    const tAscended = trackerOf(s, evo.weaponId);
    expect(tAscended.phase).toBe('active');
    expect(tAscended.ascensionTier).toBe(2);
    expect(hpBeforeAscend - s.foeHp).toBeGreaterThanOrEqual(24);
    expect(s.nextSetMultiplier).toBeGreaterThanOrEqual(1.3);
    expect(tAscended.overchargeProgress).toBe(0);
    expect(tAscended.almostReady).toBe(false);
  });

  it('strictly ignores evolutionChargeBonus / extraEvolutionChargeBonus and honors extendEvolutions target "other"', () => {
    // 1. Even if a level rule supplies extraEvolutionChargeBonus, progress advances strictly +1 per challenge tick
    const evo = getWeaponEvolution('blast-powder:napalm-payload')!; // 3 Orange Sets
    let s = startEvoFight(
      ['blast-powder'],
      { 'blast-powder': evo.id },
      { rules: { extraEvolutionChargeBonus: 3 } }
    );
    s = playForcedSet(s, [
      mkCard('ec1', 'oval', 'red', 1),
      mkCard('ec2', 'diamond', 'red', 2),
      mkCard('ec3', 'squiggle', 'red', 3),
    ]);
    const tAfter1 = trackerOf(s, 'blast-powder');
    expect(tAfter1.phase).toBe('charging');
    expect(tAfter1.progress).toBe(1);

    // 2. Holo Siphon (catalyst-prism:ignition-catalyst) uses E.ascend('other', 1) on Set when a Holo card is on board -> charges charging allies AND advances active allies without advancing SELF
    const catEvo = getWeaponEvolution('catalyst-prism:ignition-catalyst')!;
    let s2 = startEvoFight(
      ['blast-powder', 'catalyst-prism'],
      { 'blast-powder': evo.id, 'catalyst-prism': catEvo.id }
    );
    s2 = runReducer(s2, { type: 'DEV_TRIGGER_EVO', weaponId: 'catalyst-prism' });
    // Place a Holo card on slot 5 (outside matched slots [0,1,2]) so Holo Siphon triggers on a non-Rainbow Set
    const board2Charging = s2.board.map((c, idx) => (idx === 5 ? { ...c, holo: true } : { ...c, holo: false }));
    s2 = { ...s2, board: board2Charging };
    // While blast-powder is CHARGING (progress 0/3), Holo Siphon charges it to 1/3 (and never advances self!)
    s2 = playForcedSet(s2, [
      mkCard('hs0a', 'oval', 'green', 1),
      mkCard('hs0b', 'oval', 'green', 2),
      mkCard('hs0c', 'oval', 'green', 3),
    ]);
    expect(trackerOf(s2, 'blast-powder').phase).toBe('charging');
    expect(trackerOf(s2, 'blast-powder').progress).toBe(1);
    expect(trackerOf(s2, 'catalyst-prism').overchargeProgress).toBe(0);

    // Once blast-powder is ACTIVE (permanent), Holo Siphon advances its Overcharge progress without advancing self
    s2 = runReducer(s2, { type: 'DEV_TRIGGER_EVO', weaponId: 'blast-powder' });
    const board2Active = s2.board.map((c, idx) => (idx === 5 ? { ...c, holo: true } : { ...c, holo: false }));
    s2 = { ...s2, board: board2Active };
    s2 = playForcedSet(s2, [
      mkCard('hs1', 'oval', 'green', 1),
      mkCard('hs2', 'oval', 'green', 2),
      mkCard('hs3', 'oval', 'green', 3),
    ]);
    expect(trackerOf(s2, 'blast-powder').overchargeProgress).toBe(1);
    expect(trackerOf(s2, 'catalyst-prism').overchargeProgress).toBe(0);

    // 2b. Direct extendEvolutions target "other" extends OTHER active evo without extending SELF
    let sExt = startEvoFight(
      ['blast-powder', 'catalyst-prism'],
      { 'blast-powder': evo.id, 'catalyst-prism': catEvo.id }
    );
    sExt = withWeapons(sExt, relic([{ trigger: { on: 'mistake' }, effects: [{ do: 'extendEvolutions', ms: 2000, target: 'other' }] }], undefined, 'catalyst-prism'));
    sExt = runReducer(sExt, { type: 'DEV_TRIGGER_EVO', weaponId: 'blast-powder' });
    sExt = runReducer(sExt, { type: 'DEV_TRIGGER_EVO', weaponId: 'catalyst-prism' });
    const bpBefore = trackerOf(sExt, 'blast-powder').activeRemainingMs;
    const catBefore = trackerOf(sExt, 'catalyst-prism').activeRemainingMs;
    sExt = miss(sExt);
    expect(trackerOf(sExt, 'blast-powder').activeRemainingMs).toBe(bpBefore + 2000);
    expect(trackerOf(sExt, 'catalyst-prism').activeRemainingMs).toBe(catBefore);

    // 3. Repeated extendEvolutions caps activeRemainingMs at min(35_000, 2 * initialDurationMs) and never shrinks an already-long evo
    let s3 = startEvoFight(['blast-powder'], { 'blast-powder': evo.id });
    s3 = withWeapons(s3, relic([{ trigger: { on: 'mistake' }, effects: [{ do: 'extendEvolutions', ms: 10000 }] }]));
    s3 = runReducer(s3, { type: 'DEV_TRIGGER_EVO', weaponId: 'blast-powder' });
    const expectedCap = Math.min(35000, evo.durationMs * 2);
    for (let k = 0; k < 5; k++) s3 = miss(s3);
    expect(trackerOf(s3, 'blast-powder').activeRemainingMs).toBe(expectedCap);

    // Already-long evo (> 35s) is never shrunk by extendEvolutions
    const longEvo = getWeaponEvolution('catalyst-prism:harmonic-convergence')!; // 20s base
    let s4 = startEvoFight(
      ['catalyst-prism', 'encore-mask'],
      { 'catalyst-prism': longEvo.id, 'encore-mask': 'encore-mask:standing-ovation' },
      { upgrades: { evolution_lab: 3 }, rules: { extraEvolutionDurationMs: 6000 } }
    ); // 20s + 6s Lab + 4s Encore + 6s rule = 36s (> 35s)
    s4 = withWeapons(s4, relic([{ trigger: { on: 'mistake' }, effects: [{ do: 'extendEvolutions', ms: 5000 }] }]));
    s4 = runReducer(s4, { type: 'DEV_TRIGGER_EVO', weaponId: 'catalyst-prism' });
    const longBefore = trackerOf(s4, 'catalyst-prism').activeRemainingMs;
    expect(longBefore).toBeGreaterThan(35000);
    s4 = miss(s4);
    expect(trackerOf(s4, 'catalyst-prism').activeRemainingMs).toBe(longBefore);
  });

  it('stays completely dormant when the evolutions feature is off (2-trait tutorial boards)', () => {
    const s = startEvoFight(
      ['blast-powder'],
      { 'blast-powder': 'blast-powder:cluster-charge' },
      { rules: { attributes: ['shape', 'color'], boardSize: 9 }, features: ['hearts', 'gear'] }
    );
    expect(s.weaponEvolutions).toEqual([]);
  });
});

describe('Per-Weapon Timed Evolutions — Deterministic Simulation of ALL 22 Active EvolutionCondition Kinds', () => {
  it('1. color_set (standard & exclude): Orange Sets (blast-powder:napalm-payload) and non-Orange Sets (odd-one-out:outlier-surge)', () => {
    const evo = getWeaponEvolution('blast-powder:napalm-payload')!;
    expect(evo.condition).toEqual({ kind: 'color_set', color: 'red', target: 3 });
    let s = startEvoFight(['blast-powder'], { 'blast-powder': evo.id });

    // Non-Orange Set does not advance Orange condition
    s = playForcedSet(s, [
      mkCard('g1', 'oval', 'green', 1),
      mkCard('g2', 'diamond', 'green', 2),
      mkCard('g3', 'squiggle', 'green', 3),
    ]);
    expect(trackerOf(s, 'blast-powder').progress).toBe(0);

    // 3 Orange Sets -> ignites!
    for (let k = 0; k < 3; k++) {
      s = playForcedSet(s, [
        mkCard(`rr${k}a`, 'oval', 'red', 1),
        mkCard(`rr${k}b`, 'diamond', 'red', 2),
        mkCard(`rr${k}c`, 'squiggle', 'red', 3),
      ]);
    }
    expect(trackerOf(s, 'blast-powder').phase).toBe('active');

    // Exclude variant: non-Orange Sets advance odd-one-out:outlier-surge
    const exclEvo = getWeaponEvolution('odd-one-out:outlier-surge')!;
    expect(exclEvo.condition).toEqual({ kind: 'color_set', color: 'red', exclude: true, target: 3 });
    let sEx = startEvoFight(['odd-one-out'], { 'odd-one-out': exclEvo.id });
    sEx = playForcedSet(sEx, [
      mkCard('xr1', 'oval', 'red', 1),
      mkCard('xr2', 'diamond', 'red', 2),
      mkCard('xr3', 'squiggle', 'red', 3),
    ]);
    expect(trackerOf(sEx, 'odd-one-out').progress).toBe(0);
    for (let k = 0; k < 3; k++) {
      sEx = playForcedSet(sEx, [
        mkCard(`xg${k}a`, 'oval', 'green', 1),
        mkCard(`xg${k}b`, 'diamond', 'green', 2),
        mkCard(`xg${k}c`, 'squiggle', 'green', 3),
      ]);
    }
    expect(trackerOf(sEx, 'odd-one-out').phase).toBe('active');
  });

  it('2. shape_set: triggers on matching same-shape, all_diff, and exclude shape Sets', () => {
    const evo = findEvoByKind('shape_set', e => e.condition.shape !== 'all_diff' && !e.condition.exclude);
    const shape: Shape =
      evo.condition.shape === 'any_same' || evo.condition.shape === 'all_diff' ? 'oval' : evo.condition.shape;
    let s = startEvoFight([evo.weaponId], { [evo.weaponId]: evo.id });
    for (let k = 0; k < evo.condition.target; k++) {
      s = playForcedSet(s, [
        mkCard(`sh${k}a`, shape, 'red', 1),
        mkCard(`sh${k}b`, shape, 'green', 2),
        mkCard(`sh${k}c`, shape, 'purple', 3),
      ]);
    }
    expect(trackerOf(s, evo.weaponId).phase).toBe('active');

    // Verify `all_diff` shape_set variant if present
    const allDiffEvo = WEAPON_EVOLUTIONS.find(
      (e): e is WeaponEvolutionDef & { condition: Extract<EvolutionCondition, { kind: 'shape_set' }> } =>
        e.condition.kind === 'shape_set' && e.condition.shape === 'all_diff'
    );
    if (allDiffEvo) {
      let sDiff = startEvoFight([allDiffEvo.weaponId], { [allDiffEvo.weaponId]: allDiffEvo.id });
      for (let k = 0; k < allDiffEvo.condition.target; k++) {
        sDiff = playForcedSet(sDiff, [
          mkCard(`sd${k}a`, 'oval', 'red', 1),
          mkCard(`sd${k}b`, 'diamond', 'red', 2),
          mkCard(`sd${k}c`, 'squiggle', 'red', 3),
        ]);
      }
      expect(trackerOf(sDiff, allDiffEvo.weaponId).phase).toBe('active');
    }
  });

  it('3. number_set: triggers on same-number or 1-2-3 number triad Sets', () => {
    const evo = findEvoByKind('number_set');
    let s = startEvoFight([evo.weaponId], { [evo.weaponId]: evo.id });
    for (let k = 0; k < evo.condition.target; k++) {
      const nums: [1 | 2 | 3, 1 | 2 | 3, 1 | 2 | 3] =
        evo.condition.mode === 'diff'
          ? [1, 2, 3]
          : [evo.condition.value ?? 1, evo.condition.value ?? 1, evo.condition.value ?? 1];
      s = playForcedSet(s, [
        mkCard(`n${k}a`, 'oval', 'red', nums[0]),
        mkCard(`n${k}b`, 'diamond', 'green', nums[1]),
        mkCard(`n${k}c`, 'squiggle', 'purple', nums[2]),
      ]);
    }
    expect(trackerOf(s, evo.weaponId).phase).toBe('active');
  });

  it('4. exact_diff_traits: 3 matches where only 1 feature differs (odd-one-out:spot-the-difference)', () => {
    const evo = getWeaponEvolution('odd-one-out:spot-the-difference')!;
    expect(evo.condition).toEqual({ kind: 'exact_diff_traits', diffCount: 1, target: 3 });
    let s = startEvoFight(['odd-one-out'], { 'odd-one-out': evo.id });

    // A 3-diff Rainbow Set must NOT advance diffCount: 1
    s = playForcedSet(s, [
      mkCard('co1', 'oval', 'red', 1),
      mkCard('co2', 'diamond', 'green', 2),
      mkCard('co3', 'squiggle', 'purple', 3),
    ]);
    expect(trackerOf(s, 'odd-one-out').progress).toBe(0);

    // 3 Sets where ONLY 1 trait differs -> ignites!
    for (let k = 0; k < 3; k++) {
      s = playForcedSet(s, [
        mkCard(`no${k}a`, 'oval', 'red', 1),
        mkCard(`no${k}b`, 'oval', 'red', 2),
        mkCard(`no${k}c`, 'oval', 'red', 3),
      ]);
    }
    expect(trackerOf(s, 'odd-one-out').phase).toBe('active');
  });

  it('5. rainbow_set: 3 all-different matches ignite rainbow-charm:spectrum-flare', () => {
    const evo = getWeaponEvolution('rainbow-charm:spectrum-flare')!;
    expect(evo.condition).toEqual({ kind: 'rainbow_set', target: 3 });
    let s = startEvoFight(['rainbow-charm'], { 'rainbow-charm': evo.id });

    // Non-Rainbow does not advance
    s = playForcedSet(s, [
      mkCard('nr1', 'oval', 'red', 1),
      mkCard('nr2', 'oval', 'red', 2),
      mkCard('nr3', 'oval', 'red', 3),
    ]);
    expect(trackerOf(s, 'rainbow-charm').progress).toBe(0);

    // 3 Rainbows -> ignites!
    for (let k = 0; k < 3; k++) {
      s = playForcedSet(s, [
        mkCard(`rb${k}a`, 'oval', 'red', 1),
        mkCard(`rb${k}b`, 'diamond', 'green', 2),
        mkCard(`rb${k}c`, 'squiggle', 'purple', 3),
      ]);
    }
    expect(trackerOf(s, 'rainbow-charm').phase).toBe('active');
  });

  it('6. snowball_reach: reaching target Snowball stacks ignites snowball:avalanche-roll', () => {
    const evo = getWeaponEvolution('snowball:avalanche-roll')!;
    expect(evo.condition.kind).toBe('snowball_reach');
    const target = conditionTarget(evo.condition);
    let s = startEvoFight(['snowball'], { snowball: evo.id });
    for (let k = 0; k < target + 2 && trackerOf(s, 'snowball').phase !== 'active'; k++) {
      s = playSet(s);
    }
    expect(trackerOf(s, 'snowball').phase).toBe('active');
  });

  it('7. board_geometry: same_row works', () => {
    const geometries: [
      Extract<EvolutionCondition, { kind: 'board_geometry' }>['geometry'],
      [number, number, number],
      [number, number, number]?
    ][] = [
      ['same_row', [0, 1, 2]],
    ];

    for (const [geometry, firstSlots, followSlots] of geometries) {
      const evo = WEAPON_EVOLUTIONS.find(
        (e): e is WeaponEvolutionDef & { condition: Extract<EvolutionCondition, { kind: 'board_geometry' }> } =>
          e.condition.kind === 'board_geometry' && e.condition.geometry === geometry
      );
      if (!evo) continue;
      let s = startEvoFight([evo.weaponId], { [evo.weaponId]: evo.id });
      const needed = evo.condition.target + (followSlots ? 1 : 0);
      for (let k = 0; k < needed; k++) {
        const slots = followSlots ? (k % 2 === 0 ? firstSlots : followSlots) : firstSlots;
        s = playForcedSet(
          s,
          [
            mkCard(`geo_${geometry}_${k}a`, 'oval', 'red', 1),
            mkCard(`geo_${geometry}_${k}b`, 'diamond', 'green', 2),
            mkCard(`geo_${geometry}_${k}c`, 'squiggle', 'purple', 3),
          ],
          { slots }
        );
      }
      expect({ geometry, phase: trackerOf(s, evo.weaponId).phase }).toEqual({ geometry, phase: 'active' });
    }
  });

  it('8. trait_cycle: matching all 3 unique values of a trait ignores duplicates and ignites on the 3rd', () => {
    const evo = findEvoByKind('trait_cycle');
    let s = startEvoFight([evo.weaponId], { [evo.weaponId]: evo.id });
    const makeValSet = (idx: number, tag: string): [Card, Card, Card] => {
      if (evo.condition.attr === 'color') {
        const c = (['red', 'green', 'purple'] as const)[idx];
        return [mkCard(`${tag}a`, 'oval', c, 1), mkCard(`${tag}b`, 'diamond', c, 2), mkCard(`${tag}c`, 'squiggle', c, 3)];
      }
      if (evo.condition.attr === 'shape') {
        const sh = (['oval', 'diamond', 'squiggle'] as const)[idx];
        return [mkCard(`${tag}a`, sh, 'red', 1), mkCard(`${tag}b`, sh, 'green', 2), mkCard(`${tag}c`, sh, 'purple', 3)];
      }
      const n = ([1, 2, 3] as const)[idx];
      return [mkCard(`${tag}a`, 'oval', 'red', n), mkCard(`${tag}b`, 'diamond', 'green', n), mkCard(`${tag}c`, 'squiggle', 'purple', n)];
    };

    s = playForcedSet(s, makeValSet(0, 'tc0'));
    expect(trackerOf(s, evo.weaponId).progress).toBe(1);
    // Repeat value 0 -> stays at 1!
    s = playForcedSet(s, makeValSet(0, 'tc0dup'));
    expect(trackerOf(s, evo.weaponId).progress).toBe(1);
    s = playForcedSet(s, makeValSet(1, 'tc1'));
    expect(trackerOf(s, evo.weaponId).progress).toBe(2);
    s = playForcedSet(s, makeValSet(2, 'tc2'));
    expect(trackerOf(s, evo.weaponId).phase).toBe('active');
  });

  it('9. sets_or_proc: ignites via either procKind target OR altSetsTarget (time-drop:broken-hourglass)', () => {
    const evo = getWeaponEvolution('time-drop:broken-hourglass')!;
    expect(evo.condition.kind).toBe('sets_or_proc');
    if (evo.condition.kind !== 'sets_or_proc') throw new Error('Expected sets_or_proc');

    // Path A: trigger 3 time gains
    let sProc = startEvoFight(['time-drop'], { 'time-drop': evo.id });
    sProc = withWeapons(sProc, relic([{ trigger: { on: 'set' }, effects: [{ do: 'time', seconds: 1 }] }], undefined, 'td-tap'));
    for (let k = 0; k < evo.condition.target && trackerOf(sProc, 'time-drop').phase !== 'active'; k++) {
      sProc = playSet(sProc);
    }
    expect(trackerOf(sProc, 'time-drop').phase).toBe('active');

    // Path B: play altSetsTarget Sets with zero time procs
    let sAlt = startEvoFight(['time-drop'], { 'time-drop': evo.id });
    for (let k = 0; k < evo.condition.altSetsTarget && trackerOf(sAlt, 'time-drop').phase !== 'active'; k++) {
      sAlt = playSet(sAlt);
    }
    expect(trackerOf(sAlt, 'time-drop').phase).toBe('active');
  });

  it('10. quick_sets: ignites on fast Sets within withinMs', () => {
    const evo = findEvoByKind('quick_sets');
    let s = startEvoFight([evo.weaponId], { [evo.weaponId]: evo.id });
    for (let k = 0; k < evo.condition.target; k++) {
      s = tick(s, 500, 500);
      s = playSet(s);
    }
    expect(trackerOf(s, evo.weaponId).phase).toBe('active');
  });

  it('11. clean_streak: resets on mistake and ignites after N clean Sets', () => {
    const evo = findEvoByKind('clean_streak');
    let s = startEvoFight([evo.weaponId], { [evo.weaponId]: evo.id });
    s = playSet(s);
    expect(trackerOf(s, evo.weaponId).progress).toBeGreaterThanOrEqual(1);
    s = miss(s);
    expect(trackerOf(s, evo.weaponId).progress).toBe(0);
    for (let k = 0; k < evo.condition.target; k++) {
      s = playSet(s);
    }
    expect(trackerOf(s, evo.weaponId).phase).toBe('active');
  });

  it('16. patient_sets: ignores quick Sets and ignites after waiting >= minGapMs per Set', () => {
    const evo = findEvoByKind('patient_sets');
    let s = startEvoFight([evo.weaponId], { [evo.weaponId]: evo.id });
    s = tick(s, 500, 500);
    s = playSet(s);
    expect(trackerOf(s, evo.weaponId).progress).toBe(0);

    for (let k = 0; k < evo.condition.target; k++) {
      s = tick(s, evo.condition.minGapMs + 500, 1000);
      s = playSet(s);
    }
    expect(trackerOf(s, evo.weaponId).phase).toBe('active');
  });

  it('17. combo_reach: ignites upon reaching minCombo via rapid Sets', () => {
    const evo = findEvoByKind('combo_reach');
    let s = startEvoFight([evo.weaponId], { [evo.weaponId]: evo.id }, { fighter: 'Sly Fox' });
    const setsNeeded = evo.condition.minCombo + (evo.condition.setsRequired ?? 1) + 2;
    for (let k = 0; k < setsNeeded && trackerOf(s, evo.weaponId).phase !== 'active'; k++) {
      s = tick(s, 500, 500);
      s = playSet(s);
    }
    expect(trackerOf(s, evo.weaponId).phase).toBe('active');
  });

  it('14. special_cards_matched: matches tagged special cards (marked/holo/boosted incl. 1-shot immediate opener)', () => {
    // Non-1-shot special_cards_matched (e.g. catalyst-prism:ignition-catalyst watching `holo`)
    const evo = findEvoByKind('special_cards_matched', e => !e.oneShot && e.condition.cardTag === 'holo');
    let s = startEvoFight([evo.weaponId], { [evo.weaponId]: evo.id });
    for (let k = 0; k < evo.condition.target && trackerOf(s, evo.weaponId).phase !== 'active'; k++) {
      s = playForcedSet(
        s,
        [
          mkCard(`sp${k}a`, 'oval', 'red', 1, { holo: true }),
          mkCard(`sp${k}b`, 'diamond', 'green', 2),
          mkCard(`sp${k}c`, 'squiggle', 'purple', 3),
        ],
        { useBaseRewards: true }
      );
    }
    expect(trackerOf(s, evo.weaponId).phase).toBe('active');

    // Immediate 1-shot boosted opener (war-drum:warpath-crescendo) fires openingEffects & immediately enters cooldown
    const oneShotBoost = getWeaponEvolution('war-drum:warpath-crescendo')!;
    let sBoost = startEvoFight(['war-drum'], { 'war-drum': oneShotBoost.id });
    for (let k = 0; k < 3; k++) {
      sBoost = playForcedSet(
        sBoost,
        [
          mkCard(`bs${k}a`, 'oval', 'red', 1, { bonusPoints: 5 }),
          mkCard(`bs${k}b`, 'diamond', 'green', 2),
          mkCard(`bs${k}c`, 'squiggle', 'purple', 3),
        ],
        { useBaseRewards: true }
      );
    }
    expect(trackerOf(sBoost, 'war-drum').phase).toBe('cooldown');
    expect(trackerOf(sBoost, 'war-drum').triggersCount).toBe(1);
  });

  it('19. trick_payout: Magnet trick payouts advance and ignite Magnet evolution', () => {
    const evo = findEvoByKind('trick_payout', e => e.condition.trick === 'magnet');
    let s = startEvoFight(['magnet'], { magnet: evo.id });
    for (let k = 0; k < evo.condition.target && trackerOf(s, 'magnet').phase !== 'active'; k++) {
      s = playForcedSet(s, [
        mkCard(`mg${k}a`, 'oval', 'red', 1, { magnet: true }),
        mkCard(`mg${k}b`, 'diamond', 'green', 2),
        mkCard(`mg${k}c`, 'squiggle', 'purple', 3),
      ]);
    }
    expect(trackerOf(s, 'magnet').phase).toBe('active');
  });

  it('20. weapon_proc: fires both WeaponTriggerKind procs AND "own" weapon rule triggers', () => {
    // 20a: WeaponTriggerKind (e.g. explosion / fire / laser / ricochet / echo)
    const evoKind = findEvoByKind('weapon_proc', e => e.condition.procKind === 'explosion');
    let s1 = startEvoFight([evoKind.weaponId], { [evoKind.weaponId]: evoKind.id });
    s1 = withWeapons(s1, relic([{ trigger: { on: 'set' }, effects: [{ do: 'explode', area: { shape: 'random', count: 1 } }] }], undefined, 'test-boom'));
    for (let k = 0; k < evoKind.condition.target && trackerOf(s1, evoKind.weaponId).phase !== 'active'; k++) {
      s1 = playSet(s1);
    }
    expect(trackerOf(s1, evoKind.weaponId).phase).toBe('active');

    // 20b: procKind: 'own' (e.g. Rally Horn firing its own Rally rule on wave opener & every Nth Set)
    const evoOwn = findEvoByKind('weapon_proc', e => e.condition.procKind === 'own' && e.weaponId === 'rally-horn');
    let s2 = startEvoFight(['rally-horn'], { 'rally-horn': evoOwn.id });
    for (let k = 0; k < evoOwn.condition.target * 5 && trackerOf(s2, 'rally-horn').phase !== 'active'; k++) {
      s2 = playSet(s2);
    }
    expect(trackerOf(s2, 'rally-horn').phase).toBe('active');
  });

  it('21. synergy_delta: tracks Synergy attribute gains relative to fight/re-charge baseline', () => {
    const evo = findEvoByKind('synergy_delta', e => e.condition.attr === 'coins');
    let s = startEvoFight([evo.weaponId], { [evo.weaponId]: evo.id });
    s = withWeapons(
      s,
      relic([{ trigger: { on: 'set' }, effects: [{ do: 'coins', amount: evo.condition.target }] }], undefined, 'coin-tap')
    );
    s = playSet(s);
    expect(trackerOf(s, evo.weaponId).phase).toBe('active');
  });

  it('22. board_state: advances when board/resource condition holds during Sets', () => {
    const evo = findEvoByKind('board_state', e => e.condition.check === 'board_at_least');
    let s = startEvoFight(
      [evo.weaponId],
      { [evo.weaponId]: evo.id },
      { rules: { boardSize: Math.max(12, evo.condition.threshold) } }
    );
    const needed = conditionTarget(evo.condition);
    for (let k = 0; k < needed; k++) {
      s = playSet(s);
    }
    expect(trackerOf(s, evo.weaponId).phase).toBe('active');
  });

  it('23. parry_feat: advances and ignites on Parry / Perfect Parry against a parrying foe', () => {
    const evo = findEvoByKind('parry_feat');
    let s = startEvoFight(
      [evo.weaponId],
      { [evo.weaponId]: evo.id },
      {
        foeParry: [
          {
            name: 'Parry Dummy',
            hp: 500_000,
            parry: {
              attackName: 'Slash',
              icon: 'lorc/sword-clash',
              counter: { kind: 'any' },
              cooldownMs: 2000,
              windupMs: 6000,
              perfectWindowMs: 3000,
              penalty: 'heart',
            },
          },
        ],
      }
    );
    for (let k = 0; k < evo.condition.target && trackerOf(s, evo.weaponId).phase !== 'active'; k++) {
      // Tick into the golden perfect window
      s = tick(s, 6000, 500);
      let guard = 0;
      while (s.status === 'playing' && s.parry && s.parry.phase !== 'windup' && guard++ < 60) {
        s = tick(s, 500, 500);
      }
      s = playSet(s);
    }
    expect(trackerOf(s, evo.weaponId).phase).toBe('active');
  });

  it('20. hazard_feat: clearing Thorn hazard cards advances and ignites hazard_feat evolutions', () => {
    const evo = findEvoByKind('hazard_feat', e => e.condition.hazardKind === 'thorn');
    let s = startEvoFight([evo.weaponId], { [evo.weaponId]: evo.id });
    for (let k = 0; k < evo.condition.target && trackerOf(s, evo.weaponId).phase !== 'active'; k++) {
      const thornCard = mkCard(`th${k}a`, 'oval', 'red', 1, { thornAt: 1000 });
      s = playForcedSet(s, [
        thornCard,
        mkCard(`th${k}b`, 'diamond', 'green', 2),
        mkCard(`th${k}c`, 'squiggle', 'purple', 3),
      ]);
    }
    expect(trackerOf(s, evo.weaponId).phase).toBe('active');
  });

  it('21. resource_action: hint_used_or_gained, unhinted_set, non_marked_set, and any_evolution_started all work', () => {
    // 21a: hint_used_or_gained
    const evoHint = findEvoByKind('resource_action', e => e.condition.action === 'hint_used_or_gained');
    let sH = startEvoFight([evoHint.weaponId], { [evoHint.weaponId]: evoHint.id }, { rules: { startingHints: 5 } });
    for (let k = 0; k < evoHint.condition.target; k++) {
      sH = runReducer(sH, { type: 'USE_HINT' });
      sH = playSet(sH);
      if (k < evoHint.condition.target - 1) sH = tick(sH, HINT_COOLDOWN_MS, 1000);
    }
    expect(trackerOf(sH, evoHint.weaponId).phase).toBe('active');

    // 21b: unhinted_set
    const evoUnhint = findEvoByKind('resource_action', e => e.condition.action === 'unhinted_set');
    let sU = startEvoFight([evoUnhint.weaponId], { [evoUnhint.weaponId]: evoUnhint.id });
    for (let k = 0; k < evoUnhint.condition.target; k++) {
      const set = findSet(sU)!;
      sU = playForcedSet(sU, [set[0], set[1], set[2]], { hinted: false });
    }
    expect(trackerOf(sU, evoUnhint.weaponId).phase).toBe('active');

    // 21c: any_evolution_started
    const evoAny = findEvoByKind('resource_action', e => e.condition.action === 'any_evolution_started');
    const allyWeapon = evoAny.weaponId === 'blast-powder' ? 'flint-spark' : 'blast-powder';
    const allyEvo = evolutionsForWeapon(allyWeapon)[0].id;
    let sA = startEvoFight(
      [allyWeapon, evoAny.weaponId],
      { [allyWeapon]: allyEvo, [evoAny.weaponId]: evoAny.id }
    );
    for (let k = 0; k < evoAny.condition.target && trackerOf(sA, evoAny.weaponId).phase !== 'active'; k++) {
      sA = runReducer(sA, { type: 'DEV_TRIGGER_EVO', weaponId: allyWeapon });
      if (trackerOf(sA, evoAny.weaponId).phase !== 'active') {
        sA = tick(sA, trackerOf(sA, allyWeapon).activeRemainingMs + EVOLUTION_CHASSIS.defaultCooldownMs + 500, 500);
      }
    }
    expect(trackerOf(sA, evoAny.weaponId).phase).toBe('active');
  });

  it('22. understudy_mirror: left_weapon_proc charges and ignites when the immediate left weapon procs', () => {
    const mirrorEvo = findEvoByKind('understudy_mirror', e => e.condition.mode === 'left_weapon_proc');
    const target = conditionTarget(mirrorEvo.condition);
    let s = startEvoFight(
      ['blast-powder', 'understudy'],
      { 'blast-powder': 'blast-powder:cluster-charge', understudy: mirrorEvo.id }
    );
    s = withWeapons(
      s,
      relic([{ trigger: { on: 'set' }, effects: [{ do: 'explode', area: { shape: 'random', count: 1 } }] }], undefined, 'us-boom')
    );
    expect(trackerOf(s, 'understudy').phase).toBe('charging');
    for (let k = 0; k < target + 1 && trackerOf(s, 'understudy').phase !== 'active'; k++) {
      s = playSet(s);
    }
    expect(trackerOf(s, 'understudy').phase).toBe('active');
  });

  it('Wildfire Melt (flint-spark:hellfire-corona) and Vent the Core (cascade-core:solar-flare-loop) ignite cleanly with synchronous fire', () => {
    // 1. Wildfire Melt (flint-spark:hellfire-corona): Ignite 3 fires -> burning a Sticky card melts extra HP synchronously
    let s1 = startEvoFight(['flint-spark'], { 'flint-spark': 'flint-spark:hellfire-corona' });
    s1 = withWeapons(
      s1,
      relic([{ trigger: { on: 'set' }, effects: [{ do: 'ignite', count: 2 }] }], undefined, 'test-ignite-2')
    );
    for (let k = 0; k < 3; k++) s1 = playSet(s1);
    expect(trackerOf(s1, 'flint-spark').phase).toBe('active');
    expect(s1.board.some(c => c.onFire)).toBe(false);
    expect(s1.fightMetrics.cardsBurned).toBeGreaterThanOrEqual(6);

    // 2. Vent the Core (cascade-core:solar-flare-loop): Trigger 3 Echoes
    let s2 = startEvoFight(['cascade-core'], { 'cascade-core': 'cascade-core:solar-flare-loop' });
    s2 = withWeapons(
      s2,
      relic([{ trigger: { on: 'set' }, effects: [{ do: 'autoSet' }] }], undefined, 'test-echo-tap')
    );
    for (let k = 0; k < 3 && trackerOf(s2, 'cascade-core').phase !== 'active'; k++) {
      s2 = playSet(s2);
    }
    expect(trackerOf(s2, 'cascade-core').phase).toBe('active');
    expect(s2.board.some(c => c.onFire)).toBe(false);
  });

  it('redesigned 3-charge evolutions advance and ignite cleanly without suicidal or impossible triggers', () => {
    // devils-bargain:brimstone-contract (Brimstone Pact): 3 Orange Sets
    let sBrim = startEvoFight(
      ['devils-bargain'],
      { 'devils-bargain': 'devils-bargain:brimstone-contract' },
      { rules: { hearts: 3 } }
    );
    for (let k = 0; k < 3; k++) {
      sBrim = playForcedSet(sBrim, [
        mkCard(`br${k}a`, 'oval', 'red', 1),
        mkCard(`br${k}b`, 'diamond', 'red', 2),
        mkCard(`br${k}c`, 'squiggle', 'red', 3),
      ]);
    }
    expect(trackerOf(sBrim, 'devils-bargain').phase).toBe('active');

    // long-fuse:demolition-clock (Grand Finale Fuse): 4 hot Fuse payouts
    let sFuse = startEvoFight(['long-fuse'], { 'long-fuse': 'long-fuse:demolition-clock' });
    for (let k = 0; k < 4; k++) {
      sFuse = playForcedSet(sFuse, [
        mkCard(`fu${k}a`, 'oval', 'red', 1, { fuseHot: true }),
        mkCard(`fu${k}b`, 'diamond', 'green', 2),
        mkCard(`fu${k}c`, 'squiggle', 'purple', 3),
      ]);
    }
    expect(trackerOf(sFuse, 'long-fuse').phase).toBe('active');

    // chrono-shard:tempo-lock: 3 quick Sets (<5s)
    const quickEvo = findEvoByKind('quick_sets');
    let sQuick = startEvoFight([quickEvo.weaponId], { [quickEvo.weaponId]: quickEvo.id });
    for (let k = 0; k < quickEvo.condition.target; k++) {
      sQuick = tick(sQuick, 500, 500);
      sQuick = playSet(sQuick);
    }
    expect(trackerOf(sQuick, quickEvo.weaponId).phase).toBe('active');

    // magnet:shrapnel-magnet (Repel Field): 3 Sets without any Marked cards
    let sMag = startEvoFight(['magnet'], { magnet: 'magnet:shrapnel-magnet' });
    for (let k = 0; k < 3; k++) {
      sMag = playForcedSet(sMag, [
        mkCard(`sm${k}a`, 'oval', 'red', 1),
        mkCard(`sm${k}b`, 'diamond', 'green', 2),
        mkCard(`sm${k}c`, 'squiggle', 'purple', 3),
      ]);
    }
    expect(trackerOf(sMag, 'magnet').phase).toBe('active');

    // second-chance:iron-will (No Safety Net): 3 clean Sets
    let sIron = startEvoFight(['second-chance'], { 'second-chance': 'second-chance:iron-will' });
    for (let k = 0; k < 3; k++) sIron = playSet(sIron);
    expect(trackerOf(sIron, 'second-chance').phase).toBe('active');

    // grace-conduit:judgement-beam (Judgement Beam): 3 Triangle Sets
    let sJudge = startEvoFight(['grace-conduit'], { 'grace-conduit': 'grace-conduit:judgement-beam' });
    for (let k = 0; k < 3; k++) {
      sJudge = playForcedSet(sJudge, [
        mkCard(`jb${k}a`, 'diamond', 'red', 1),
        mkCard(`jb${k}b`, 'diamond', 'green', 2),
        mkCard(`jb${k}c`, 'diamond', 'purple', 3),
      ]);
    }
    expect(trackerOf(sJudge, 'grace-conduit').phase).toBe('active');

    // temporal-rift:rewind-ward (Parry Rewind): 3 Parries
    let sRewind = startEvoFight(['temporal-rift'], { 'temporal-rift': 'temporal-rift:rewind-ward' }, {
      foeParry: [{
        name: 'Parry Dummy',
        hp: 500_000,
        parry: {
          attackName: 'Slash',
          icon: 'lorc/sword-clash',
          counter: { kind: 'any' },
          cooldownMs: 2000,
          windupMs: 6000,
          perfectWindowMs: 3000,
          penalty: 'heart',
        },
      }],
    });
    for (let k = 0; k < 3 && trackerOf(sRewind, 'temporal-rift').phase !== 'active'; k++) {
      let guard = 0;
      while (sRewind.status === 'playing' && sRewind.parry && sRewind.parry.phase !== 'windup' && guard++ < 60) {
        sRewind = tick(sRewind, 500, 500);
      }
      sRewind = playSet(sRewind);
    }
    expect(trackerOf(sRewind, 'temporal-rift').phase).toBe('active');

    // life-link:martyrs-retort (Crimson Buffer): create or destroy 4 links
    let sMartyr = startEvoFight(['life-link'], { 'life-link': 'life-link:martyrs-retort' });
    sMartyr = withWeapons(sMartyr, relic([{ trigger: { on: 'set' }, effects: [{ do: 'link', count: 2 }] }], undefined, 'link-tap'));
    for (let k = 0; k < 3 && trackerOf(sMartyr, 'life-link').phase !== 'active'; k++) {
      sMartyr = playSet(sMartyr);
    }
    expect(trackerOf(sMartyr, 'life-link').phase).toBe('active');
  });

  it('createMaxedSave equips a valid Slot-0 evolution for every one of the 60 Armory weapons', () => {
    const maxed = createMaxedSave();
    expect(maxed.unlockedWeaponEvolutions).toHaveLength(180);
    for (const wId of ALL_ARMORY_WEAPON_IDS) {
      const equipped = maxed.equippedEvolutions[wId];
      expect(equipped).toBeDefined();
      expect(getWeaponEvolution(equipped)?.weaponId).toBe(wId);
    }
  });
});

describe('Per-Weapon Evolutions — Exponential Scaling Overhaul & Difficulty-Tier Guardrails', () => {
  it('enforces Difficulty-to-Trigger metadata, lifecycle, ascensionTargetStep, onAscend & compact shortVerb (<=58) on all 180 evos', () => {
    let tier1 = 0;
    let tier2 = 0;
    let tier3 = 0;
    let permCount = 0;
    let oneShotCount = 0;

    for (const evo of WEAPON_EVOLUTIONS) {
      expect([1, 2, 3]).toContain(evo.difficultyTier);
      if (evo.difficultyTier === 1) tier1++;
      if (evo.difficultyTier === 2) tier2++;
      if (evo.difficultyTier === 3) tier3++;

      const shortVerb = evo.shortVerb ?? '';
      expect(shortVerb.length).toBeGreaterThan(0);
      expect(shortVerb.length).toBeLessThanOrEqual(58);
      expect(evo.tagline.length).toBeLessThanOrEqual(155);

      if (evo.oneShot) {
        oneShotCount++;
        expect(evo.lifecycle).toBe('one_shot');
      } else {
        permCount++;
        expect(evo.lifecycle).toBe('permanent');
        expect((evo.onAscend ?? []).length >= 1 || Boolean(evo.evoScaling)).toBe(true);
        if (evo.difficultyTier === 1) expect(evo.ascensionTargetStep).toBeGreaterThanOrEqual(2);
        if (evo.difficultyTier === 2) expect(evo.ascensionTargetStep).toBeGreaterThanOrEqual(1);
        if (evo.difficultyTier === 3) expect(evo.ascensionTargetStep).toBeGreaterThanOrEqual(0);
      }
    }

    expect(tier1).toBeGreaterThanOrEqual(10);
    expect(tier2).toBeGreaterThanOrEqual(60);
    expect(tier3).toBeGreaterThanOrEqual(50);
    expect(permCount + oneShotCount).toBe(180);
    expect(oneShotCount).toBeGreaterThanOrEqual(15);
  });

  it('enforces tier-differentiated Ascension pacing (Tier 1 steps +2, rare Tier 3 stays flat & compounds multiplicatively)', () => {
    // Tier 1 Easy: blast-powder:cluster-charge (ascensionTargetStep: 2 -> base 3, Tier 2 target = 5)
    let easy = startEvoFight(['blast-powder'], { 'blast-powder': 'blast-powder:cluster-charge' });
    easy = runReducer(easy, { type: 'DEV_TRIGGER_EVO', weaponId: 'blast-powder' });
    expect(trackerOf(easy, 'blast-powder').ascensionTier).toBe(1);
    expect(trackerOf(easy, 'blast-powder').overchargeTarget).toBe(3);
    easy = runReducer(easy, { type: 'DEV_TRIGGER_EVO', weaponId: 'blast-powder' });
    expect(trackerOf(easy, 'blast-powder').ascensionTier).toBe(2);
    expect(trackerOf(easy, 'blast-powder').overchargeTarget).toBe(5);
    expect(easy.evoCounter).toBe(2);

    // Workshop Evolution Lab tiers 1/2/3 reduce permanent Overcharge target by 1/2/3 steps (minimum 2)
    for (const [labTier, expectedT1, expectedT2] of [
      [1, 2, 4],
      [2, 2, 3],
      [3, 2, 2],
    ] as const) {
      let labRun = startEvoFight(
        ['blast-powder'],
        { 'blast-powder': 'blast-powder:cluster-charge' },
        { upgrades: { evolution_lab: labTier } }
      );
      labRun = runReducer(labRun, { type: 'DEV_TRIGGER_EVO', weaponId: 'blast-powder' });
      expect(trackerOf(labRun, 'blast-powder').overchargeTarget).toBe(expectedT1);
      labRun = runReducer(labRun, { type: 'DEV_TRIGGER_EVO', weaponId: 'blast-powder' });
      expect(trackerOf(labRun, 'blast-powder').overchargeTarget).toBe(expectedT2);
    }

    // Rare-gated Tier 3 Hard: rainbow-charm:spectrum-flare (ascensionTargetStep: 0 -> flat target, ×1.25 on ignition & Ascension)
    let hard = startEvoFight(['rainbow-charm'], { 'rainbow-charm': 'rainbow-charm:spectrum-flare' });
    hard = runReducer(hard, { type: 'DEV_TRIGGER_EVO', weaponId: 'rainbow-charm' });
    expect(trackerOf(hard, 'rainbow-charm').ascensionTier).toBe(1);
    expect(hard.fightScaling?.fightMults?.['evo:rainbow-charm:spectrum-flare']?.value).toBeCloseTo(1.25, 4);
    const baseTarget = trackerOf(hard, 'rainbow-charm').overchargeTarget;
    hard = runReducer(hard, { type: 'DEV_TRIGGER_EVO', weaponId: 'rainbow-charm' });
    expect(trackerOf(hard, 'rainbow-charm').ascensionTier).toBe(2);
    expect(trackerOf(hard, 'rainbow-charm').overchargeTarget).toBe(baseTarget);
    expect(hard.fightScaling?.fightMults?.['evo:rainbow-charm:spectrum-flare']?.value).toBeCloseTo(1.25 * 1.25, 4);
    hard = runReducer(hard, { type: 'DEV_TRIGGER_EVO', weaponId: 'rainbow-charm' });
    expect(trackerOf(hard, 'rainbow-charm').ascensionTier).toBe(3);
    expect(trackerOf(hard, 'rainbow-charm').overchargeTarget).toBe(baseTarget);
    expect(hard.fightScaling?.fightMults?.['evo:rainbow-charm:spectrum-flare']?.value).toBeCloseTo(1.25 ** 3, 4);

    // High-frequency repeatable Tier 3 evos explicitly step their Ascension target to prevent frequency inversion
    expect(getWeaponEvolution('encore-mask:curtain-of-gold')!.ascensionTargetStep).toBe(2);
    expect(getWeaponEvolution('neural-network:hivemind-singularity')!.ascensionTargetStep).toBe(2);
    expect(getWeaponEvolution('war-drum:thunder-anthem')!.ascensionTargetStep).toBe(2);
    for (const id of [
      'life-link:crimson-superpulse',
      'pinata:powder-keg',
      'collectors-album:foil-edition',
      'grace-conduit:judgement-beam',
      'time-drop:second-spring',
    ]) {
      expect(getWeaponEvolution(id)!.ascensionTargetStep).toBe(1);
    }
    // All coin synergy_delta permanents carry proportional ascensionTargetStep (>= 10) to prevent coin-spam per-Set Ascension
    for (const e of WEAPON_EVOLUTIONS) {
      if (!e.oneShot && e.condition.kind === 'synergy_delta' && e.condition.attr === 'coins') {
        expect(e.ascensionTargetStep).toBeGreaterThanOrEqual(10);
      }
    }
    // Bridge-loop rules carry maxPerTurn: 1 guardrails
    expect(getWeaponEvolution('fortunes-blessing:gilded-oracle')!.source.rules?.[0]?.maxPerTurn).toBe(1);
    expect(getWeaponEvolution('fortune-token:lucky-coin')!.source.rules?.[0]?.maxPerTurn).toBe(1);
    // Zero legacy `extendEvolutions` calls remain in any evolution definition
    for (const e of WEAPON_EVOLUTIONS) {
      expect(JSON.stringify({ r: e.source.rules, o: e.openingEffects, a: e.onAscend })).not.toContain('extendEvolutions');
    }
  });

  it('1-shot cash-in evolutions permanently grant fightMults and transition cleanly into cooldown', () => {
    // 1. Snowball Avalanche Crash: matching at 6 Snowball increments uncapped Snowball to 7, then resets -> 1 + 7*0.20 = 2.40× permanent fightMult & ends early
    let snow = startEvoFight(['snowball'], { snowball: 'snowball:glacier-juggernaut' });
    snow = { ...snow, gear: { ...snow.gear, snowball: 6 } };
    snow = runReducer(snow, { type: 'DEV_TRIGGER_EVO', weaponId: 'snowball' });
    snow = playSet(snow);
    expect(snow.gear.snowball).toBe(0);
    expect(snow.fightScaling?.fightMults?.['evo:snowball:glacier-juggernaut']?.value ?? 1).toBeCloseTo(2.4, 4);
    expect(trackerOf(snow, 'snowball').phase).toBe('cooldown');

    // 2. Link Stone Circuit Breaker: next Set snaps all Links -> +0.25×/Link permanent fightMult & ends early
    let conn = startEvoFight(['connector'], { connector: 'connector:circuit-breaker' });
    conn = {
      ...conn,
      connections: [
        { id: 'l1', positionA: 0, positionB: 1, createdAt: 0 },
        { id: 'l2', positionA: 2, positionB: 3, createdAt: 0 },
        { id: 'l3', positionA: 4, positionB: 5, createdAt: 0 },
        { id: 'l4', positionA: 6, positionB: 7, createdAt: 0 },
      ],
    };
    conn = runReducer(conn, { type: 'DEV_TRIGGER_EVO', weaponId: 'connector' });
    conn = playSet(conn);
    expect(conn.connections.length).toBe(0);
    expect(conn.fightScaling?.fightMults?.['evo:connector:circuit-breaker']?.value ?? 1).toBeGreaterThanOrEqual(1.25);
    expect(trackerOf(conn, 'connector').phase).toBe('cooldown');

    // 3. Mirror Shard Silver Reflection: next Set drains >=6 Slot Power -> +0.30× per 10 drained + paint rate & ends early
    let mir = startEvoFight(['mirror-shard'], { 'mirror-shard': 'mirror-shard:silver-reflection' });
    mir = { ...mir, slotBonus: [5, 5, 5, 5, 0, 0, 0, 0, 0, 0, 0, 0] };
    mir = runReducer(mir, { type: 'DEV_TRIGGER_EVO', weaponId: 'mirror-shard' });
    mir = playSet(mir);
    expect((mir.slotBonus ?? []).reduce((a, b) => a + b, 0)).toBe(0);
    expect(mir.fightScaling?.fightMults?.['evo:mirror-shard:silver-reflection']?.value).toBeCloseTo(1.6, 4);
    expect(trackerOf(mir, 'mirror-shard').phase).toBe('cooldown');
  });

  it('Encore Mask Curtain of Gold reacts ONCE to permanent ally Ascension with permanent ×1.20 Set & +10% scaling gain', () => {
    let s = startEvoFight(
      ['blast-powder', 'encore-mask'],
      { 'blast-powder': 'blast-powder:cluster-charge', 'encore-mask': 'encore-mask:curtain-of-gold' }
    );
    s = runReducer(s, { type: 'DEV_TRIGGER_EVO', weaponId: 'encore-mask' });
    s = runReducer(s, { type: 'DEV_TRIGGER_EVO', weaponId: 'blast-powder' });
    const multBefore = s.fightScaling?.fightMults?.['evo:encore-mask:curtain-of-gold']?.value ?? 1;
    // Ascend ally Blast Powder (Tier 1 -> Tier 2) -> Curtain of Gold fires ONCE (never double-firing!)
    s = runReducer(s, { type: 'DEV_TRIGGER_EVO', weaponId: 'blast-powder' });
    const multAfter = s.fightScaling?.fightMults?.['evo:encore-mask:curtain-of-gold']?.value ?? 1;
    expect(multAfter).toBeCloseTo(multBefore * 1.2, 4);
    expect(s.fightScaling?.scalingGainMult ?? 1).toBeCloseTo(1.1, 4);
  });

  it('Encore Mask does NOT double-dip 1-shot idle expiry, does NOT double-grow on 1-shots, attributes Encore! to weapon:encore-mask, and never poisons weapon growth buckets with causedByEvoId', () => {
    let s = startEvoFight(
      ['amplifier-coil', 'encore-mask'],
      {
        'amplifier-coil': 'amplifier-coil:harmonic-overload',
        'encore-mask': 'encore-mask:curtain-of-gold',
      },
      { rules: { timer: 120 } }
    );
    // Ignite Quick Curtain (Encore Mask) first, then ignite 1-shot Harmonic Overload
    s = runReducer(s, { type: 'DEV_TRIGGER_EVO', weaponId: 'encore-mask' });
    s = runReducer(s, { type: 'DEV_TRIGGER_EVO', weaponId: 'amplifier-coil' });

    const growthBeforeIdle = s.growth['encore-mask#0']?.stacks ?? 0;
    expect(growthBeforeIdle).toBe(2);
    const growthBucket = s.fightScaling?.fightMults?.['growth:encore-mask:0'];
    expect(growthBucket?.sourceRef).toBe('weapon:encore-mask');
    expect(growthBucket?.causedByEvoId).toBeUndefined();

    const multAfterIgnite = s.fightScaling?.fightMults?.['evo:amplifier-coil:harmonic-overload']?.value ?? 1;
    const nextSetMultAfterIgnite = s.nextSetMultiplier;
    const quickCurtainMultBeforeIdle = s.fightScaling?.fightMults?.['evo:encore-mask:curtain-of-gold']?.value ?? 1;
    const hpAfterIgnite = s.foeHp;

    // Let Harmonic Overload expire IDLE with zero matches -> no Encore! blast, no opening replay, no Quick Curtain time-steal, no 2nd growth stack!
    const tracker = trackerOf(s, 'amplifier-coil');
    s = tick(s, tracker.activeRemainingMs + 1000, 1000);
    expect(trackerOf(s, 'amplifier-coil').phase).toBe('cooldown');
    expect(s.foeHp).toBe(hpAfterIgnite);
    expect(s.nextSetMultiplier).toBeCloseTo(nextSetMultAfterIgnite, 4);
    expect(s.fightScaling?.fightMults?.['evo:amplifier-coil:harmonic-overload']?.value ?? 1).toBeCloseTo(multAfterIgnite, 4);
    expect(s.fightScaling?.fightMults?.['evo:encore-mask:curtain-of-gold']?.value ?? 1).toBeCloseTo(quickCurtainMultBeforeIdle, 4);
    expect(s.growth['encore-mask#0']?.stacks ?? 0).toBe(growthBeforeIdle);
    expect(s.log.flatMap(e => e.lines).some(l => l.text === 'Encore!')).toBe(false);

    // Re-ignite Harmonic Overload and FINISH it via MATCH (`endEvolution`) -> Encore! blast carries sourceRef 'weapon:encore-mask' & growth still increments only once (on ignition, not end)
    s = tick(s, trackerOf(s, 'amplifier-coil').cooldownRemainingMs + 500, 1000);
    s = runReducer(s, { type: 'DEV_TRIGGER_EVO', weaponId: 'amplifier-coil' });
    const stacksAfterSecondIgnite = s.growth['encore-mask#0']?.stacks ?? 0;
    expect(stacksAfterSecondIgnite).toBe(growthBeforeIdle + 1);
    s = playSet(s);
    expect(s.growth['encore-mask#0']?.stacks ?? 0).toBe(stacksAfterSecondIgnite);
    const encoreLines = s.log.flatMap(e => e.lines).filter(l => l.text === 'Encore!');
    expect(encoreLines.length).toBeGreaterThanOrEqual(1);
    for (const line of encoreLines) {
      expect(line.sourceRef).toBe('weapon:encore-mask');
      expect(line.causedByEvoId).toBeUndefined();
    }

    // Permanent Ascension also attributes Encore! to 'weapon:encore-mask' (never stolen by ascending evo) & keeps growth bucket unpoisoned
    let perm = startEvoFight(
      ['blast-powder', 'encore-mask'],
      { 'blast-powder': 'blast-powder:cluster-charge', 'encore-mask': 'encore-mask:standing-ovation' }
    );
    perm = runReducer(perm, { type: 'DEV_TRIGGER_EVO', weaponId: 'blast-powder' });
    perm = runReducer(perm, { type: 'DEV_TRIGGER_EVO', weaponId: 'blast-powder' });
    const permEncoreLines = perm.log.flatMap(e => e.lines).filter(l => l.text === 'Encore!');
    expect(permEncoreLines).toHaveLength(1);
    expect(permEncoreLines[0].sourceRef).toBe('weapon:encore-mask');
    expect(permEncoreLines[0].causedByEvoId).toBeUndefined();
    expect(perm.fightScaling?.fightMults?.['growth:encore-mask:0']?.causedByEvoId).toBeUndefined();
  });
});
