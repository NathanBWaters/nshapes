import { getLevel } from '@/adventure/data/levels';
import { createNewSave } from '@/adventure/progress';
import { allSets } from '@/adventure/engine/sets';
import { createRun, runReducer, type RunAction } from '@/adventure/engine/run';
import { FightRecorder } from '@/adventure/engine/replay';
import {
  ATTRIBUTION_CATEGORY_ORDER, ATTRIBUTION_PILLAR_ORDER, FOUR_PILLAR_ORDER, SCALING_ORIGIN_ORDER,
  attributeRunLog, buildPostHogBalanceBreakdown, computeInBattleScalingCurve, detectAndPairCoopFights,
  replayAndAttributeFight, replaySpireFight, resolveEncounterBudget, spireReplayParamsFromEvent,
  type BreakdownFightRow,
} from '@/analytics/posthogBreakdown';
import { SUMMIT_HP_CURVE, generateSpireEncounter } from '@/spire/data/encounters';
import {
  SPIRE_FIGHT_FEATURES, computeSpireSummitScaling, spireEncounterToLevel, spireRunOverrides, spireRunToVirtualSave,
} from '@/spire/engine/bridge';
import {
  claimRewardWeapon, completeSpireBattle, createSpireRun, rerollRewardWeapons, selectSpireNode, shopBuyWeapon, shopReroll,
} from '@/spire/engine/runState';
import { createRng } from '@/adventure/engine/rng';
import { battleRecord } from '@/adventure/history';
import { fightEventProps } from '@/analytics/fightEvent';
import { CURRENT_BALANCE_ERA } from '@/analytics/balanceEras';
import { resolveRunReliefOptions } from '@/adventure/data/relief';
import type { SpireRun } from '@/spire/types';
import { enterSpireNode, makeFightLogSet, makePosthogEvent } from './testUtils/coopSpireTestHarness';

const makeSpireRow = (over: Partial<BreakdownFightRow>): BreakdownFightRow => ({
  fightId: 'f-1', playerCode: 'P01', timestampMs: 1_700_000_000_000, timestampIso: '2026-12-03T12:00:00.000Z',
  env: 'prod', appVersion: '0.1.243', eraId: 'E33', mode: 'spire', isCoop: false, coopPairId: null,
  levelId: 'spire-3-22-enc-a3-r6-c1', levelName: "Kraken's Grasp", levelOrder: 22, world: 3, boss: true,
  practice: false, tailwindActive: false, spireAct: 3, spireFloor: 22, spireAscension: 0,
  spireNodeKind: 'boss', fighter: 'Emperor Penguin', foe: "Kraken's Grasp", outcome: 'won', stars: 2,
  durationMs: 90_000, durationSec: 90, sets: 13, mistakes: 1, helpedSets: 0, hintsUsed: 2, medianFindMs: 3200,
  maxDroughtMs: 8000, damage: 3600, setHitDamage: 2600, triggeredDamage: 1000, triggeredDamageShare: 0.278,
  biggestHit: 900, biggestHitShare: 0.25, peakBaseDamage: 80, synergyScoreTotal: 25, dpm: 2400, damagePerSet: 277,
  foeMaxHp: 5163, foeHpLeft: 0, foeHpPctLeft: 0, timeSlottedSec: 140, movesSlotted: null, timeUsedPct: 0.643,
  requiredDpm: 2212.7, dpmRatio: 1.085, damageToHpRatio: 0.697, setsNeededEstimate: 18.6,
  weapons: ['rainbow-charm', 'blast-powder'], evolutionsForged: [], equippedEvolutions: {}, spireWeaponLevels: {},
  funRating: 'up', funTags: [],
  attribution: {
    fidelity: 'telemetry_only', recordedDamage: 3600, replayedDamage: 0, replayDiffPct: null, replayedSets: 0,
    pillarDamage: { passives: 0, weapons: 0, evolutions: 0, core_match: 0 },
    fourPillarDamage: { passives: 0, base_weapons: 0, base_evolutions: 0, long_term_scaling: 0, core_match: 0 },
    scalingOriginDamage: { from_evolutions: 0, from_weapons: 0, from_passives: 0, from_summit: 0, from_board_other: 0 },
    inBattleCurve: {
      sets: [], setCount: 0, firstSetDamage: 0, lastSetDamage: 0, peakSetDamage: 0, q1AvgDamage: 0, q4AvgDamage: 0,
      q4ToQ1Ratio: null, peakToFirstRatio: null, startMult: 1, endMult: 1, peakMult: 1, perSetGrowthFactor: null,
    },
    coreMatchBreakdown: { base_cards: 0, encounter_mechanics: 0, card_holo_slot_power: 0, workshop: 0, other_core: 0 },
    categoryDamage: {
      base_cards: 0, card_power: 0, slot_power: 0, weapons_flat: 0, evolutions_flat: 0, skill_tree: 0,
      fighter_passive: 0, workshop: 0, synergy_hooks: 0, other_flat: 0, multipliers: 0, post_mult_extras: 0,
      triggered_weapons: 0, triggered_evos: 0, triggered_passives: 0, triggered_fire_collateral: 0, triggered_other: 0,
    },
    multBreakdown: {}, sourceDamage: {},
  },
  ...over,
});

