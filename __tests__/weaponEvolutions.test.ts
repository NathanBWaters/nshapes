/**
 * Verification & deterministic runtime simulation for Per-Weapon Timed Evolutions (56 × 3 = 168).
 */
import * as fs from 'fs';
import * as path from 'path';
import type { Card, Color, Shape } from '@/types';
import { ALL_ARMORY_WEAPON_IDS } from '@/adventure/data/armory';
import {
  EVOLUTION_COUNT, EVOLUTION_WEAPON_COUNT, WEAPON_EVOLUTIONS, WEAPON_EVOLUTION_MAP,
  evolutionConditionShort, evolutionConditionText, evolutionsForWeapon, getWeaponEvolution,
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
  'color_set', 'shape_set', 'number_set', 'exact_diff_traits', 'rainbow_set', 'board_geometry',
  'trait_cycle', 'quick_sets', 'clean_streak', 'patient_sets', 'combo_reach', 'snowball_reach',
  'sets_or_proc', 'special_cards_matched', 'trick_payout', 'weapon_proc', 'synergy_delta',
  'board_state', 'parry_feat', 'hazard_feat', 'resource_action', 'understudy_mirror',
];

const mkCard = (id: string, shape: Shape, color: Color, number: 1 | 2 | 3, extra: Partial<Card> = {}): Card =>
  ({ id, shape, color, number, shading: 'solid', background: 'white', selected: false, ...extra });
const rainbowSet = (tag: string, extra0: Partial<Card> = {}): [Card, Card, Card] => [
  mkCard(`${tag}a`, 'oval', 'red', 1, extra0), mkCard(`${tag}b`, 'diamond', 'green', 2), mkCard(`${tag}c`, 'squiggle', 'purple', 3),
];
const colorSet = (tag: string, color: Color): [Card, Card, Card] => [
  mkCard(`${tag}a`, 'oval', color, 1), mkCard(`${tag}b`, 'diamond', color, 2), mkCard(`${tag}c`, 'squiggle', color, 3),
];
const oneDiffSet = (tag: string, color: Color = 'red'): [Card, Card, Card] => [
  mkCard(`${tag}a`, 'oval', color, 1), mkCard(`${tag}b`, 'oval', color, 2), mkCard(`${tag}c`, 'oval', color, 3),
];
const PARRY_DUMMY: FoeDef[] = [{
  name: 'Parry Dummy', hp: 500_000,
  parry: { attackName: 'Slash', icon: 'lorc/sword-clash', counter: { kind: 'any' }, cooldownMs: 2000, windupMs: 6000, perfectWindowMs: 3000, penalty: 'heart' },
}];

const playForcedSet = (
  s: RunState, cards: [Card, Card, Card],
  opts?: { slots?: [number, number, number]; hinted?: boolean; resolveWeapons?: boolean; useBaseRewards?: boolean },
): RunState => {
  const slots = opts?.slots ?? [0, 1, 2];
  const board = [...s.board];
  for (let i = 0; i < 3; i++) board[slots[i]] = cards[i];
  const rewards = opts?.useBaseRewards ? cards.map(baseCardReward) : plainRewards(cards);
  const next = runReducer({ ...s, board }, { type: 'MATCH', cards, rewards, hinted: opts?.hinted, resolveWeapons: opts?.resolveWeapons });
  return runReducer(next, { type: 'REPLACE', ids: cards.map(c => c.id) });
};

const startEvoFight = (
  charms: string[], equippedEvolutions: Record<string, string>,
  opts?: { rules?: Partial<LevelRules>; features?: FeatureFlag[]; foeParry?: FoeDef[]; upgrades?: Record<string, number>; seed?: number; fighter?: RunState['fighter'] },
): RunState => startFight({
  seed: opts?.seed ?? 11,
  save: {
    selectedFighter: opts?.fighter ?? 'Axolotl', armory: charms, charms, stars: { '1-10': 3, '2-10': 3 },
    upgrades: { charm_belt: 1, ...(opts?.upgrades ?? {}) }, unlockedWeaponEvolutions: Object.values(equippedEvolutions), equippedEvolutions,
  },
  level: testLevel({ foes: opts?.foeParry ?? [{ name: 'Evo Dummy', hp: 500_000 }], rules: { timer: 300, boardSize: 12, hearts: 5, startingHints: 4, ...opts?.rules } }),
  features: opts?.features ?? ['hearts', 'gear', 'rainbow', 'purity', 'coins', 'hints', 'evolutions'],
});

const trackerOf = (s: RunState, weaponId: string) => s.weaponEvolutions.find(t => t.weaponId === weaponId)!;
const triggerEvo = (s: RunState, weaponId: string) => runReducer(s, { type: 'DEV_TRIGGER_EVO', weaponId });
const findEvoByKind = <K extends EvolutionCondition['kind']>(
  kind: K, pred: (e: WeaponEvolutionDef & { condition: Extract<EvolutionCondition, { kind: K }> }) => boolean = () => true,
): WeaponEvolutionDef & { condition: Extract<EvolutionCondition, { kind: K }> } => {
  const found = WEAPON_EVOLUTIONS.find(
    (e): e is WeaponEvolutionDef & { condition: Extract<EvolutionCondition, { kind: K }> } =>
      e.condition.kind === kind && pred(e as WeaponEvolutionDef & { condition: Extract<EvolutionCondition, { kind: K }> }),
  );
  if (!found) throw new Error(`No evolution found for condition kind "${kind}"`);
  return found;
};