function playAndLogSpireFight(
  scaledRun: SpireRun,
  encCfg: { act: number; row: number; kind: 'elite' | 'skirmish' | 'boss'; ascension: number; rngSeed: number; id: string },
  opts: { seed: number; steps: number; ticksPerStep: number[]; fightId: string; at: number; forceWon?: boolean; includeFullMeta?: boolean },
) {
  const enc = generateSpireEncounter({ ...encCfg, rng: createRng(encCfg.rngSeed) });
  const level = spireEncounterToLevel(scaledRun, enc);
  const save = spireRunToVirtualSave(scaledRun);
  let st = createRun(level, save, { seed: opts.seed, features: new Set(SPIRE_FIGHT_FEATURES), overrides: spireRunOverrides(scaledRun) });
  const rec = new FightRecorder(opts.seed);
  const step = (action: RunAction) => { rec.record(action, st); st = runReducer(st, action); };
  for (let i = 0; i < opts.steps && st.status === 'playing'; i++) {
    for (const ms of opts.ticksPerStep) { step({ type: 'TICK', ms }); if (st.status !== 'playing') break; }
    if (st.status !== 'playing') break;
    const sets = allSets(st.board, st.attributes);
    if (sets.length === 0) break;
    step({ type: 'MATCH', cards: sets[0] });
    if (st.replacing.length > 0) step({ type: 'REPLACE', ids: [...st.replacing] });
  }
  step({ type: 'TICK', ms: 500 });

  const baseRecord = battleRecord(level, st, { at: opts.at, fightId: opts.fightId });
  const record = opts.forceWon ? { ...baseRecord, outcome: 'won' as const } : baseRecord;
  const summitScaling = computeSpireSummitScaling(scaledRun);
  const props = fightEventProps(level, st, record, { recording: rec.toJSON(), save, choices: rec.choicesJSON() }, {
    fightId: opts.fightId,
    spire: {
      runId: scaledRun.id, act: scaledRun.act, floor: scaledRun.floor, ascension: scaledRun.ascension, endless: scaledRun.endless,
      nodeKind: enc.kind, weaponLevels: scaledRun.weaponLevels, parries: st.parriesLanded, perfectParries: st.perfectParriesLanded,
      summitScaling, startingHearts: scaledRun.hearts, startingHints: scaledRun.startingHints, boardSize: enc.boardSize,
      timerSec: Math.max(45, enc.timer), extraEvolutionDurationMs: scaledRun.extraEvolutionDurationMs,
      extraEvolutionChargeBonus: scaledRun.extraEvolutionChargeBonus,
      ...(opts.includeFullMeta
        ? { baseMaxHearts: scaledRun.maxHearts, shadingSurge: enc.shadingSurge, hazards: enc.hazards ?? null, parry: enc.parry ?? enc.foes[0]?.parry ?? null, biome: enc.biome, difficulty: enc.difficulty }
        : { choices: scaledRun.pendingChoices }),
    },
  });
  return { enc, level, save, st, rec, record, summitScaling, props };
}