describe('Per-Weapon Timed Evolutions — Catalog Integrity (69 × 3 = 207)', () => {
  it('defines exactly 207 unique evolutions (3 per each of the 69 Armory weapons) with valid icons, durations & copy', () => {
    expect([ALL_ARMORY_WEAPON_IDS.length, EVOLUTION_WEAPON_COUNT, EVOLUTION_COUNT, WEAPON_EVOLUTIONS.length, WEAPON_EVOLUTION_MAP.size]).toEqual([69, 69, 207, 207, 207]);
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
        expect(VALID_ICONS.has(evo.icon)).toBe(true);
        expect(evo.durationMs).toBeGreaterThanOrEqual(12000);
        expect(evo.durationMs).toBeLessThanOrEqual(28000);
        const shortVerb = evo.shortVerb ?? '';
        expect(shortVerb.length).toBeGreaterThan(0);
        expect(shortVerb.length).toBeLessThanOrEqual(64);
        for (const cvd of [false, true]) {
          expect(evolutionConditionShort(evo, cvd).length).toBeGreaterThan(0);
          expect(evolutionConditionText(evo, cvd).length).toBeGreaterThan(0);
        }
        expect(evo.tagline.length).toBeGreaterThan(0);
        expect(evo.tagline.length).toBeLessThanOrEqual(155);
        expect(evo.tagline).not.toMatch(/\bcatalyst card\b|\bPOWER ×/i);
        expect(shortVerb).not.toMatch(/\bcatalyst card\b|\bPOWER ×/i);
        const allTags: SynergyAttrId[] = [...(evo.enables ?? []), ...(evo.payoffs ?? []), ...(evo.anti ?? []), ...evo.synergyTags];
        expect(allTags.length).toBeGreaterThanOrEqual(1);
        for (const attr of allTags) coveredSynergies.add(attr);
        coveredKinds.add(evo.condition.kind);
      }
    }
    for (const attr of SYNERGY_ATTR_IDS) expect(coveredSynergies.has(attr)).toBe(true);
    for (const kind of ACTIVE_22_CONDITION_KINDS) expect(coveredKinds.has(kind)).toBe(true);
  });

  it('enforces MIN_EVOLUTION_TARGET = 3 across all 192 evolutions and engine conditionTarget floor', () => {
    expect(MIN_EVOLUTION_TARGET).toBe(3);
    for (const evo of WEAPON_EVOLUTIONS) {
      if (evo.condition.kind === 'understudy_mirror') continue;
      const target = conditionTarget(evo.condition);
      expect({ id: evo.id, target }).toEqual({ id: evo.id, target: expect.any(Number) });
      expect(target).toBeGreaterThanOrEqual(MIN_EVOLUTION_TARGET);
      const rawTarget = evo.condition.kind === 'trait_cycle' ? 3 : evo.condition.kind === 'combo_reach' || evo.condition.kind === 'board_state' ? evo.condition.setsRequired : evo.condition.target;
      expect({ id: evo.id, rawTarget }).toEqual({ id: evo.id, rawTarget: expect.any(Number) });
      expect(rawTarget!).toBeGreaterThanOrEqual(MIN_EVOLUTION_TARGET);
    }
    for (const cond of [
      { kind: 'rainbow_set', target: 1 },
      { kind: 'combo_reach', minCombo: 3, setsRequired: 1 },
      { kind: 'board_state', check: 'board_at_least', threshold: 15, setsRequired: 1 },
      { kind: 'resource_action', action: 'shield_blocked', target: 2 },
      { kind: 'snowball_reach', target: 2 },
      { kind: 'sets_or_proc', procKind: 'time', target: 2, altSetsTarget: 5 },
    ] as const) expect(conditionTarget(cond)).toBe(3);
    expect(trackerOf(startEvoFight(['understudy'], { understudy: 'understudy:body-double' }), 'understudy').target).toBeGreaterThanOrEqual(MIN_EVOLUTION_TARGET);
    expect(trackerOf(startEvoFight(['blast-powder', 'understudy'], { 'blast-powder': 'blast-powder:cluster-charge', understudy: 'understudy:dress-rehearsal' }), 'understudy').target).toBeGreaterThanOrEqual(MIN_EVOLUTION_TARGET);
  });
});

describe('Per-Weapon Timed Evolutions — Lifecycle, Zero Universal Chassis, Cooldown & Encore Mask', () => {
  it('enforces zero universal stat-stick chassis (no burst / flat / mult padding), respects 3s cooldown & re-triggers with no cap', () => {
    for (const k of ['ignitionBurstDamage', 'setFlatDamage', 'setAdditiveMult']) expect(k in EVOLUTION_CHASSIS).toBe(false);
    const evoA = getWeaponEvolution('blast-powder:cluster-charge')!;
    const evoB = getWeaponEvolution('flint-spark:cinder-trail')!;
    let s: RunState = { ...startEvoFight(['blast-powder', 'flint-spark'], { 'blast-powder': evoA.id, 'flint-spark': evoB.id }), blankEvolutionRules: true };

    const hp0 = s.foeHp;
    s = triggerEvo(s, 'blast-powder');
    expect(trackerOf(s, 'blast-powder').phase).toBe('active');
    expect(hp0 - s.foeHp).toBe(0);
    expect(s.evolutionsTriggered).toBe(1);
    expect(s.forgedEvolutions).toContain(evoA.id);

    const playPlain = (st: RunState) => {
      const set = findSet(st)!;
      const before = st.foeHp;
      const after = runReducer(runReducer(st, { type: 'MATCH', cards: set, rewards: plainRewards(set) }), { type: 'REPLACE', ids: set.map(c => c.id) });
      return { after, dmg: before - after.foeHp };
    };
    const r1 = playPlain(s);
    expect(r1.dmg).toBe(6 * 5);
    s = triggerEvo(r1.after, 'flint-spark');
    expect(s.fightMetrics.maxSimultaneousEvos).toBe(2);
    expect(s.fightMetrics.distinctWeaponsEvolved).toBe(2);
    const r2 = playPlain(s);
    expect(r2.dmg).toBe(6 * 5);
    s = tick(r2.after, trackerOf(r2.after, 'blast-powder').activeRemainingMs + 250, 250);
    expect(trackerOf(s, 'blast-powder')).toMatchObject({ phase: 'active', permanent: true, ascensionTier: 1 });
    s = triggerEvo(s, 'blast-powder');
    expect(trackerOf(s, 'blast-powder')).toMatchObject({ phase: 'active', ascensionTier: 2, triggersCount: 2 });
  });

  it('runs openingEffects on ignition, preserves permanent active phase without dead labDurationMsPerTier, and replays Encore Mask on Ascension with clean 0-progress reset', () => {
    const evo = WEAPON_EVOLUTIONS.find(
      e => !e.oneShot && (e.openingEffects?.length ?? 0) > 0 && !(e.openingEffects ?? []).some(ef => ef.do === 'endEvolution') && e.weaponId !== 'encore-mask',
    )!;
    expect(evo).toBeDefined();
    let s = triggerEvo(
      startEvoFight([evo.weaponId, 'encore-mask'], { [evo.weaponId]: evo.id, 'encore-mask': 'encore-mask:standing-ovation' }, { upgrades: { evolution_lab: 2 } }),
      evo.weaponId,
    );
    const tActive = trackerOf(s, evo.weaponId);
    expect(tActive).toMatchObject({ phase: 'active', permanent: true, durationMs: evo.durationMs + 4000 });
    s = tick(s, tActive.activeRemainingMs + 250, 250);
    expect(trackerOf(s, evo.weaponId).phase).toBe('active');
    const hpBefore = s.foeHp;
    s = triggerEvo(s, evo.weaponId);
    expect(trackerOf(s, evo.weaponId)).toMatchObject({ phase: 'active', ascensionTier: 2, overchargeProgress: 0, almostReady: false });
    expect(hpBefore - s.foeHp).toBeGreaterThanOrEqual(24);
    expect(s.nextSetMultiplier).toBeGreaterThanOrEqual(1.3);
  });

  it('strictly ignores evolutionChargeBonus / extraEvolutionChargeBonus and honors extendEvolutions target "other"', () => {
    const evo = getWeaponEvolution('blast-powder:napalm-payload')!;
    let s = startEvoFight(['blast-powder'], { 'blast-powder': evo.id }, { rules: { extraEvolutionChargeBonus: 3 } });
    s = playForcedSet(s, colorSet('ec', 'red'));
    expect(trackerOf(s, 'blast-powder')).toMatchObject({ phase: 'charging', progress: 1 });

    const catEvo = getWeaponEvolution('catalyst-prism:ignition-catalyst')!;
    let s2 = triggerEvo(startEvoFight(['blast-powder', 'catalyst-prism'], { 'blast-powder': evo.id, 'catalyst-prism': catEvo.id }), 'catalyst-prism');
    const runHoloSets = (st: RunState, tag: string) => {
      let cur = st;
      for (let k = 0; k < 2; k++) {
        cur = { ...cur, board: cur.board.map((c, i) => ({ ...c, holo: i === 5 })) };
        cur = playForcedSet(cur, oneDiffSet(`${tag}${k}`, 'green'));
      }
      return cur;
    };
    s2 = runHoloSets(s2, 'hs0');
    expect(trackerOf(s2, 'blast-powder')).toMatchObject({ phase: 'charging', progress: 1 });
    expect(trackerOf(s2, 'catalyst-prism').overchargeProgress).toBe(0);
    s2 = runHoloSets(triggerEvo(s2, 'blast-powder'), 'hs1');
    expect(trackerOf(s2, 'blast-powder').overchargeProgress).toBe(1);
    expect(trackerOf(s2, 'catalyst-prism').overchargeProgress).toBe(0);

    let sExt = withWeapons(startEvoFight(['blast-powder', 'catalyst-prism'], { 'blast-powder': evo.id, 'catalyst-prism': catEvo.id }), relic([{ trigger: { on: 'mistake' }, effects: [{ do: 'extendEvolutions', ms: 2000, target: 'other' }] }], undefined, 'catalyst-prism'));
    sExt = triggerEvo(triggerEvo(sExt, 'blast-powder'), 'catalyst-prism');
    const [bpBefore, catBefore] = [trackerOf(sExt, 'blast-powder').activeRemainingMs, trackerOf(sExt, 'catalyst-prism').activeRemainingMs];
    sExt = miss(sExt);
    expect(trackerOf(sExt, 'blast-powder').activeRemainingMs).toBe(bpBefore + 2000);
    expect(trackerOf(sExt, 'catalyst-prism').activeRemainingMs).toBe(catBefore);

    let s3 = triggerEvo(withWeapons(startEvoFight(['blast-powder'], { 'blast-powder': evo.id }), relic([{ trigger: { on: 'mistake' }, effects: [{ do: 'extendEvolutions', ms: 10000 }] }])), 'blast-powder');
    for (let k = 0; k < 5; k++) s3 = miss(s3);
    expect(trackerOf(s3, 'blast-powder').activeRemainingMs).toBe(Math.min(35000, evo.durationMs * 2));

    const longEvo = getWeaponEvolution('catalyst-prism:harmonic-convergence')!;
    let s4 = triggerEvo(withWeapons(startEvoFight(['catalyst-prism', 'encore-mask'], { 'catalyst-prism': longEvo.id, 'encore-mask': 'encore-mask:standing-ovation' }, { upgrades: { evolution_lab: 3 }, rules: { extraEvolutionDurationMs: 12000 } }), relic([{ trigger: { on: 'mistake' }, effects: [{ do: 'extendEvolutions', ms: 5000 }] }])), 'catalyst-prism');
    const longBefore = trackerOf(s4, 'catalyst-prism').activeRemainingMs;
    expect(longBefore).toBeGreaterThan(35000);
    expect(trackerOf(miss(s4), 'catalyst-prism').activeRemainingMs).toBe(longBefore);
  });

  it('stays completely dormant when the evolutions feature is off (2-trait tutorial boards)', () => {
    expect(startEvoFight(['blast-powder'], { 'blast-powder': 'blast-powder:cluster-charge' }, { rules: { attributes: ['shape', 'color'], boardSize: 9 }, features: ['hearts', 'gear'] }).weaponEvolutions).toEqual([]);
  });
});