describe('posthogBreakdown engine', () => {
  it('resolves canonical Adventure and Starfall Summit encounter budgets', () => {
    const lvl12 = getLevel('1-2');
    expect(resolveEncounterBudget({ mode: 'adventure', levelId: '1-2', foeMaxHp: lvl12.foes[0].hp })).toMatchObject({
      timeSlottedSec: null, movesSlotted: lvl12.rules.moves ?? null, expected1pHp: lvl12.foes[0].hp, requiredDpm: null,
    });

    const lvl37 = getLevel('3-7');
    const b37 = resolveEncounterBudget({ mode: 'adventure', levelId: '3-7', foeMaxHp: lvl37.foes[0].hp });
    expect([b37.timeSlottedSec, b37.movesSlotted]).toEqual([lvl37.rules.timer, null]);
    expect(b37.requiredDpm).toBeCloseTo(lvl37.foes[0].hp / ((lvl37.rules.timer ?? 1) / 60), 1);

    expect(resolveEncounterBudget({ mode: 'adventure', levelId: '99-99', foeMaxHp: 900 })).toMatchObject({ timeSlottedSec: null, expected1pHp: null });

    const expectedA3BossTimer = SUMMIT_HP_CURVE[3].timer + 20;
    expect(resolveEncounterBudget({ mode: 'spire', levelId: 'spire-3-22-enc-a3-r6-c1', foeMaxHp: SUMMIT_HP_CURVE[3].boss, spireAct: 3, spireAscension: 0, spireNodeKind: 'boss' })).toMatchObject({
      timeSlottedSec: expectedA3BossTimer, expected1pHp: SUMMIT_HP_CURVE[3].boss, spireRow: 6,
    });
    expect(resolveEncounterBudget({ mode: 'spire', levelId: 'spire-3-22-enc-a3-r6-c1', foeMaxHp: SUMMIT_HP_CURVE[3].boss, spireAct: 3, spireAscension: 4, spireNodeKind: 'boss' }).timeSlottedSec)
      .toBe(Math.max(60, Math.round(expectedA3BossTimer * 0.92)));
  });

  it('detects and pairs 2P Co-Op Summit fights while leaving 1P solo fights unpaired', () => {
    const p1 = makeSpireRow({ fightId: 'coop-a', playerCode: 'P01', fighter: 'Emperor Penguin', damage: 3600 });
    const p2 = makeSpireRow({ fightId: 'coop-b', playerCode: 'P02', fighter: 'Axolotl', damage: 1800, sets: 18, dpm: 1200, timestampMs: 1_700_000_005_000 });
    const solo = makeSpireRow({ fightId: 'solo-c', playerCode: 'P03', levelId: 'spire-1-2-enc-a1-r1-c0', foeMaxHp: 172, damage: 180, timestampMs: 1_700_000_900_000 });

    const duos = detectAndPairCoopFights([p1, p2, solo], new Map());
    expect(duos).toHaveLength(1);
    expect([p1.isCoop, p2.isCoop, solo.isCoop, duos[0].combinedDamage, duos[0].carrySkewRatio]).toEqual([true, true, false, 5400, 2]);
    expect(duos[0].players[0].sharePct).toBeCloseTo(66.7, 1);
    expect(duos[0].players[1].sharePct).toBeCloseTo(33.3, 1);
  });

  it('replays a FightRecorder tape and conserves exact replayedDamage across attribution categories', () => {
    const level = getLevel('2-3');
    const save = {
      ...createNewSave(), selectedFighter: 'Orange Tabby' as const,
      armory: ['odd-one-out', 'blast-powder', 'rainbow-charm'], charms: ['odd-one-out', 'blast-powder'], upgrades: { heavy_hitter: 2 },
    };
    const rec = new FightRecorder(424242);
    let state = createRun(level, save, { seed: 424242, relief: resolveRunReliefOptions(level, save) });
    const dispatch = (action: RunAction) => { rec.record(action, state); state = runReducer(state, action); };

    for (let step = 0; step < 6 && state.status === 'playing'; step++) {
      dispatch({ type: 'TICK', ms: 1000 });
      const cards = allSets(state.board, state.attributes)[0];
      dispatch(cards && cards.length >= 3 ? { type: 'MATCH', cards } : { type: 'REPLACE', ids: state.board.slice(0, 3).map(c => c.id) });
    }

    const attr = replayAndAttributeFight({
      mode: 'adventure', levelId: level.id, foe: state.foeName, foeMaxHp: state.foeMaxHp, maxHearts: state.maxHearts,
      spireAct: null, spireNodeKind: null, timeSlottedSec: level.rules.timer ?? null, spireWeaponLevels: {},
      recordedDamage: state.totalDamage, weapons: state.weapons.map(w => w.id), save, recording: rec.toJSON(),
    });
    expect(attr).toMatchObject({ fidelity: 'exact', replayDiffPct: 0 });
    expect(attr.replayedDamage).toBeCloseTo(state.totalDamage, 1);
    expect(ATTRIBUTION_CATEGORY_ORDER.reduce((s, k) => s + attr.categoryDamage[k], 0)).toBeCloseTo(attr.replayedDamage, 1);
    expect(ATTRIBUTION_PILLAR_ORDER.reduce((s, k) => s + attr.pillarDamage[k], 0)).toBeCloseTo(attr.replayedDamage, 1);
    for (const v of [attr.pillarDamage.passives, attr.pillarDamage.weapons, attr.coreMatchBreakdown.workshop, attr.categoryDamage.base_cards]) {
      expect(v).toBeGreaterThan(0);
    }
  });

  it('disentangles Passives, Weapons, and Evolutions cleanly across flat, mult, and post-match effects', () => {
    const attr = attributeRunLog([makeFightLogSet({
      t: 4000, damage: 100, setDamage: 70, coins: 0, foeHp: 100, foeMaxHp: 200,
      lines: [
        { type: 'blast', amount: 15, sourceRef: 'weapon:blast-powder' },
        { type: 'hit', amount: 15, sourceRef: 'evo:blast-powder:cluster-charge', text: 'Cluster Charge!' },
      ],
    }, {
      cards: 6, baseCards: 6, flatBonus: 14, multiplier: 3.5, rainbow: true, hit: 70, diffTraits: 3, sinceLastMs: 4000, combo: 2,
      flatItems: [
        { label: 'Scrappy', amount: 8, note: '+4 base + 1 missing heart' },
        { label: 'Odd one out', amount: 6, sourceRef: 'weapon:odd-one-out' },
      ],
      multItems: [
        { label: 'Rainbow Charm', amount: 2.0, sourceRef: 'weapon:rainbow-charm' },
        { label: 'Hot Streak', amount: 1.75, note: 'max Combo passive' },
      ],
    })], ['odd-one-out', 'rainbow-charm', 'blast-powder']);

    expect(ATTRIBUTION_PILLAR_ORDER.reduce((s, k) => s + attr.pillarDamage[k], 0)).toBeCloseTo(100, 1);
    expect(attr.pillarDamage.passives).toBeGreaterThan(20);
    expect(attr.pillarDamage.weapons).toBeGreaterThan(30);
    expect(attr.pillarDamage.evolutions).toBeCloseTo(15, 1);
    expect(attr.pillarDamage.core_match).toBeCloseTo(6, 1);
  });

  it('builds a full breakdown report with pacing verdicts and anonymized players', () => {
    const events = [
      ...[0, 1].map(i => makePosthogEvent({
        fight_id: `crush-${i}`, level_id: '2-1', level_name: 'Sunny Patch', level_order: 8, world: 2, fighter: 'Corgi',
        foe: 'Mud Crab', outcome: 'won', stars: 3, duration_ms: 25_000, damage: 450, triggered_damage: 150, biggest_hit: 200,
        dpm: 1080, sets: 6, mistakes: 0, foe_max_hp: 300, foe_hp_left: 0, foe_hp_pct_left: 0, weapons: ['blast-powder'],
        fun_rating: 'up', fun_tags: ['great_build'],
      }, { distinct_id: `secret-raw-id-${i}`, timestamp: `2026-12-03T10:0${i}:00.000Z` })),
      ...[0, 1].map(i => makePosthogEvent({
        fight_id: `wall-${i}`, level_id: '4-4', level_name: 'Frost Peak', level_order: 24, world: 4, fighter: 'Sly Fox',
        foe: 'Ice Golem', outcome: 'survived', stars: 1, duration_ms: 100_000, damage: 650, triggered_damage: 130, biggest_hit: 150,
        dpm: 390, sets: 14, mistakes: 2, foe_max_hp: 1400, foe_hp_left: 750, foe_hp_pct_left: 0.536, weapons: ['snowball', 'mending-charm'],
        fun_rating: 'down', fun_tags: ['too_slow'],
      }, { distinct_id: `secret-raw-id-${i}`, timestamp: `2026-12-03T11:0${i}:00.000Z` })),
    ];

    const report = buildPostHogBalanceBreakdown(events, { eraScope: 'all', replayFights: false });
    expect(report.inventory).toMatchObject({ prodFights: 4, uniquePlayers: 2 });
    expect(JSON.stringify(report)).not.toContain('secret-raw-id');
    expect(report.hpTimeAdventure.find(r => r.key === '2-1')?.verdict).toBe('CRUSHED');
    expect(report.hpTimeAdventure.find(r => r.key === '4-4')?.verdict).toBe('TIMEOUT_WALL');
  });

  it('conserves 4-pillar provenance damage with zero double-counting on slotBonusItems', () => {
    const slotItem = {
      label: 'Cluster Charge (Slot)', amount: 12, note: 'permanent damage on matched board slots',
      sourceRef: 'evo:blast-powder:cluster-charge', scalingTier: 'scaling' as const, causedByEvoId: 'blast-powder:cluster-charge',
    };
    const attr = attributeRunLog([makeFightLogSet({
      t: 6000, damage: 240, setDamage: 200, coins: 0, foeHp: 800, foeMaxHp: 1040,
      lines: [
        { type: 'hit', amount: 25, sourceRef: 'evo:blast-powder:cluster-charge', scalingTier: 'base', text: 'Cluster Charge!' },
        { type: 'hit', amount: 15, sourceRef: 'evo:blast-powder:cluster-charge', scalingTier: 'scaling', causedByEvoId: 'blast-powder:cluster-charge', text: 'Cluster Ascended!' },
      ],
    }, {
      cards: 14, baseCards: 6, cardBonus: 8, slotBonus: 12, slotBonusItems: [slotItem], collateral: { connected: 10 },
      cardPowerItems: [
        { label: 'War Drum', amount: 6, sourceRef: 'weapon:war-drum', scalingTier: 'scaling' },
        { label: 'Card Bonuses', amount: 2, sourceRef: 'set:card_bonus', scalingTier: 'base' },
      ],
      collateralItems: [{ label: 'Cluster Charge', amount: 10, sourceRef: 'evo:blast-powder:cluster-charge', scalingTier: 'scaling', causedByEvoId: 'blast-powder:cluster-charge' }],
      flatBonus: 26,
      flatItems: [
        slotItem,
        { label: 'Scrappy', amount: 6, sourceRef: 'passive:scrappy', scalingTier: 'base' },
        { label: 'Odd one out', amount: 8, sourceRef: 'weapon:odd-one-out', scalingTier: 'base' },
      ],
      multiplier: 4.0, compoundingMult: 2.5,
      multItems: [
        { label: 'Rainbow Charm', amount: 1.6, sourceRef: 'weapon:rainbow-charm', scalingTier: 'base' },
        { label: 'Summit Resonance', amount: 1.5, sourceRef: 'summit:resonance', scalingTier: 'scaling' },
        { label: 'Scaling Stance', amount: 1.667, sourceRef: 'scaling_passive:tabby_bloodlust', scalingTier: 'scaling' },
      ],
      rainbow: true, hit: 200, diffTraits: 3, sinceLastMs: 3000, combo: 3,
    })], ['war-drum', 'odd-one-out', 'rainbow-charm', 'blast-powder']);

    expect(FOUR_PILLAR_ORDER.reduce((s, k) => s + attr.fourPillarDamage[k], 0)).toBeCloseTo(240, 1);
    expect(SCALING_ORIGIN_ORDER.reduce((s, k) => s + attr.scalingOriginDamage[k], 0)).toBeCloseTo(attr.fourPillarDamage.long_term_scaling, 1);
    expect(attr.fourPillarDamage.passives).toBeGreaterThan(0);
    expect(attr.fourPillarDamage.base_weapons).toBeGreaterThan(0);
    expect(attr.fourPillarDamage.base_evolutions).toBeCloseTo(10, 1);
    expect(attr.fourPillarDamage.long_term_scaling).toBeGreaterThan(115);
    expect(attr.fourPillarDamage.core_match).toBeCloseTo(8, 1);
    expect(attr.scalingOriginDamage.from_evolutions).toBeGreaterThan(30);
    expect(attr.scalingOriginDamage.from_weapons).toBeCloseTo(6, 1);
    expect(attr.scalingOriginDamage.from_passives).toBeGreaterThan(30);
    expect(attr.scalingOriginDamage.from_summit).toBeGreaterThan(25);
    expect(attr.categoryDamage.slot_power).toBeCloseTo(12, 1);
  });

  it('splits compounded triggered follow-ups (10x blast -> 10% base_weapons / 90% long_term_scaling)', () => {
    const attr = attributeRunLog([makeFightLogSet({
      t: 24_000, damage: 1_060, setDamage: 60, coins: 0, hearts: 5, foeHp: 4_000, foeMaxHp: 5_060,
      lines: [{ type: 'blast', amount: 1_000, sourceRef: 'weapon:blast-powder', scalingTier: 'base' }],
    }, {
      cards: 6, baseCards: 6, flatItems: [], multiplier: 10, compoundingMult: 10, hit: 60, sinceLastMs: 3000, combo: 5,
      multItems: [
        { label: 'Cluster Ascension', amount: 4, sourceRef: 'evo:blast-powder:cluster-charge', scalingTier: 'scaling', causedByEvoId: 'blast-powder:cluster-charge' },
        { label: 'Summit Resonance', amount: 2.5, sourceRef: 'summit:resonance', scalingTier: 'scaling' },
      ],
    })], ['blast-powder']);

    expect(FOUR_PILLAR_ORDER.reduce((s, k) => s + attr.fourPillarDamage[k], 0)).toBeCloseTo(1_060, 1);
    expect(SCALING_ORIGIN_ORDER.reduce((s, k) => s + attr.scalingOriginDamage[k], 0)).toBeCloseTo(attr.fourPillarDamage.long_term_scaling, 1);
    expect(attr.fourPillarDamage.base_weapons).toBeCloseTo(100, 1);
    expect(attr.fourPillarDamage.long_term_scaling).toBeCloseTo(954, 1);
    const wEvo = Math.log(4) / (Math.log(4) + Math.log(2.5));
    expect(attr.scalingOriginDamage.from_evolutions).toBeCloseTo(954 * wEvo, 1);
    expect(attr.scalingOriginDamage.from_summit).toBeCloseTo(954 * (1 - wEvo), 1);
  });

  it('computes Set 1 -> Set N in-battle scaling curves (Q4/Q1, Peak/Set1, OLS growth)', () => {
    const log = Array.from({ length: 12 }, (_, idx) => {
      const setIdx = idx + 1;
      const mult = Number((1 + idx * 0.45).toFixed(2));
      const base = 10 + idx * 5;
      const hit = Math.round(base * mult);
      return makeFightLogSet({ t: setIdx * 4000, damage: hit, setDamage: hit, coins: 0, hearts: 5, foeHp: Math.max(0, 5000 - hit), foeMaxHp: 5000 }, {
        cards: 6, baseCards: 6, flatBonus: base - 6, multiplier: mult, compoundingMult: mult, hit, sinceLastMs: 4000, combo: setIdx,
        flatItems: [{ label: 'Battle Scaling', amount: Math.max(0, idx * 5), scalingTier: 'scaling' }, { label: 'Odd one out', amount: 4, sourceRef: 'weapon:odd-one-out', scalingTier: 'base' }],
        multItems: mult > 1 ? [{ label: 'Summit Resonance', amount: mult, sourceRef: 'summit:resonance', scalingTier: 'scaling' }] : [],
      });
    });

    const curve = computeInBattleScalingCurve(log, ['odd-one-out']);
    expect(curve).toMatchObject({ setCount: 12, firstSetDamage: 10, startMult: 1 });
    expect(curve.peakSetDamage).toBeGreaterThan(300);
    expect(curve.q4ToQ1Ratio!).toBeGreaterThan(10);
    expect(curve.peakToFirstRatio!).toBeGreaterThan(30);
    expect(curve.peakMult).toBeGreaterThan(5);
    expect(curve.perSetGrowthFactor!).toBeGreaterThan(1.25);
    expect(curve.sets[11].scalingSharePct).toBeGreaterThan(curve.sets[0].scalingSharePct);
  });

  it('builds the Floor 1 -> 22+ exponential Across-Summit Ascension Curve', () => {
    const events = [
      makePosthogEvent({ fight_id: 'sp-f1', mode: 'spire', level_id: 'spire-1-1-enc-a1-r0-c0', spire_act: 1, spire_floor: 1, spire_ascension: 0, spire_node_kind: 'skirmish', fighter: 'Corgi', foe: 'Slime', duration_ms: 40_000, damage: 115, biggest_hit: 28, dpm: 173, sets: 9, foe_max_hp: 105 }, { distinct_id: 'p-1', timestamp: '2026-12-04T10:00:00.000Z' }),
      makePosthogEvent({ fight_id: 'sp-f28', mode: 'spire', level_id: 'spire-4-28-enc-a4-r6-c0', spire_act: 4, spire_floor: 28, spire_ascension: 0, spire_node_kind: 'boss', fighter: 'Corgi', foe: 'Endless Hydra', duration_ms: 110_000, damage: 230_000, biggest_hit: 64_000, dpm: 125_455, sets: 12, foe_max_hp: 217_000 }, { distinct_id: 'p-1', timestamp: '2026-12-04T10:25:00.000Z' }),
    ];

    const curve = buildPostHogBalanceBreakdown(events, { eraScope: 'all', replayFights: false }).summitAscensionCurve;
    expect(curve).toHaveLength(22);
    const [f1, f7, f14, f21, f28] = [1, 7, 14, 21, 28].map(fl => curve.find(r => r.floor === fl)!);
    expect([f1.expected1pHp, f7.expected1pHp, f14.expected1pHp, f21.expected1pHp]).toEqual([SUMMIT_HP_CURVE[1].start, SUMMIT_HP_CURVE[1].boss, SUMMIT_HP_CURVE[2].boss, SUMMIT_HP_CURVE[3].boss]);
    expect(f21.expected1pHp / f1.expected1pHp).toBeGreaterThanOrEqual(500);
    expect(f28.expected1pHp).toBeGreaterThan(f21.expected1pHp * 3);
    expect(f1).toMatchObject({ fights: 1, setsMedian: 9 });
    expect(f28).toMatchObject({ fights: 1, peakHitMedian: 64_000, setsMedian: 12 });
  });

  it('logs Summit cross-floor summitScaling & shop/draft choices on fight_ended and replays Endless fights with exact fidelity', () => {
    const baseRun = createSpireRun('Axolotl', 1, 4242);
    const evos = { 'echo-stone': 'echo-stone:lullaby-chime', 'chain-reaction': 'chain-reaction:feedback-loop', 'amplifier-coil': 'amplifier-coil:harmonic-overload' };
    const evoList = Object.values(evos);
    const scaledRun: SpireRun = {
      ...baseRun, act: 5, floor: 38, endless: true, hearts: 1, maxHearts: 1, coins: 500, startingHints: 4,
      extraEvolutionDurationMs: 6000, weapons: Object.keys(evos),
      weaponLevels: { 'echo-stone': 5, 'chain-reaction': 5, 'amplifier-coil': 5 }, weaponStarforge: { 'echo-stone': 2 },
      equippedEvolutions: evos, unlockedEvolutions: evoList, summitScalingRateMult: 1.811, summitResonanceMult: 2.441,
      summitSlotPower: 9, awakenedEvoIds: evoList,
      pendingChoices: { offered: ['cascade-core', 'temporal-rift', 'seeker-lens'], picked: ['temporal-rift'], bought: ['seeker-lens'], rerolls: 2 },
    };

    const { st, record, summitScaling, props } = playAndLogSpireFight(
      scaledRun, { act: 5, row: 3, kind: 'elite', ascension: 1, rngSeed: 9911, id: 'enc-a5-r3-c1' },
      { seed: 133799, steps: 6, ticksPerStep: [1000], fightId: 'spire-endless-exact-1', at: 1_760_000_000_000, forceWon: true },
    );
    expect(summitScaling).toBeDefined();
    expect(props).toMatchObject({
      spire_summit_scaling: summitScaling, weapons_offered: ['cascade-core', 'temporal-rift', 'seeker-lens'],
      weapons_picked: ['temporal-rift'], weapons_bought: ['seeker-lens'], shop_rerolls: 2,
    });

    const rawEvent = {
      event: 'fight_ended', distinct_id: 'player-endless', timestamp: '2026-12-07T10:00:00.000Z',
      properties: { ...props, env: 'prod', app_version: CURRENT_BALANCE_ERA.minVersion, duration_ms: Math.max(15_000, props.duration_ms) },
    };
    const report = buildPostHogBalanceBreakdown([rawEvent], { eraScope: 'all', replayFights: true });
    expect(report.fights).toHaveLength(1);
    expect(report.fights[0].attribution).toMatchObject({ fidelity: 'exact', replayedDamage: record.damage });

    const legacyReport = buildPostHogBalanceBreakdown([{ ...rawEvent, properties: { ...rawEvent.properties, spire_summit_scaling: null } }], { eraScope: 'all', replayFights: true });
    expect(legacyReport.fights[0].attribution.replayedDamage).toBeLessThan(record.damage);

    const shopNode = baseRun.map.nodes.find(n => n.kind === 'shop');
    const row0Combat = baseRun.map.nodes.find(n => n.row === 0 && n.encounter);
    expect(row0Combat).toBeDefined();
    let progressed = completeSpireBattle(selectSpireNode(baseRun, row0Combat!.id), { ...st, status: 'won', endReason: 'defeated' });
    expect(progressed.pendingChoices?.offered.length).toBeGreaterThan(0);
    const offeredBeforeReroll = progressed.pendingChoices!.offered.length;
    progressed = rerollRewardWeapons({ ...progressed, coins: 300 });
    expect(progressed.pendingChoices?.rerolls).toBe(1);
    expect(progressed.pendingChoices!.offered.length).toBeGreaterThan(offeredBeforeReroll);
    const pickedId = progressed.reward!.weaponOptions[0].weaponId;
    progressed = claimRewardWeapon(progressed, 0);
    expect(progressed.pendingChoices?.picked).toContain(pickedId);
    if (shopNode) {
      const shopped = enterSpireNode({ ...progressed, phase: 'map' }, shopNode);
      const buyId = shopped.shop!.weapons[0].weaponId;
      const afterBuy = shopBuyWeapon({ ...shopped, coins: 999 }, 0);
      expect(afterBuy.pendingChoices?.bought).toContain(buyId);
      expect(shopReroll(afterBuy).pendingChoices?.rerolls).toBe(2);
    }
  });

  it('reproduces 100% identical totalDamage, biggestHit, status, matches, evolutionsTriggered, hearts & coins across multi-act Spire parry/hazard/scaling fights', () => {
    const baseRun = createSpireRun('Panda', 5, 7771);
    const evos = {
      'thorn-bush': 'thorn-bush:bramble-patch', 'blast-powder': 'blast-powder:cluster-charge',
      'greedy-chest': 'greedy-chest:treasure-hunt', 'war-drum': 'war-drum:battle-cadence',
    };
    const deepRun: SpireRun = {
      ...baseRun, act: 4, floor: 26, ascension: 5, endless: true, hearts: 6, maxHearts: 11, coins: 420,
      startingHints: 3, extraEvolutionDurationMs: 4000, extraEvolutionChargeBonus: 1,
      weapons: ['thorn-bush', 'blast-powder', 'greedy-chest', 'war-drum', 'life-vessel'],
      weaponLevels: { 'thorn-bush': 4, 'blast-powder': 5, 'greedy-chest': 3, 'war-drum': 4, 'life-vessel': 3 },
      weaponStarforge: { 'blast-powder': 2, 'thorn-bush': 1 }, equippedEvolutions: evos,
      unlockedEvolutions: Object.values(evos), summitScalingRateMult: 1.65, summitResonanceMult: 2.15,
      summitSlotPower: 6, awakenedEvoIds: ['blast-powder:cluster-charge', 'thorn-bush:bramble-patch'],
    };

    const { st, props } = playAndLogSpireFight(
      deepRun, { act: 4, row: 4, kind: 'elite', ascension: 5, rngSeed: 5151, id: 'enc-a4-r4-c0' },
      { seed: 909091, steps: 12, ticksPerStep: [1000, 1000, 500], fightId: 'spire-parity-full-1', at: 1_760_000_500_000, includeFullMeta: true },
    );

    const replayParams = spireReplayParamsFromEvent({
      ...props,
      spire_weapon_levels: JSON.stringify(props.spire_weapon_levels),
      spire_summit_scaling: JSON.stringify(props.spire_summit_scaling),
      spire_hazards: props.spire_hazards ? JSON.stringify(props.spire_hazards) : null,
      spire_parry: props.spire_parry ? JSON.stringify(props.spire_parry) : null,
    });
    expect(replayParams).not.toBeNull();
    expect(st.maxHearts).toBeGreaterThan(deepRun.maxHearts);
    expect(replaySpireFight(replayParams!)).toMatchObject({
      totalDamage: st.totalDamage, biggestHit: st.biggestHit, status: st.status, matches: st.matches,
      evolutionsTriggered: st.evolutionsTriggered, hearts: st.hearts, maxHearts: st.maxHearts, coins: st.coins,
    });

    const rawEvent = {
      event: 'fight_ended', distinct_id: 'player-parity', timestamp: '2026-12-07T11:00:00.000Z',
      properties: { ...props, env: 'prod', app_version: CURRENT_BALANCE_ERA.minVersion, duration_ms: Math.max(15_000, props.duration_ms) },
    };
    const breakdown = buildPostHogBalanceBreakdown([rawEvent], { eraScope: 'all', replayFights: true });
    expect(breakdown.fights).toHaveLength(1);
    expect(breakdown.fights[0].attribution).toMatchObject({
      fidelity: 'exact', replayedDamage: st.totalDamage, replayedBiggestHit: st.biggestHit,
      replayedStatus: st.status, replayedMatches: st.matches, replayedEvolutions: st.evolutionsTriggered,
    });

    const { spire_base_max_hearts: _a, spire_shading_surge: _b, spire_hazards: _c, spire_parry: _d, spire_biome: _e, spire_difficulty: _f, ...legacyProps } = props as Record<string, unknown>;
    void [_a, _b, _c, _d, _e, _f];
    const legacyBreakdown = buildPostHogBalanceBreakdown(
      [{ ...rawEvent, properties: { ...legacyProps, env: 'prod', app_version: CURRENT_BALANCE_ERA.minVersion, duration_ms: Math.max(15_000, props.duration_ms) } }],
      { eraScope: 'all', replayFights: true },
    );
    expect(legacyBreakdown.fights).toHaveLength(1);
    expect(legacyBreakdown.fights[0].attribution.replayError).toBeUndefined();
    expect(legacyBreakdown.fights[0].attribution.replayedDamage).toBeGreaterThan(0);
  });

  it('replaySpireFight bounds pathological compacted TICK counts and skips non-finite/negative ms safely', () => {
    const run = createSpireRun('Orange Tabby', 0, 1337);
    const save = spireRunToVirtualSave(run);
    const result = replaySpireFight({
      levelId: 'spire-1-1-enc-a1-r0-c0', foe: 'Scout Bloop', foeMaxHp: 100, maxHearts: 8,
      spireAct: 1, spireAscension: 0, spireNodeKind: 'skirmish', timeSlottedSec: 90, spireWeaponLevels: { 'blast-powder': 2 },
      save,
      recording: {
        format: 1, seed: 42,
        actions: [
          { type: 'TICK', ms: -500, n: 10 },
          { type: 'TICK', ms: Number.NaN, n: 10 },
          { type: 'TICK', ms: 100, n: 1_000_000_000 },
        ],
      },
    });
    expect(Number.isFinite(result.elapsedMs)).toBe(true);
    expect(result.elapsedMs).toBeLessThanOrEqual(400_000);
  });
});