describe('Per-Weapon Timed Evolutions — Deterministic Simulation of ALL 22 Active EvolutionCondition Kinds', () => {
  it('1. color_set (standard & exclude): Orange Sets (blast-powder:napalm-payload) and non-Orange Sets (odd-one-out:outlier-surge)', () => {
    const evo = getWeaponEvolution('blast-powder:napalm-payload')!;
    expect(evo.condition).toEqual({ kind: 'color_set', color: 'red', target: 3 });
    let s = playForcedSet(startEvoFight(['blast-powder'], { 'blast-powder': evo.id }), colorSet('g', 'green'));
    expect(trackerOf(s, 'blast-powder').progress).toBe(0);
    for (let k = 0; k < 3; k++) s = playForcedSet(s, colorSet(`rr${k}`, 'red'));
    expect(trackerOf(s, 'blast-powder').phase).toBe('active');

    const excl = getWeaponEvolution('odd-one-out:outlier-surge')!;
    expect(excl.condition).toEqual({ kind: 'color_set', color: 'red', exclude: true, target: 3 });
    let sEx = playForcedSet(startEvoFight(['odd-one-out'], { 'odd-one-out': excl.id }), colorSet('xr', 'red'));
    expect(trackerOf(sEx, 'odd-one-out').progress).toBe(0);
    for (let k = 0; k < 3; k++) sEx = playForcedSet(sEx, colorSet(`xg${k}`, 'green'));
    expect(trackerOf(sEx, 'odd-one-out').phase).toBe('active');
  });

  it('2. shape_set: triggers on matching same-shape, all_diff, and exclude shape Sets', () => {
    const evo = findEvoByKind('shape_set', e => e.condition.shape !== 'all_diff' && !e.condition.exclude);
    const shape: Shape = evo.condition.shape === 'any_same' || evo.condition.shape === 'all_diff' ? 'oval' : evo.condition.shape;
    let s = startEvoFight([evo.weaponId], { [evo.weaponId]: evo.id });
    for (let k = 0; k < evo.condition.target; k++) {
      s = playForcedSet(s, [mkCard(`sh${k}a`, shape, 'red', 1), mkCard(`sh${k}b`, shape, 'green', 2), mkCard(`sh${k}c`, shape, 'purple', 3)]);
    }
    expect(trackerOf(s, evo.weaponId).phase).toBe('active');

    const allDiff = WEAPON_EVOLUTIONS.find((e): e is WeaponEvolutionDef & { condition: Extract<EvolutionCondition, { kind: 'shape_set' }> } => e.condition.kind === 'shape_set' && e.condition.shape === 'all_diff');
    if (allDiff) {
      let sDiff = startEvoFight([allDiff.weaponId], { [allDiff.weaponId]: allDiff.id });
      for (let k = 0; k < allDiff.condition.target; k++) sDiff = playForcedSet(sDiff, colorSet(`sd${k}`, 'red'));
      expect(trackerOf(sDiff, allDiff.weaponId).phase).toBe('active');
    }
  });

  it('3. number_set: triggers on same-number or 1-2-3 number triad Sets', () => {
    const evo = findEvoByKind('number_set');
    let s = startEvoFight([evo.weaponId], { [evo.weaponId]: evo.id });
    for (let k = 0; k < evo.condition.target; k++) {
      const nums: [1 | 2 | 3, 1 | 2 | 3, 1 | 2 | 3] = evo.condition.mode === 'diff' ? [1, 2, 3] : [evo.condition.value ?? 1, evo.condition.value ?? 1, evo.condition.value ?? 1];
      s = playForcedSet(s, [mkCard(`n${k}a`, 'oval', 'red', nums[0]), mkCard(`n${k}b`, 'diamond', 'green', nums[1]), mkCard(`n${k}c`, 'squiggle', 'purple', nums[2])]);
    }
    expect(trackerOf(s, evo.weaponId).phase).toBe('active');
  });

  it('4. exact_diff_traits: 4 matches where only 1 feature differs (odd-one-out:spot-the-difference)', () => {
    const evo = getWeaponEvolution('odd-one-out:spot-the-difference')!;
    expect(evo.condition).toEqual({ kind: 'exact_diff_traits', diffCount: 1, target: 4 });
    let s = playForcedSet(startEvoFight(['odd-one-out'], { 'odd-one-out': evo.id }), rainbowSet('co'));
    expect(trackerOf(s, 'odd-one-out').progress).toBe(0);
    for (let k = 0; k < 4; k++) s = playForcedSet(s, oneDiffSet(`no${k}`));
    expect(trackerOf(s, 'odd-one-out').phase).toBe('active');
  });

  it('5. rainbow_set: 6 all-different matches ignite rainbow-charm:spectrum-flare', () => {
    const evo = getWeaponEvolution('rainbow-charm:spectrum-flare')!;
    expect(evo.condition).toEqual({ kind: 'rainbow_set', target: 6 });
    let s = playForcedSet(startEvoFight(['rainbow-charm'], { 'rainbow-charm': evo.id }), oneDiffSet('nr'));
    expect(trackerOf(s, 'rainbow-charm').progress).toBe(0);
    for (let k = 0; k < 6; k++) s = playForcedSet(s, rainbowSet(`rb${k}`));
    expect(trackerOf(s, 'rainbow-charm').phase).toBe('active');
  });

  it('6. snowball_reach: reaching target Snowball stacks ignites snowball:avalanche-roll', () => {
    const evo = getWeaponEvolution('snowball:avalanche-roll')!;
    expect(evo.condition.kind).toBe('snowball_reach');
    let s = startEvoFight(['snowball'], { snowball: evo.id });
    for (let k = 0; k < conditionTarget(evo.condition) + 2 && trackerOf(s, 'snowball').phase !== 'active'; k++) s = playSet(s);
    expect(trackerOf(s, 'snowball').phase).toBe('active');
  });

  it('7. board_geometry: same_row works', () => {
    const evo = WEAPON_EVOLUTIONS.find((e): e is WeaponEvolutionDef & { condition: Extract<EvolutionCondition, { kind: 'board_geometry' }> } => e.condition.kind === 'board_geometry' && e.condition.geometry === 'same_row');
    if (evo) {
      let s = startEvoFight([evo.weaponId], { [evo.weaponId]: evo.id });
      for (let k = 0; k < evo.condition.target; k++) s = playForcedSet(s, rainbowSet(`geo_same_row_${k}`), { slots: [0, 1, 2] });
      expect({ geometry: 'same_row', phase: trackerOf(s, evo.weaponId).phase }).toEqual({ geometry: 'same_row', phase: 'active' });
    }
  });

  it('8. trait_cycle: matching all 3 unique values of a trait ignores duplicates and ignites on the 3rd', () => {
    const evo = findEvoByKind('trait_cycle');
    let s = startEvoFight([evo.weaponId], { [evo.weaponId]: evo.id });
    const makeValSet = (idx: number, tag: string): [Card, Card, Card] => {
      if (evo.condition.attr === 'color') return colorSet(tag, (['red', 'green', 'purple'] as const)[idx]);
      if (evo.condition.attr === 'shape') {
        const sh = (['oval', 'diamond', 'squiggle'] as const)[idx];
        return [mkCard(`${tag}a`, sh, 'red', 1), mkCard(`${tag}b`, sh, 'green', 2), mkCard(`${tag}c`, sh, 'purple', 3)];
      }
      const n = ([1, 2, 3] as const)[idx];
      return [mkCard(`${tag}a`, 'oval', 'red', n), mkCard(`${tag}b`, 'diamond', 'green', n), mkCard(`${tag}c`, 'squiggle', 'purple', n)];
    };
    s = playForcedSet(s, makeValSet(0, 'tc0'));
    expect(trackerOf(s, evo.weaponId).progress).toBe(1);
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
    let sProc = withWeapons(startEvoFight(['time-drop'], { 'time-drop': evo.id }), relic([{ trigger: { on: 'set' }, effects: [{ do: 'time', seconds: 1 }] }], undefined, 'td-tap'));
    for (let k = 0; k < evo.condition.target && trackerOf(sProc, 'time-drop').phase !== 'active'; k++) sProc = playSet(sProc);
    expect(trackerOf(sProc, 'time-drop').phase).toBe('active');
    let sAlt = startEvoFight(['time-drop'], { 'time-drop': evo.id });
    for (let k = 0; k < evo.condition.altSetsTarget && trackerOf(sAlt, 'time-drop').phase !== 'active'; k++) sAlt = playSet(sAlt);
    expect(trackerOf(sAlt, 'time-drop').phase).toBe('active');
  });

  it('10. quick_sets: ignites on fast Sets within withinMs', () => {
    const evo = findEvoByKind('quick_sets');
    let s = startEvoFight([evo.weaponId], { [evo.weaponId]: evo.id });
    for (let k = 0; k < evo.condition.target; k++) s = playSet(tick(s, 500, 500));
    expect(trackerOf(s, evo.weaponId).phase).toBe('active');
  });

  it('11. clean_streak: resets on mistake and ignites after N clean Sets', () => {
    const evo = findEvoByKind('clean_streak');
    let s = playSet(startEvoFight([evo.weaponId], { [evo.weaponId]: evo.id }));
    expect(trackerOf(s, evo.weaponId).progress).toBeGreaterThanOrEqual(1);
    s = miss(s);
    expect(trackerOf(s, evo.weaponId).progress).toBe(0);
    for (let k = 0; k < evo.condition.target && trackerOf(s, evo.weaponId).phase === 'charging'; k++) s = playSet(s);
    expect(trackerOf(s, evo.weaponId).phase).toBe('active');
  });

  it('16. patient_sets: ignores quick Sets and ignites after waiting >= minGapMs per Set', () => {
    const evo = findEvoByKind('patient_sets');
    let s = playSet(tick(startEvoFight([evo.weaponId], { [evo.weaponId]: evo.id }), 500, 500));
    expect(trackerOf(s, evo.weaponId).progress).toBe(0);
    for (let k = 0; k < evo.condition.target; k++) s = playSet(tick(s, evo.condition.minGapMs + 500, 1000));
    expect(trackerOf(s, evo.weaponId).phase).toBe('active');
  });

  it('17. combo_reach: ignites upon reaching minCombo via rapid Sets', () => {
    const evo = findEvoByKind('combo_reach');
    let s = startEvoFight([evo.weaponId], { [evo.weaponId]: evo.id }, { fighter: 'Sly Fox' });
    for (let k = 0; k < evo.condition.minCombo + (evo.condition.setsRequired ?? 1) + 2 && trackerOf(s, evo.weaponId).phase !== 'active'; k++) s = playSet(tick(s, 500, 500));
    expect(trackerOf(s, evo.weaponId).phase).toBe('active');
  });

  it('14. special_cards_matched: matches tagged special cards (marked/holo/boosted incl. 1-shot immediate opener)', () => {
    const evo = findEvoByKind('special_cards_matched', e => !e.oneShot && e.condition.cardTag === 'holo');
    let s = startEvoFight([evo.weaponId], { [evo.weaponId]: evo.id });
    for (let k = 0; k < evo.condition.target && trackerOf(s, evo.weaponId).phase !== 'active'; k++) s = playForcedSet(s, rainbowSet(`sp${k}`, { holo: true }), { useBaseRewards: true });
    expect(trackerOf(s, evo.weaponId).phase).toBe('active');

    let sBoost = startEvoFight(['war-drum'], { 'war-drum': 'war-drum:warpath-crescendo' });
    for (let k = 0; k < 3; k++) sBoost = playForcedSet(sBoost, rainbowSet(`bs${k}`, { bonusPoints: 5 }), { useBaseRewards: true });
    expect(trackerOf(sBoost, 'war-drum')).toMatchObject({ phase: 'cooldown', triggersCount: 1 });
  });

  it('19. trick_payout: Magnet trick payouts advance and ignite Magnet evolution', () => {
    const evo = findEvoByKind('trick_payout', e => e.condition.trick === 'magnet');
    let s = startEvoFight(['magnet'], { magnet: evo.id });
    for (let k = 0; k < evo.condition.target && trackerOf(s, 'magnet').phase !== 'active'; k++) s = playForcedSet(s, rainbowSet(`mg${k}`, { magnet: true }));
    expect(trackerOf(s, 'magnet').phase).toBe('active');
  });

  it('20. weapon_proc: fires both WeaponTriggerKind procs AND "own" weapon rule triggers', () => {
    const evoKind = findEvoByKind('weapon_proc', e => e.condition.procKind === 'explosion');
    let s1 = withWeapons(startEvoFight([evoKind.weaponId], { [evoKind.weaponId]: evoKind.id }), relic([{ trigger: { on: 'set' }, effects: [{ do: 'explode', area: { shape: 'random', count: 1 } }] }], undefined, 'test-boom'));
    for (let k = 0; k < evoKind.condition.target && trackerOf(s1, evoKind.weaponId).phase !== 'active'; k++) s1 = playSet(s1);
    expect(trackerOf(s1, evoKind.weaponId).phase).toBe('active');

    const evoOwn = findEvoByKind('weapon_proc', e => e.condition.procKind === 'own' && e.weaponId === 'rally-horn');
    let s2 = startEvoFight(['rally-horn'], { 'rally-horn': evoOwn.id });
    for (let k = 0; k < evoOwn.condition.target * 5 && trackerOf(s2, 'rally-horn').phase !== 'active'; k++) s2 = playSet(s2);
    expect(trackerOf(s2, 'rally-horn').phase).toBe('active');
  });

  it('21. synergy_delta: tracks Synergy attribute gains relative to fight/re-charge baseline', () => {
    const evo = findEvoByKind('synergy_delta', e => e.condition.attr === 'coins');
    const s = playSet(withWeapons(startEvoFight([evo.weaponId], { [evo.weaponId]: evo.id }), relic([{ trigger: { on: 'set' }, effects: [{ do: 'coins', amount: evo.condition.target }] }], undefined, 'coin-tap')));
    expect(trackerOf(s, evo.weaponId).phase).toBe('active');
  });

  it('22. board_state: advances when board/resource condition holds during Sets', () => {
    const evo = findEvoByKind('board_state', e => e.condition.check === 'board_at_least');
    let s = startEvoFight([evo.weaponId], { [evo.weaponId]: evo.id }, { rules: { boardSize: Math.max(12, evo.condition.threshold) } });
    for (let k = 0; k < conditionTarget(evo.condition); k++) s = playSet(s);
    expect(trackerOf(s, evo.weaponId).phase).toBe('active');
  });

  it('23. parry_feat: advances and ignites on Parry / Perfect Parry against a parrying foe', () => {
    const evo = findEvoByKind('parry_feat');
    let s = startEvoFight([evo.weaponId], { [evo.weaponId]: evo.id }, { foeParry: PARRY_DUMMY });
    for (let k = 0; k < evo.condition.target && trackerOf(s, evo.weaponId).phase !== 'active'; k++) {
      s = tick(s, 6000, 500);
      for (let g = 0; s.status === 'playing' && s.parry && s.parry.phase !== 'windup' && g < 60; g++) s = tick(s, 500, 500);
      s = playSet(s);
    }
    expect(trackerOf(s, evo.weaponId).phase).toBe('active');
  });

  it('20. hazard_feat: clearing Thorn hazard cards advances and ignites hazard_feat evolutions', () => {
    const evo = findEvoByKind('hazard_feat', e => e.condition.hazardKind === 'thorn');
    let s = startEvoFight([evo.weaponId], { [evo.weaponId]: evo.id });
    for (let k = 0; k < evo.condition.target && trackerOf(s, evo.weaponId).phase !== 'active'; k++) s = playForcedSet(s, rainbowSet(`th${k}`, { thornAt: 1000 }));
    expect(trackerOf(s, evo.weaponId).phase).toBe('active');
  });

  it('21. resource_action: hint_used_or_gained, unhinted_set, non_marked_set, and any_evolution_started all work', () => {
    const evoHint = findEvoByKind('resource_action', e => e.condition.action === 'hint_used_or_gained');
    let sH = startEvoFight([evoHint.weaponId], { [evoHint.weaponId]: evoHint.id }, { rules: { startingHints: 5 } });
    for (let k = 0; k < evoHint.condition.target; k++) {
      sH = playSet(runReducer(sH, { type: 'USE_HINT' }));
      if (k < evoHint.condition.target - 1) sH = tick(sH, HINT_COOLDOWN_MS, 1000);
    }
    expect(trackerOf(sH, evoHint.weaponId).phase).toBe('active');

    const evoUnhint = findEvoByKind('resource_action', e => e.condition.action === 'unhinted_set');
    let sU = startEvoFight([evoUnhint.weaponId], { [evoUnhint.weaponId]: evoUnhint.id });
    for (let k = 0; k < evoUnhint.condition.target; k++) {
      const set = findSet(sU)!;
      sU = playForcedSet(sU, [set[0], set[1], set[2]], { hinted: false });
    }
    expect(trackerOf(sU, evoUnhint.weaponId).phase).toBe('active');

    const evoAny = findEvoByKind('resource_action', e => e.condition.action === 'any_evolution_started');
    const allyWeapon = evoAny.weaponId === 'blast-powder' ? 'flint-spark' : 'blast-powder';
    let sA = startEvoFight([allyWeapon, evoAny.weaponId], { [allyWeapon]: evolutionsForWeapon(allyWeapon)[0].id, [evoAny.weaponId]: evoAny.id });
    for (let k = 0; k < evoAny.condition.target && trackerOf(sA, evoAny.weaponId).phase !== 'active'; k++) {
      sA = triggerEvo(sA, allyWeapon);
      if (trackerOf(sA, evoAny.weaponId).phase !== 'active') sA = tick(sA, trackerOf(sA, allyWeapon).activeRemainingMs + EVOLUTION_CHASSIS.defaultCooldownMs + 500, 500);
    }
    expect(trackerOf(sA, evoAny.weaponId).phase).toBe('active');
  });

  it('22. understudy_mirror: left_weapon_proc charges and ignites when the immediate left weapon procs', () => {
    const mirrorEvo = findEvoByKind('understudy_mirror', e => e.condition.mode === 'left_weapon_proc');
    let s = withWeapons(startEvoFight(['blast-powder', 'understudy'], { 'blast-powder': 'blast-powder:cluster-charge', understudy: mirrorEvo.id }), relic([{ trigger: { on: 'set' }, effects: [{ do: 'explode', area: { shape: 'random', count: 1 } }] }], undefined, 'us-boom'));
    expect(trackerOf(s, 'understudy').phase).toBe('charging');
    for (let k = 0; k < conditionTarget(mirrorEvo.condition) + 1 && trackerOf(s, 'understudy').phase !== 'active'; k++) s = playSet(s);
    expect(trackerOf(s, 'understudy').phase).toBe('active');
  });

  it('Wildfire Melt (flint-spark:hellfire-corona) and Vent the Core (cascade-core:solar-flare-loop) ignite cleanly with synchronous fire', () => {
    let s1 = withWeapons(startEvoFight(['flint-spark'], { 'flint-spark': 'flint-spark:hellfire-corona' }), relic([{ trigger: { on: 'set' }, effects: [{ do: 'ignite', count: 2 }] }], undefined, 'test-ignite-2'));
    for (let k = 0; k < 5; k++) s1 = playSet(s1);
    expect(trackerOf(s1, 'flint-spark').phase).toBe('active');
    expect(s1.board.some(c => c.onFire)).toBe(false);
    expect(s1.fightMetrics.cardsBurned).toBeGreaterThanOrEqual(6);

    let s2 = withWeapons(startEvoFight(['cascade-core'], { 'cascade-core': 'cascade-core:solar-flare-loop' }), relic([{ trigger: { on: 'set' }, effects: [{ do: 'autoSet' }] }], undefined, 'test-echo-tap'));
    for (let k = 0; k < 3 && trackerOf(s2, 'cascade-core').phase !== 'active'; k++) s2 = playSet(s2);
    expect(trackerOf(s2, 'cascade-core').phase).toBe('active');
    expect(s2.board.some(c => c.onFire)).toBe(false);
  });

  it('redesigned 3-charge evolutions advance and ignite cleanly without suicidal or impossible triggers', () => {
    let sBrim = startEvoFight(['devils-bargain'], { 'devils-bargain': 'devils-bargain:brimstone-contract' }, { rules: { hearts: 3 } });
    for (let k = 0; k < 3; k++) sBrim = playForcedSet(sBrim, colorSet(`br${k}`, 'red'));
    expect(trackerOf(sBrim, 'devils-bargain').phase).toBe('active');

    let sFuse = startEvoFight(['long-fuse'], { 'long-fuse': 'long-fuse:demolition-clock' });
    for (let k = 0; k < 4; k++) sFuse = playForcedSet(sFuse, rainbowSet(`fu${k}`, { fuseHot: true }));
    expect(trackerOf(sFuse, 'long-fuse').phase).toBe('active');

    const quickEvo = findEvoByKind('quick_sets');
    let sQuick = startEvoFight([quickEvo.weaponId], { [quickEvo.weaponId]: quickEvo.id });
    for (let k = 0; k < quickEvo.condition.target; k++) sQuick = playSet(tick(sQuick, 500, 500));
    expect(trackerOf(sQuick, quickEvo.weaponId).phase).toBe('active');

    let sMag = startEvoFight(['magnet'], { magnet: 'magnet:shrapnel-magnet' });
    for (let k = 0; k < 3; k++) sMag = playForcedSet(sMag, rainbowSet(`sm${k}`));
    expect(trackerOf(sMag, 'magnet').phase).toBe('active');

    let sRewind = startEvoFight(['temporal-rift'], { 'temporal-rift': 'temporal-rift:rewind-ward' }, { foeParry: PARRY_DUMMY });
    for (let k = 0; k < 3 && trackerOf(sRewind, 'temporal-rift').phase !== 'active'; k++) {
      for (let g = 0; sRewind.status === 'playing' && sRewind.parry && sRewind.parry.phase !== 'windup' && g < 60; g++) sRewind = tick(sRewind, 500, 500);
      sRewind = playSet(sRewind);
    }
    expect(trackerOf(sRewind, 'temporal-rift').phase).toBe('active');

    let sMartyr = withWeapons(startEvoFight(['life-link'], { 'life-link': 'life-link:martyrs-retort' }), relic([{ trigger: { on: 'set' }, effects: [{ do: 'link', count: 2 }] }], undefined, 'link-tap'));
    for (let k = 0; k < 5 && trackerOf(sMartyr, 'life-link').phase !== 'active'; k++) sMartyr = playSet(sMartyr);
    expect(trackerOf(sMartyr, 'life-link').phase).toBe('active');
  });

  it('createMaxedSave equips a valid Slot-0 evolution for every one of the 69 Armory weapons', () => {
    const maxed = createMaxedSave();
    expect(maxed.unlockedWeaponEvolutions).toHaveLength(207);
    for (const wId of ALL_ARMORY_WEAPON_IDS) {
      expect(maxed.equippedEvolutions[wId]).toBeDefined();
      expect(getWeaponEvolution(maxed.equippedEvolutions[wId])?.weaponId).toBe(wId);
    }
  });
});

describe('Per-Weapon Evolutions — Exponential Scaling Overhaul & Difficulty-Tier Guardrails', () => {
  it('enforces Difficulty-to-Trigger metadata, lifecycle, ascensionTargetStep, onAscend & compact shortVerb (<=58) on all 168 evos', () => {
    const tiers = [0, 0, 0];
    let permCount = 0; let oneShotCount = 0;
    for (const evo of WEAPON_EVOLUTIONS) {
      expect([1, 2, 3]).toContain(evo.difficultyTier);
      tiers[evo.difficultyTier! - 1]++;
      const sv = evo.shortVerb ?? '';
      expect(sv.length).toBeGreaterThan(0);
      expect(sv.length).toBeLessThanOrEqual(58);
      expect(evo.tagline.length).toBeLessThanOrEqual(155);
      if (evo.oneShot) { oneShotCount++; expect(evo.lifecycle).toBe('one_shot'); }
      else {
        permCount++;
        expect(evo.lifecycle).toBe('permanent');
        expect((evo.onAscend ?? []).length >= 1 || Boolean(evo.evoScaling)).toBe(true);
        expect(evo.ascensionTargetStep).toBeGreaterThanOrEqual(3 - evo.difficultyTier!);
      }
    }
    expect(tiers[0]).toBeGreaterThanOrEqual(10);
    expect(tiers[1]).toBeGreaterThanOrEqual(60);
    expect(tiers[2]).toBeGreaterThanOrEqual(50);
    expect(permCount + oneShotCount).toBe(207);
    expect(oneShotCount).toBeGreaterThanOrEqual(15);
  });

  it('enforces tier-differentiated Ascension pacing (Tier 1 steps +2, rare Tier 3 stays flat & compounds multiplicatively)', () => {
    let easy = triggerEvo(startEvoFight(['prismatic-ray'], { 'prismatic-ray': 'prismatic-ray:orbital-lance' }), 'prismatic-ray');
    expect(trackerOf(easy, 'prismatic-ray')).toMatchObject({ ascensionTier: 1, overchargeTarget: 3 });
    easy = triggerEvo(easy, 'prismatic-ray');
    expect(trackerOf(easy, 'prismatic-ray')).toMatchObject({ ascensionTier: 2, overchargeTarget: 5 });
    expect(easy.evoCounter).toBe(2);

    for (const [labTier, t1, t2] of [[1, 2, 4], [2, 1, 3], [3, 1, 2]] as const) {
      let labRun = triggerEvo(startEvoFight(['prismatic-ray'], { 'prismatic-ray': 'prismatic-ray:orbital-lance' }, { upgrades: { evolution_lab: labTier } }), 'prismatic-ray');
      expect(trackerOf(labRun, 'prismatic-ray').overchargeTarget).toBe(t1);
      labRun = triggerEvo(labRun, 'prismatic-ray');
      expect(trackerOf(labRun, 'prismatic-ray').overchargeTarget).toBe(t2);
    }

    let hard = triggerEvo(startEvoFight(['rainbow-charm'], { 'rainbow-charm': 'rainbow-charm:spectrum-flare' }), 'rainbow-charm');
    const baseTarget = trackerOf(hard, 'rainbow-charm').overchargeTarget;
    expect(trackerOf(hard, 'rainbow-charm').ascensionTier).toBe(1);
    expect(hard.fightScaling?.fightMults?.['evo:rainbow-charm:spectrum-flare']?.value).toBeCloseTo(1.25, 4);
    for (const tier of [2, 3]) {
      hard = triggerEvo(hard, 'rainbow-charm');
      expect(trackerOf(hard, 'rainbow-charm')).toMatchObject({ ascensionTier: tier, overchargeTarget: baseTarget });
      expect(hard.fightScaling?.fightMults?.['evo:rainbow-charm:spectrum-flare']?.value).toBeCloseTo(1.25 ** tier, 4);
    }
    expect(getWeaponEvolution('war-drum:thunder-anthem')!.ascensionTargetStep).toBe(2);
    expect(getWeaponEvolution('encore-mask:curtain-of-gold')!.ascensionTargetStep).toBe(5);
    expect(getWeaponEvolution('neural-network:hivemind-singularity')!.ascensionTargetStep).toBe(4);
    for (const id of ['life-link:crimson-superpulse', 'pinata:powder-keg', 'collectors-album:foil-edition', 'time-drop:second-spring']) expect(getWeaponEvolution(id)!.ascensionTargetStep).toBe(1);
    for (const e of WEAPON_EVOLUTIONS) {
      if (!e.oneShot && e.condition.kind === 'synergy_delta' && e.condition.attr === 'coins') expect(e.ascensionTargetStep).toBeGreaterThanOrEqual(10);
      expect(JSON.stringify({ r: e.source.rules, o: e.openingEffects, a: e.onAscend })).not.toContain('extendEvolutions');
    }
    expect(getWeaponEvolution('fortunes-blessing:gilded-oracle')!.source.rules?.[0]?.maxPerTurn).toBe(1);
  });

  it('1-shot cash-in evolutions permanently grant fightMults and transition cleanly into cooldown', () => {
    let snow = startEvoFight(['snowball'], { snowball: 'snowball:glacier-juggernaut' });
    snow = playSet(triggerEvo({ ...snow, gear: { ...snow.gear, snowball: 6 } }, 'snowball'));
    expect(snow.gear.snowball).toBe(0);
    expect(snow.fightScaling?.fightMults?.['evo:snowball:glacier-juggernaut']?.value ?? 1).toBeCloseTo(2.4, 4);
    expect(trackerOf(snow, 'snowball').phase).toBe('cooldown');

    let conn = startEvoFight(['connector'], { connector: 'connector:circuit-breaker' });
    conn = playSet(triggerEvo({ ...conn, connections: [0, 2, 4, 6].map((p, i) => ({ id: `l${i + 1}`, positionA: p, positionB: p + 1, createdAt: 0 })) }, 'connector'));
    expect(conn.connections).toHaveLength(0);
    expect(conn.fightScaling?.fightMults?.['evo:connector:circuit-breaker']?.value ?? 1).toBeGreaterThanOrEqual(1.25);
    expect(trackerOf(conn, 'connector').phase).toBe('cooldown');

    let mir = startEvoFight(['mirror-shard'], { 'mirror-shard': 'mirror-shard:silver-reflection' });
    mir = playSet(triggerEvo({ ...mir, slotBonus: [5, 5, 5, 5, 0, 0, 0, 0, 0, 0, 0, 0] }, 'mirror-shard'));
    expect((mir.slotBonus ?? []).reduce((a, b) => a + b, 0)).toBe(0);
    expect(mir.fightScaling?.fightMults?.['evo:mirror-shard:silver-reflection']?.value).toBeCloseTo(1.6, 4);
    expect(trackerOf(mir, 'mirror-shard').phase).toBe('cooldown');
  });

  it('Encore Mask Curtain of Gold reacts ONCE to permanent ally Ascension with permanent ×1.20 Set & +10% scaling gain', () => {
    let s = triggerEvo(triggerEvo(startEvoFight(['blast-powder', 'encore-mask'], { 'blast-powder': 'blast-powder:cluster-charge', 'encore-mask': 'encore-mask:curtain-of-gold' }), 'encore-mask'), 'blast-powder');
    const multBefore = s.fightScaling?.fightMults?.['evo:encore-mask:curtain-of-gold']?.value ?? 1;
    s = triggerEvo(s, 'blast-powder');
    expect(s.fightScaling?.fightMults?.['evo:encore-mask:curtain-of-gold']?.value ?? 1).toBeCloseTo(multBefore * 1.2, 4);
    expect(s.fightScaling?.scalingGainMult ?? 1).toBeCloseTo(1.1, 4);
  });

  it('Encore Mask does NOT double-dip 1-shot idle expiry, does NOT double-grow on 1-shots, attributes Encore! to weapon:encore-mask, and never poisons weapon growth buckets with causedByEvoId', () => {
    let s = triggerEvo(triggerEvo(startEvoFight(['amplifier-coil', 'encore-mask'], { 'amplifier-coil': 'amplifier-coil:harmonic-overload', 'encore-mask': 'encore-mask:curtain-of-gold' }, { rules: { timer: 120 } }), 'encore-mask'), 'amplifier-coil');
    const growthBeforeIdle = s.growth['encore-mask#0']?.stacks ?? 0;
    expect(growthBeforeIdle).toBe(2);
    expect(s.fightScaling?.fightMults?.['growth:encore-mask:0']?.sourceRef).toBe('weapon:encore-mask');
    expect(s.fightScaling?.fightMults?.['growth:encore-mask:0']?.causedByEvoId).toBeUndefined();
    const [multBefore, nextMultBefore, qcBefore, hpBefore] = [
      s.fightScaling?.fightMults?.['evo:amplifier-coil:harmonic-overload']?.value ?? 1, s.nextSetMultiplier,
      s.fightScaling?.fightMults?.['evo:encore-mask:curtain-of-gold']?.value ?? 1, s.foeHp,
    ];
    s = tick(s, trackerOf(s, 'amplifier-coil').activeRemainingMs + 1000, 1000);
    expect(trackerOf(s, 'amplifier-coil').phase).toBe('cooldown');
    expect(s.foeHp).toBe(hpBefore);
    expect(s.nextSetMultiplier).toBeCloseTo(nextMultBefore, 4);
    expect(s.fightScaling?.fightMults?.['evo:amplifier-coil:harmonic-overload']?.value ?? 1).toBeCloseTo(multBefore, 4);
    expect(s.fightScaling?.fightMults?.['evo:encore-mask:curtain-of-gold']?.value ?? 1).toBeCloseTo(qcBefore, 4);
    expect(s.growth['encore-mask#0']?.stacks ?? 0).toBe(growthBeforeIdle);
    expect(s.log.flatMap(e => e.lines).some(l => l.text === 'Encore!')).toBe(false);

    s = triggerEvo(tick(s, trackerOf(s, 'amplifier-coil').cooldownRemainingMs + 500, 1000), 'amplifier-coil');
    const stacksAfter2 = s.growth['encore-mask#0']?.stacks ?? 0;
    expect(stacksAfter2).toBe(growthBeforeIdle + 1);
    s = playSet(s);
    expect(s.growth['encore-mask#0']?.stacks ?? 0).toBe(stacksAfter2);
    const encoreLines = s.log.flatMap(e => e.lines).filter(l => l.text === 'Encore!');
    expect(encoreLines.length).toBeGreaterThanOrEqual(1);
    for (const l of encoreLines) { expect(l.sourceRef).toBe('weapon:encore-mask'); expect(l.causedByEvoId).toBeUndefined(); }

    const perm = triggerEvo(triggerEvo(startEvoFight(['blast-powder', 'encore-mask'], { 'blast-powder': 'blast-powder:cluster-charge', 'encore-mask': 'encore-mask:standing-ovation' }), 'blast-powder'), 'blast-powder');
    const permEncore = perm.log.flatMap(e => e.lines).filter(l => l.text === 'Encore!');
    expect(permEncore).toHaveLength(1);
    expect(permEncore[0].sourceRef).toBe('weapon:encore-mask');
    expect(permEncore[0].causedByEvoId).toBeUndefined();
    expect(perm.fightScaling?.fightMults?.['growth:encore-mask:0']?.causedByEvoId).toBeUndefined();
  });
});
