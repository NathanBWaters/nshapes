import { getLevel } from '@/adventure/data/levels';
import { createNewSave } from '@/adventure/progress';
import { allSets } from '@/adventure/engine/sets';
import { createRun, runReducer, type RunAction } from '@/adventure/engine/run';
import { FightRecorder } from '@/adventure/engine/replay';
import {
  ATTRIBUTION_CATEGORY_ORDER,
  ATTRIBUTION_PILLAR_ORDER,
  FOUR_PILLAR_ORDER,
  SCALING_ORIGIN_ORDER,
  attributeRunLog,
  buildPostHogBalanceBreakdown,
  computeInBattleScalingCurve,
  detectAndPairCoopFights,
  replayAndAttributeFight,
  replaySpireFight,
  resolveEncounterBudget,
  spireReplayParamsFromEvent,
  type BreakdownFightRow,
} from '@/analytics/posthogBreakdown';
import { SUMMIT_HP_CURVE, generateSpireEncounter } from '@/spire/data/encounters';
import {
  SPIRE_FIGHT_FEATURES,
  computeSpireSummitScaling,
  spireEncounterToLevel,
  spireRunOverrides,
  spireRunToVirtualSave,
} from '@/spire/engine/bridge';
import {
  claimRewardWeapon,
  completeSpireBattle,
  createSpireRun,
  rerollRewardWeapons,
  selectSpireNode,
  shopBuyWeapon,
  shopReroll,
} from '@/spire/engine/runState';
import { createRng } from '@/adventure/engine/rng';
import { battleRecord } from '@/adventure/history';
import { fightEventProps } from '@/analytics/fightEvent';
import { CURRENT_BALANCE_ERA } from '@/analytics/balanceEras';
import { resolveRunReliefOptions } from '@/adventure/data/relief';

describe('posthogBreakdown engine', () => {
  it('resolves canonical Adventure and Starfall Summit encounter budgets', () => {
    // Adventure World 1 moves-only level (1-2)
    const lvl12 = getLevel('1-2');
    const b12 = resolveEncounterBudget({
      mode: 'adventure',
      levelId: '1-2',
      foeMaxHp: lvl12.foes[0].hp,
    });
    expect(b12.timeSlottedSec).toBeNull();
    expect(b12.movesSlotted).toBe(lvl12.rules.moves ?? null);
    expect(b12.expected1pHp).toBe(lvl12.foes[0].hp);
    expect(b12.requiredDpm).toBeNull();

    // Adventure World 3 timed level (3-7) — includes LONG_ROUNDS 1.25x timer
    const lvl37 = getLevel('3-7');
    const b37 = resolveEncounterBudget({
      mode: 'adventure',
      levelId: '3-7',
      foeMaxHp: lvl37.foes[0].hp,
    });
    expect(b37.timeSlottedSec).toBe(lvl37.rules.timer);
    expect(b37.movesSlotted).toBeNull();
    expect(b37.requiredDpm).toBeCloseTo(lvl37.foes[0].hp / ((lvl37.rules.timer ?? 1) / 60), 1);

    // Unknown legacy level ID does not throw
    const bLegacy = resolveEncounterBudget({
      mode: 'adventure',
      levelId: '99-99',
      foeMaxHp: 900,
    });
    expect(bLegacy.timeSlottedSec).toBeNull();
    expect(bLegacy.expected1pHp).toBeNull();

    // Starfall Summit Act 3 Boss A0 & A4 (8% shorter timer at A4)
    const bSpireA0 = resolveEncounterBudget({
      mode: 'spire',
      levelId: 'spire-3-22-enc-a3-r6-c1',
      foeMaxHp: SUMMIT_HP_CURVE[3].boss,
      spireAct: 3,
      spireAscension: 0,
      spireNodeKind: 'boss',
    });
    const expectedA3BossTimer = SUMMIT_HP_CURVE[3].timer + 20;
    expect(bSpireA0.timeSlottedSec).toBe(expectedA3BossTimer);
    expect(bSpireA0.expected1pHp).toBe(SUMMIT_HP_CURVE[3].boss);
    expect(bSpireA0.spireRow).toBe(6);

    const bSpireA4 = resolveEncounterBudget({
      mode: 'spire',
      levelId: 'spire-3-22-enc-a3-r6-c1',
      foeMaxHp: SUMMIT_HP_CURVE[3].boss,
      spireAct: 3,
      spireAscension: 4,
      spireNodeKind: 'boss',
    });
    expect(bSpireA4.timeSlottedSec).toBe(Math.max(60, Math.round(expectedA3BossTimer * 0.92)));
  });

  it('detects and pairs 2P Co-Op Summit fights while leaving 1P solo fights unpaired', () => {
    const makeSpireRow = (over: Partial<BreakdownFightRow>): BreakdownFightRow => ({
      fightId: 'f-1',
      playerCode: 'P01',
      timestampMs: 1_700_000_000_000,
      timestampIso: '2026-12-03T12:00:00.000Z',
      env: 'prod',
      appVersion: '0.1.243',
      eraId: 'E33',
      mode: 'spire',
      isCoop: false,
      coopPairId: null,
      levelId: 'spire-3-22-enc-a3-r6-c1',
      levelName: "Kraken's Grasp",
      levelOrder: 22,
      world: 3,
      boss: true,
      practice: false,
      tailwindActive: false,
      cauldronWager: 0,
      spireAct: 3,
      spireFloor: 22,
      spireAscension: 0,
      spireNodeKind: 'boss',
      fighter: 'Emperor Penguin',
      foe: "Kraken's Grasp",
      outcome: 'won',
      stars: 2,
      durationMs: 90_000,
      durationSec: 90,
      sets: 13,
      mistakes: 1,
      helpedSets: 0,
      hintsUsed: 2,
      gracesUsed: 0,
      medianFindMs: 3200,
      maxDroughtMs: 8000,
      damage: 3600,
      setHitDamage: 2600,
      triggeredDamage: 1000,
      triggeredDamageShare: 0.278,
      biggestHit: 900,
      biggestHitShare: 0.25,
      peakBaseDamage: 80,
      synergyScoreTotal: 25,
      dpm: 2400,
      damagePerSet: 277,
      foeMaxHp: 5163,
      foeHpLeft: 0,
      foeHpPctLeft: 0,
      timeSlottedSec: 140,
      movesSlotted: null,
      timeUsedPct: 0.643,
      requiredDpm: 2212.7,
      dpmRatio: 1.085,
      damageToHpRatio: 0.697,
      setsNeededEstimate: 18.6,
      weapons: ['rainbow-charm', 'blast-powder'],
      evolutionsForged: [],
      equippedEvolutions: {},
      spireWeaponLevels: {},
      funRating: 'up',
      funTags: [],
      attribution: {
        fidelity: 'telemetry_only',
        recordedDamage: 3600,
        replayedDamage: 0,
        replayDiffPct: null,
        replayedSets: 0,
        pillarDamage: { passives: 0, weapons: 0, evolutions: 0, core_match: 0 },
        fourPillarDamage: {
          passives: 0,
          base_weapons: 0,
          base_evolutions: 0,
          long_term_scaling: 0,
          core_match: 0,
        },
        scalingOriginDamage: {
          from_evolutions: 0,
          from_weapons: 0,
          from_passives: 0,
          from_summit: 0,
          from_board_other: 0,
        },
        inBattleCurve: {
          sets: [],
          setCount: 0,
          firstSetDamage: 0,
          lastSetDamage: 0,
          peakSetDamage: 0,
          q1AvgDamage: 0,
          q4AvgDamage: 0,
          q4ToQ1Ratio: null,
          peakToFirstRatio: null,
          startMult: 1,
          endMult: 1,
          peakMult: 1,
          perSetGrowthFactor: null,
        },
        coreMatchBreakdown: { base_cards: 0, encounter_mechanics: 0, card_holo_slot_power: 0, workshop: 0, other_core: 0 },
        categoryDamage: {
          base_cards: 0,
          card_power: 0,
          slot_power: 0,
          weapons_flat: 0,
          evolutions_flat: 0,
          skill_tree: 0,
          fighter_passive: 0,
          workshop: 0,
          synergy_hooks: 0,
          other_flat: 0,
          multipliers: 0,
          post_mult_extras: 0,
          triggered_weapons: 0,
          triggered_evos: 0,
          triggered_passives: 0,
          triggered_fire_collateral: 0,
          triggered_other: 0,
        },
        multBreakdown: {},
        sourceDamage: {},
      },
      ...over,
    });

    const p1 = makeSpireRow({ fightId: 'coop-a', playerCode: 'P01', fighter: 'Emperor Penguin', damage: 3600 });
    const p2 = makeSpireRow({
      fightId: 'coop-b',
      playerCode: 'P02',
      fighter: 'Axolotl',
      damage: 1800,
      sets: 18,
      dpm: 1200,
      timestampMs: 1_700_000_005_000,
    });
    const solo = makeSpireRow({
      fightId: 'solo-c',
      playerCode: 'P03',
      levelId: 'spire-1-2-enc-a1-r1-c0',
      foeMaxHp: 172,
      damage: 180,
      timestampMs: 1_700_000_900_000,
    });

    const duos = detectAndPairCoopFights([p1, p2, solo], new Map());
    expect(duos).toHaveLength(1);
    expect(p1.isCoop).toBe(true);
    expect(p2.isCoop).toBe(true);
    expect(solo.isCoop).toBe(false);
    expect(duos[0].combinedDamage).toBe(5400);
    expect(duos[0].carrySkewRatio).toBe(2);
    expect(duos[0].players[0].sharePct).toBeCloseTo(66.7, 1);
    expect(duos[0].players[1].sharePct).toBeCloseTo(33.3, 1);
  });

  it('replays a FightRecorder tape and conserves exact replayedDamage across attribution categories', () => {
    const level = getLevel('2-3');
    const save = {
      ...createNewSave(),
      selectedFighter: 'Orange Tabby' as const,
      armory: ['odd-one-out', 'blast-powder', 'rainbow-charm'],
      charms: ['odd-one-out', 'blast-powder'],
      upgrades: { heavy_hitter: 2 },
    };
    const seed = 424242;
    const rec = new FightRecorder(seed);
    let state = createRun(level, save, { seed, relief: resolveRunReliefOptions(level, save) });

    const dispatch = (action: RunAction) => {
      rec.record(action, state);
      state = runReducer(state, action);
    };

    for (let step = 0; step < 6 && state.status === 'playing'; step++) {
      dispatch({ type: 'TICK', ms: 1000 });
      const cards = allSets(state.board, state.attributes)[0];
      if (cards && cards.length >= 3) {
        dispatch({ type: 'MATCH', cards });
      } else {
        dispatch({ type: 'REPLACE', ids: state.board.slice(0, 3).map(c => c.id) });
      }
    }

    const attr = replayAndAttributeFight({
      mode: 'adventure',
      levelId: level.id,
      foe: state.foeName,
      foeMaxHp: state.foeMaxHp,
      maxHearts: state.maxHearts,
      spireAct: null,
      spireNodeKind: null,
      timeSlottedSec: level.rules.timer ?? null,
      spireWeaponLevels: {},
      recordedDamage: state.totalDamage,
      weapons: state.weapons.map(w => w.id),
      save,
      recording: rec.toJSON(),
    });

    expect(attr.fidelity).toBe('exact');
    expect(attr.replayDiffPct).toBe(0);
    expect(attr.replayedDamage).toBeCloseTo(state.totalDamage, 1);

    const catSum = ATTRIBUTION_CATEGORY_ORDER.reduce((s, k) => s + attr.categoryDamage[k], 0);
    expect(catSum).toBeCloseTo(attr.replayedDamage, 1);
    const pillarSum = ATTRIBUTION_PILLAR_ORDER.reduce((s, k) => s + attr.pillarDamage[k], 0);
    expect(pillarSum).toBeCloseTo(attr.replayedDamage, 1);
    expect(attr.pillarDamage.passives).toBeGreaterThan(0); // Orange Tabby Scrappy
    expect(attr.pillarDamage.weapons).toBeGreaterThan(0); // Blast Powder / Rainbow Charm
    expect(attr.coreMatchBreakdown.workshop).toBeGreaterThan(0); // Heavy Hitter Lv2
    expect(attr.categoryDamage.base_cards).toBeGreaterThan(0);
  });

  it('disentangles Passives, Weapons, and Evolutions cleanly across flat, mult, and post-match effects', () => {
    const attr = attributeRunLog(
      [
        {
          t: 4000,
          wave: 0,
          kind: 'set',
          damage: 100,
          setDamage: 70,
          coins: 0,
          hearts: 4,
          heartsDelta: 0,
          foeHp: 100,
          foeMaxHp: 200,
          set: {
            cards: 6,
            baseCards: 6,
            collateral: {},
            flatBonus: 14,
            flatItems: [
              { label: 'Scrappy', amount: 8, note: '+4 base + 1 missing heart' },
              { label: 'Odd one out', amount: 6, sourceRef: 'weapon:odd-one-out' },
            ],
            multiplier: 3.5,
            multItems: [
              { label: 'Rainbow Charm', amount: 2.0, sourceRef: 'weapon:rainbow-charm' },
              { label: 'Hot Streak', amount: 1.75, note: 'max Combo passive' },
            ],
            rainbow: true,
            extra: 0,
            hit: 70,
            diffTraits: 3,
            graceUsed: false,
            sinceLastMs: 4000,
            combo: 2,
          },
          lines: [
            { type: 'blast', amount: 15, sourceRef: 'weapon:blast-powder' },
            { type: 'hit', amount: 15, sourceRef: 'evo:blast-powder:cluster-charge', text: 'Cluster Charge!' },
          ],
        },
      ],
      ['odd-one-out', 'rainbow-charm', 'blast-powder']
    );

    const pillarSum = ATTRIBUTION_PILLAR_ORDER.reduce((s, k) => s + attr.pillarDamage[k], 0);
    expect(pillarSum).toBeCloseTo(100, 1);
    expect(attr.pillarDamage.passives).toBeGreaterThan(20); // Scrappy flat + Hot Streak mult
    expect(attr.pillarDamage.weapons).toBeGreaterThan(30); // Odd one out + Rainbow mult + Blast Powder follow-up
    expect(attr.pillarDamage.evolutions).toBeCloseTo(15, 1); // Cluster Charge follow-up
    expect(attr.pillarDamage.core_match).toBeCloseTo(6, 1); // Base 6-pt cards only
  });

  it('builds a full breakdown report with pacing verdicts and anonymized players', () => {
    const ver = CURRENT_BALANCE_ERA.minVersion;
    const events: Record<string, unknown>[] = [
      // Level 2-1: 2 fast CRUSHED wins
      ...[0, 1].map(i => ({
        event: 'fight_ended',
        distinct_id: `secret-raw-id-${i}`,
        timestamp: `2026-12-03T10:0${i}:00.000Z`,
        properties: {
          fight_id: `crush-${i}`,
          app_version: ver,
          env: 'prod',
          mode: 'adventure',
          level_id: '2-1',
          level_name: 'Sunny Patch',
          level_order: 8,
          world: 2,
          fighter: 'Corgi',
          foe: 'Mud Crab',
          outcome: 'won',
          stars: 3,
          duration_ms: 25_000,
          damage: 450,
          triggered_damage: 150,
          biggest_hit: 200,
          dpm: 1080,
          sets: 6,
          mistakes: 0,
          helped_sets: 0,
          foe_max_hp: 300,
          foe_hp_left: 0,
          foe_hp_pct_left: 0,
          weapons: ['blast-powder'],
          evolutions_forged: [],
          fun_rating: 'up',
          fun_tags: ['great_build'],
        },
      })),
      // Level 4-4: 2 TIMEOUT_WALL fights (survived 1-star)
      ...[0, 1].map(i => ({
        event: 'fight_ended',
        distinct_id: `secret-raw-id-${i}`,
        timestamp: `2026-12-03T11:0${i}:00.000Z`,
        properties: {
          fight_id: `wall-${i}`,
          app_version: ver,
          env: 'prod',
          mode: 'adventure',
          level_id: '4-4',
          level_name: 'Frost Peak',
          level_order: 24,
          world: 4,
          fighter: 'Sly Fox',
          foe: 'Ice Golem',
          outcome: 'survived',
          stars: 1,
          duration_ms: 100_000,
          damage: 650,
          triggered_damage: 130,
          biggest_hit: 150,
          dpm: 390,
          sets: 14,
          mistakes: 2,
          helped_sets: 0,
          foe_max_hp: 1400,
          foe_hp_left: 750,
          foe_hp_pct_left: 0.536,
          weapons: ['snowball', 'mending-charm'],
          evolutions_forged: [],
          fun_rating: 'down',
          fun_tags: ['too_slow'],
        },
      })),
    ];

    const report = buildPostHogBalanceBreakdown(events, { eraScope: 'all', replayFights: false });
    expect(report.inventory.prodFights).toBe(4);
    expect(report.inventory.uniquePlayers).toBe(2);

    const serialized = JSON.stringify(report);
    expect(serialized).not.toContain('secret-raw-id');

    const l21 = report.hpTimeAdventure.find(r => r.key === '2-1');
    const l44 = report.hpTimeAdventure.find(r => r.key === '4-4');
    expect(l21?.verdict).toBe('CRUSHED');
    expect(l44?.verdict).toBe('TIMEOUT_WALL');
  });

  it('conserves 4-pillar provenance damage with zero double-counting on slotBonusItems', () => {
    const slotItem = {
      label: 'Cluster Charge (Slot)',
      amount: 12,
      note: 'permanent damage on matched board slots',
      sourceRef: 'evo:blast-powder:cluster-charge',
      scalingTier: 'scaling' as const,
      causedByEvoId: 'blast-powder:cluster-charge',
    };
    const attr = attributeRunLog(
      [
        {
          t: 6000,
          wave: 0,
          kind: 'set',
          damage: 240,
          setDamage: 200,
          coins: 0,
          hearts: 4,
          heartsDelta: 0,
          foeHp: 800,
          foeMaxHp: 1040,
          set: {
            cards: 14,
            baseCards: 6,
            cardBonus: 8,
            cardPowerItems: [
              {
                label: 'War Drum',
                amount: 6,
                sourceRef: 'weapon:war-drum',
                scalingTier: 'scaling',
              },
              {
                label: 'Card Bonuses',
                amount: 2,
                sourceRef: 'set:card_bonus',
                scalingTier: 'base',
              },
            ],
            slotBonus: 12,
            slotBonusItems: [slotItem],
            collateral: { connected: 10 },
            collateralItems: [
              {
                label: 'Cluster Charge',
                amount: 10,
                sourceRef: 'evo:blast-powder:cluster-charge',
                scalingTier: 'scaling',
                causedByEvoId: 'blast-powder:cluster-charge',
              },
            ],
            flatBonus: 26,
            // Mirrors run.ts: slotBonusItems are ALSO inside flatItems — must NOT double count!
            flatItems: [
              slotItem,
              { label: 'Scrappy', amount: 6, sourceRef: 'passive:scrappy', scalingTier: 'base' },
              { label: 'Odd one out', amount: 8, sourceRef: 'weapon:odd-one-out', scalingTier: 'base' },
            ],
            multiplier: 4.0,
            compoundingMult: 2.5,
            multItems: [
              { label: 'Rainbow Charm', amount: 1.6, sourceRef: 'weapon:rainbow-charm', scalingTier: 'base' },
              { label: 'Summit Resonance', amount: 1.5, sourceRef: 'summit:resonance', scalingTier: 'scaling' },
              {
                label: 'Scaling Stance',
                amount: 1.667,
                sourceRef: 'scaling_passive:tabby_bloodlust',
                scalingTier: 'scaling',
              },
            ],
            rainbow: true,
            extra: 0,
            hit: 200,
            diffTraits: 3,
            graceUsed: false,
            sinceLastMs: 3000,
            combo: 3,
          },
          lines: [
            {
              type: 'hit',
              amount: 25,
              sourceRef: 'evo:blast-powder:cluster-charge',
              scalingTier: 'base',
              text: 'Cluster Charge!',
            },
            {
              type: 'hit',
              amount: 15,
              sourceRef: 'evo:blast-powder:cluster-charge',
              scalingTier: 'scaling',
              causedByEvoId: 'blast-powder:cluster-charge',
              text: 'Cluster Ascended!',
            },
          ],
        },
      ],
      ['war-drum', 'odd-one-out', 'rainbow-charm', 'blast-powder']
    );

    const fourSum = FOUR_PILLAR_ORDER.reduce((s, k) => s + attr.fourPillarDamage[k], 0);
    expect(fourSum).toBeCloseTo(240, 1);

    const originSum = SCALING_ORIGIN_ORDER.reduce((s, k) => s + attr.scalingOriginDamage[k], 0);
    expect(originSum).toBeCloseTo(attr.fourPillarDamage.long_term_scaling, 1);

    // Every pillar received non-zero honest credit (base evo follow-up splits 1/2.5 base, 1.5/2.5 scaling)
    expect(attr.fourPillarDamage.passives).toBeGreaterThan(0);
    expect(attr.fourPillarDamage.base_weapons).toBeGreaterThan(0);
    expect(attr.fourPillarDamage.base_evolutions).toBeCloseTo(10, 1);
    expect(attr.fourPillarDamage.long_term_scaling).toBeGreaterThan(115);
    expect(attr.fourPillarDamage.core_match).toBeCloseTo(8, 1); // 6 baseCards + 2 natural card bonus

    // Scaling origins split honestly across evos, weapons, passives, and Summit resonance
    expect(attr.scalingOriginDamage.from_evolutions).toBeGreaterThan(30);
    expect(attr.scalingOriginDamage.from_weapons).toBeCloseTo(6, 1);
    expect(attr.scalingOriginDamage.from_passives).toBeGreaterThan(30);
    expect(attr.scalingOriginDamage.from_summit).toBeGreaterThan(25);

    // Board-slot power was counted once (12), never doubled (24)
    expect(attr.categoryDamage.slot_power).toBeCloseTo(12, 1);
  });

  it('splits compounded triggered follow-ups (10x blast -> 10% base_weapons / 90% long_term_scaling)', () => {
    const attr = attributeRunLog(
      [
        {
          t: 24_000,
          wave: 0,
          kind: 'set',
          damage: 1_060,
          setDamage: 60,
          coins: 0,
          hearts: 5,
          heartsDelta: 0,
          foeHp: 4_000,
          foeMaxHp: 5_060,
          set: {
            cards: 6,
            baseCards: 6,
            collateral: {},
            flatBonus: 0,
            flatItems: [],
            multiplier: 10,
            compoundingMult: 10,
            multItems: [
              {
                label: 'Cluster Ascension',
                amount: 4,
                sourceRef: 'evo:blast-powder:cluster-charge',
                scalingTier: 'scaling',
                causedByEvoId: 'blast-powder:cluster-charge',
              },
              {
                label: 'Summit Resonance',
                amount: 2.5,
                sourceRef: 'summit:resonance',
                scalingTier: 'scaling',
              },
            ],
            rainbow: false,
            extra: 0,
            hit: 60,
            diffTraits: 2,
            graceUsed: false,
            sinceLastMs: 3000,
            combo: 5,
          },
          lines: [
            {
              type: 'blast',
              amount: 1_000,
              sourceRef: 'weapon:blast-powder',
              scalingTier: 'base',
            },
          ],
        },
      ],
      ['blast-powder']
    );

    const fourSum = FOUR_PILLAR_ORDER.reduce((s, k) => s + attr.fourPillarDamage[k], 0);
    expect(fourSum).toBeCloseTo(1_060, 1);
    const originSum = SCALING_ORIGIN_ORDER.reduce((s, k) => s + attr.scalingOriginDamage[k], 0);
    expect(originSum).toBeCloseTo(attr.fourPillarDamage.long_term_scaling, 1);

    // 1,000 dmg blast under 10x compoundingMult -> 100 base_weapons (10%) + 900 long_term_scaling (90%)
    expect(attr.fourPillarDamage.base_weapons).toBeCloseTo(100, 1);
    expect(attr.fourPillarDamage.long_term_scaling).toBeCloseTo(954, 1); // 54 from set multLift + 900 from blast
    // Scaling origins follow log(4) vs log(2.5) weights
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
      return {
        t: setIdx * 4000,
        wave: 0,
        kind: 'set' as const,
        damage: hit,
        setDamage: hit,
        coins: 0,
        hearts: 5,
        heartsDelta: 0,
        foeHp: Math.max(0, 5000 - hit),
        foeMaxHp: 5000,
        set: {
          cards: 6,
          baseCards: 6,
          collateral: {},
          flatBonus: base - 6,
          flatItems: [
            { label: 'Battle Scaling', amount: Math.max(0, idx * 5), scalingTier: 'scaling' as const },
            { label: 'Odd one out', amount: 4, sourceRef: 'weapon:odd-one-out', scalingTier: 'base' as const },
          ],
          multiplier: mult,
          compoundingMult: mult,
          multItems:
            mult > 1
              ? [{ label: 'Summit Resonance', amount: mult, sourceRef: 'summit:resonance', scalingTier: 'scaling' as const }]
              : [],
          rainbow: false,
          extra: 0,
          hit,
          diffTraits: 2,
          graceUsed: false,
          sinceLastMs: 4000,
          combo: setIdx,
        },
        lines: [],
      };
    });

    const curve = computeInBattleScalingCurve(log, ['odd-one-out']);
    expect(curve.setCount).toBe(12);
    expect(curve.firstSetDamage).toBe(10);
    expect(curve.peakSetDamage).toBeGreaterThan(300);
    expect(curve.q4ToQ1Ratio).not.toBeNull();
    expect(curve.q4ToQ1Ratio!).toBeGreaterThan(10);
    expect(curve.peakToFirstRatio!).toBeGreaterThan(30);
    expect(curve.startMult).toBe(1);
    expect(curve.peakMult).toBeGreaterThan(5);
    expect(curve.perSetGrowthFactor).not.toBeNull();
    expect(curve.perSetGrowthFactor!).toBeGreaterThan(1.25);
    // Scaling share rises as scaling takes over from Set 1 to Set 12
    expect(curve.sets[11].scalingSharePct).toBeGreaterThan(curve.sets[0].scalingSharePct);
  });

  it('builds the Floor 1 -> 22+ exponential Across-Summit Ascension Curve', () => {
    const ver = CURRENT_BALANCE_ERA.minVersion;
    const events: Record<string, unknown>[] = [
      {
        event: 'fight_ended',
        distinct_id: 'p-1',
        timestamp: '2026-12-04T10:00:00.000Z',
        properties: {
          fight_id: 'sp-f1',
          app_version: ver,
          env: 'prod',
          mode: 'spire',
          level_id: 'spire-1-1-enc-a1-r0-c0',
          spire_act: 1,
          spire_floor: 1,
          spire_ascension: 0,
          spire_node_kind: 'skirmish',
          fighter: 'Corgi',
          foe: 'Slime',
          outcome: 'won',
          duration_ms: 40_000,
          damage: 115,
          biggest_hit: 28,
          dpm: 173,
          sets: 9,
          foe_max_hp: 105,
        },
      },
      {
        event: 'fight_ended',
        distinct_id: 'p-1',
        timestamp: '2026-12-04T10:25:00.000Z',
        properties: {
          fight_id: 'sp-f28',
          app_version: ver,
          env: 'prod',
          mode: 'spire',
          level_id: 'spire-4-28-enc-a4-r6-c0',
          spire_act: 4,
          spire_floor: 28,
          spire_ascension: 0,
          spire_node_kind: 'boss',
          fighter: 'Corgi',
          foe: 'Endless Hydra',
          outcome: 'won',
          duration_ms: 110_000,
          damage: 230_000,
          biggest_hit: 64_000,
          dpm: 125_455,
          sets: 12,
          foe_max_hp: 217_000,
        },
      },
    ];

    const report = buildPostHogBalanceBreakdown(events, { eraScope: 'all', replayFights: false });
    const curve = report.summitAscensionCurve;
    // Canonical 21 floors + Endless floor 28 observed in telemetry
    expect(curve.length).toBe(22);
    const f1 = curve.find(r => r.floor === 1)!;
    const f7 = curve.find(r => r.floor === 7)!;
    const f14 = curve.find(r => r.floor === 14)!;
    const f21 = curve.find(r => r.floor === 21)!;
    const f28 = curve.find(r => r.floor === 28)!;

    expect(f1.expected1pHp).toBe(SUMMIT_HP_CURVE[1].start);
    expect(f7.expected1pHp).toBe(SUMMIT_HP_CURVE[1].boss);
    expect(f14.expected1pHp).toBe(SUMMIT_HP_CURVE[2].boss);
    expect(f21.expected1pHp).toBe(SUMMIT_HP_CURVE[3].boss);
    expect(f21.expected1pHp / f1.expected1pHp).toBeGreaterThanOrEqual(500);
    expect(f28.expected1pHp).toBeGreaterThan(f21.expected1pHp * 3);

    expect(f1.fights).toBe(1);
    expect(f1.setsMedian).toBe(9);
    expect(f28.fights).toBe(1);
    expect(f28.peakHitMedian).toBe(64_000);
    expect(f28.setsMedian).toBe(12);
  });

  it('logs Summit cross-floor summitScaling & shop/draft choices on fight_ended and replays Endless fights with exact fidelity', () => {
    const baseRun = createSpireRun('Axolotl', 1, 4242);
    // Simulate a deep Endless Act 5 climb with cross-floor resonance, slot power, Starforge, and Scaling Passive
    const scaledRun = {
      ...baseRun,
      act: 5,
      floor: 38,
      endless: true,
      hearts: 1,
      maxHearts: 1,
      coins: 500,
      startingHints: 4,
      startingGraces: 3,
      extraEvolutionDurationMs: 6000,
      weapons: ['echo-stone', 'chain-reaction', 'amplifier-coil'],
      weaponLevels: { 'echo-stone': 5, 'chain-reaction': 5, 'amplifier-coil': 5 },
      weaponStarforge: { 'echo-stone': 2 },
      equippedEvolutions: {
        'echo-stone': 'echo-stone:lullaby-chime',
        'chain-reaction': 'chain-reaction:feedback-loop',
        'amplifier-coil': 'amplifier-coil:harmonic-overload',
      },
      unlockedEvolutions: [
        'echo-stone:lullaby-chime',
        'chain-reaction:feedback-loop',
        'amplifier-coil:harmonic-overload',
      ],
      scalingPassive: 'axolotl_prophetic_tide' as const,
      summitScalingRateMult: 1.811,
      summitResonanceMult: 2.441,
      summitSlotPower: 9,
      awakenedEvoIds: [
        'echo-stone:lullaby-chime',
        'chain-reaction:feedback-loop',
        'amplifier-coil:harmonic-overload',
      ],
      skillNodes: ['axolotl-glass-1', 'axolotl-0-2', 'axolotl-0-10'],
      pendingChoices: {
        offered: ['cascade-core', 'temporal-rift', 'seeker-lens'],
        picked: ['temporal-rift'],
        bought: ['seeker-lens'],
        rerolls: 2,
      },
    };

    const enc = generateSpireEncounter({
      act: 5,
      row: 3,
      kind: 'elite',
      ascension: 1,
      rng: createRng(9911),
      id: 'enc-a5-r3-c1',
    });
    const level = spireEncounterToLevel(scaledRun, enc);
    const save = spireRunToVirtualSave(scaledRun);
    const overrides = spireRunOverrides(scaledRun);
    const seed = 133799;
    let st = createRun(level, save, {
      seed,
      features: new Set(SPIRE_FIGHT_FEATURES),
      overrides,
    });
    const rec = new FightRecorder(seed);
    const step = (action: RunAction) => {
      rec.record(action, st);
      st = runReducer(st, action);
    };
    for (let i = 0; i < 6 && st.status === 'playing'; i++) {
      step({ type: 'TICK', ms: 1000 });
      const sets = allSets(st.board, st.level.rules.attributes);
      if (sets.length === 0) break;
      const picked = sets[0];
      step({ type: 'MATCH', cards: picked });
      if (st.replacing.length > 0) step({ type: 'REPLACE', ids: [...st.replacing] });
    }
    step({ type: 'TICK', ms: 500 });

    const record = {
      ...battleRecord(level, st, { at: 1_760_000_000_000, fightId: 'spire-endless-exact-1' }),
      outcome: 'won' as const,
    };
    const summitScaling = computeSpireSummitScaling(scaledRun);
    expect(summitScaling).toBeDefined();
    const props = fightEventProps(
      level,
      st,
      record,
      { recording: rec.toJSON(), save, choices: rec.choicesJSON() },
      {
        fightId: 'spire-endless-exact-1',
        spire: {
          runId: scaledRun.id,
          act: scaledRun.act,
          floor: scaledRun.floor,
          ascension: scaledRun.ascension,
          endless: scaledRun.endless,
          nodeKind: enc.kind,
          weaponLevels: scaledRun.weaponLevels,
          parries: st.parriesLanded,
          perfectParries: st.perfectParriesLanded,
          summitScaling,
          scalingPassive: scaledRun.scalingPassive,
          startingHearts: scaledRun.hearts,
          startingHints: scaledRun.startingHints,
          startingGraces: scaledRun.startingGraces,
          boardSize: enc.boardSize,
          timerSec: Math.max(45, enc.timer),
          extraEvolutionDurationMs: scaledRun.extraEvolutionDurationMs,
          extraEvolutionChargeBonus: scaledRun.extraEvolutionChargeBonus,
          choices: scaledRun.pendingChoices,
        },
      }
    );

    expect(props.spire_summit_scaling).toEqual(summitScaling);
    expect(props.spire_scaling_passive).toBe('axolotl_prophetic_tide');
    expect(props.weapons_offered).toEqual(['cascade-core', 'temporal-rift', 'seeker-lens']);
    expect(props.weapons_picked).toEqual(['temporal-rift']);
    expect(props.weapons_bought).toEqual(['seeker-lens']);
    expect(props.shop_rerolls).toBe(2);

    const rawEvent = {
      event: 'fight_ended',
      distinct_id: 'player-endless',
      timestamp: '2026-12-07T10:00:00.000Z',
      properties: {
        ...props,
        env: 'prod',
        app_version: CURRENT_BALANCE_ERA.minVersion,
        duration_ms: Math.max(15_000, props.duration_ms),
      },
    };
    const report = buildPostHogBalanceBreakdown([rawEvent], { eraScope: 'all', replayFights: true });
    expect(report.fights).toHaveLength(1);
    expect(report.fights[0].attribution.fidelity).toBe('exact');
    expect(report.fights[0].attribution.replayedDamage).toBe(record.damage);

    // Without spire_summit_scaling, the same Endless fight drifts significantly
    const legacyEvent = {
      ...rawEvent,
      properties: { ...rawEvent.properties, spire_summit_scaling: null },
    };
    const legacyReport = buildPostHogBalanceBreakdown([legacyEvent], { eraScope: 'all', replayFights: true });
    expect(legacyReport.fights[0].attribution.replayedDamage).toBeLessThan(record.damage);

    // Verify SpireRun state transitions populate pendingChoices across reward -> reroll -> claim -> shop -> buy
    const shopNode = baseRun.map.nodes.find(n => n.kind === 'shop');
    const row0Combat = baseRun.map.nodes.find(n => n.row === 0 && n.encounter);
    expect(row0Combat).toBeDefined();
    let progressed = selectSpireNode(baseRun, row0Combat!.id);
    const wonDummy: typeof st = { ...st, status: 'won', endReason: 'defeated' };
    progressed = completeSpireBattle(progressed, wonDummy);
    expect(progressed.pendingChoices?.offered.length).toBeGreaterThan(0);
    const offeredBeforeReroll = progressed.pendingChoices!.offered.length;
    progressed = rerollRewardWeapons({ ...progressed, coins: 300 });
    expect(progressed.pendingChoices?.rerolls).toBe(1);
    expect(progressed.pendingChoices!.offered.length).toBeGreaterThan(offeredBeforeReroll);
    const pickedId = progressed.reward!.weaponOptions[0].weaponId;
    progressed = claimRewardWeapon(progressed, 0);
    expect(progressed.pendingChoices?.picked).toContain(pickedId);
    if (shopNode) {
      const shopped = selectSpireNode({ ...progressed, phase: 'map', currentNodeId: null, map: { ...progressed.map, nodes: progressed.map.nodes.map(n => (n.id === shopNode.id ? { ...n, row: 0, visited: false } : n)) } }, shopNode.id);
      const buyId = shopped.shop!.weapons[0].weaponId;
      const afterBuy = shopBuyWeapon({ ...shopped, coins: 999 }, 0);
      expect(afterBuy.pendingChoices?.bought).toContain(buyId);
      const afterReroll = shopReroll(afterBuy);
      expect(afterReroll.pendingChoices?.rerolls).toBe(2);
    }
  });

  it('reproduces 100% identical totalDamage, biggestHit, status, matches, evolutionsTriggered, hearts & coins across multi-act Spire parry/hazard/scaling fights', () => {
    // Panda with Vitality/Max-Hearts gear (+maxHearts), high Ascension (extraHazards + faster Parry),
    // Endless Act 4 biome, custom summitScaling, scalingPassive, extra evo duration/charge, and >25s of combat
    // so Parry windups, hazards, coinMultiplier (1 + act*0.35), and Evolutions all fire during the fight.
    const baseRun = createSpireRun('Panda', 5, 7771);
    const deepRun = {
      ...baseRun,
      act: 4,
      floor: 26,
      ascension: 5,
      endless: true,
      hearts: 6,
      maxHearts: 11,
      coins: 420,
      startingHints: 3,
      startingGraces: 2,
      extraEvolutionDurationMs: 4000,
      extraEvolutionChargeBonus: 1,
      weapons: ['thorn-bush', 'blast-powder', 'greedy-chest', 'war-drum', 'life-vessel'],
      weaponLevels: {
        'thorn-bush': 4,
        'blast-powder': 5,
        'greedy-chest': 3,
        'war-drum': 4,
        'life-vessel': 3,
      },
      weaponStarforge: { 'blast-powder': 2, 'thorn-bush': 1 },
      equippedEvolutions: {
        'thorn-bush': 'thorn-bush:bramble-patch',
        'blast-powder': 'blast-powder:cluster-charge',
        'greedy-chest': 'greedy-chest:treasure-hunt',
        'war-drum': 'war-drum:battle-cadence',
      },
      unlockedEvolutions: [
        'thorn-bush:bramble-patch',
        'blast-powder:cluster-charge',
        'greedy-chest:treasure-hunt',
        'war-drum:battle-cadence',
      ],
      scalingPassive: 'panda_seismic_weight' as const,
      summitScalingRateMult: 1.65,
      summitResonanceMult: 2.15,
      summitSlotPower: 6,
      awakenedEvoIds: ['blast-powder:cluster-charge', 'thorn-bush:bramble-patch'],
      skillNodes: ['panda-0-1', 'panda-0-2', 'panda-0-3'],
    };

    const enc = generateSpireEncounter({
      act: 4,
      row: 4,
      kind: 'elite',
      ascension: 5,
      rng: createRng(5151),
      id: 'enc-a4-r4-c0',
    });
    const level = spireEncounterToLevel(deepRun, enc);
    const save = spireRunToVirtualSave(deepRun);
    const overrides = spireRunOverrides(deepRun);
    const seed = 909091;
    let st = createRun(level, save, {
      seed,
      features: new Set(SPIRE_FIGHT_FEATURES),
      overrides,
    });
    const rec = new FightRecorder(seed);
    const step = (action: RunAction) => {
      rec.record(action, st);
      st = runReducer(st, action);
    };

    // Play 12 sets across ~30s of fight clock to cross Parry calm/windup, hazards, coins, and Evolutions
    for (let i = 0; i < 12 && st.status === 'playing'; i++) {
      step({ type: 'TICK', ms: 1000 });
      step({ type: 'TICK', ms: 1000 });
      step({ type: 'TICK', ms: 500 });
      if (st.status !== 'playing') break;
      const sets = allSets(st.board, st.level.rules.attributes);
      if (sets.length === 0) break;
      step({ type: 'MATCH', cards: sets[0] });
      if (st.replacing.length > 0) step({ type: 'REPLACE', ids: [...st.replacing] });
    }
    step({ type: 'TICK', ms: 500 });

    const record = battleRecord(level, st, { at: 1_760_000_500_000, fightId: 'spire-parity-full-1' });
    const summitScaling = computeSpireSummitScaling(deepRun);
    const props = fightEventProps(
      level,
      st,
      record,
      { recording: rec.toJSON(), save, choices: rec.choicesJSON() },
      {
        fightId: 'spire-parity-full-1',
        spire: {
          runId: deepRun.id,
          act: deepRun.act,
          floor: deepRun.floor,
          ascension: deepRun.ascension,
          endless: deepRun.endless,
          nodeKind: enc.kind,
          weaponLevels: deepRun.weaponLevels,
          parries: st.parriesLanded,
          perfectParries: st.perfectParriesLanded,
          summitScaling,
          scalingPassive: deepRun.scalingPassive,
          startingHearts: deepRun.hearts,
          baseMaxHearts: deepRun.maxHearts,
          startingHints: deepRun.startingHints,
          startingGraces: deepRun.startingGraces,
          boardSize: enc.boardSize,
          timerSec: Math.max(45, enc.timer),
          shadingSurge: enc.shadingSurge,
          hazards: enc.hazards ?? null,
          parry: enc.parry ?? enc.foes[0]?.parry ?? null,
          biome: enc.biome,
          difficulty: enc.difficulty,
          extraEvolutionDurationMs: deepRun.extraEvolutionDurationMs,
          extraEvolutionChargeBonus: deepRun.extraEvolutionChargeBonus,
        },
      }
    );

    // 1. Direct replaySpireFight via spireReplayParamsFromEvent (also exercises stringified HogQL fields)
    const hogqlLikeProps = {
      ...props,
      spire_weapon_levels: JSON.stringify(props.spire_weapon_levels),
      spire_summit_scaling: JSON.stringify(props.spire_summit_scaling),
      spire_hazards: props.spire_hazards ? JSON.stringify(props.spire_hazards) : null,
      spire_parry: props.spire_parry ? JSON.stringify(props.spire_parry) : null,
    };
    const replayParams = spireReplayParamsFromEvent(hogqlLikeProps);
    expect(replayParams).not.toBeNull();
    const replayed = replaySpireFight(replayParams!);
    expect(st.maxHearts).toBeGreaterThan(deepRun.maxHearts);
    expect(replayed.totalDamage).toBe(st.totalDamage);
    expect(replayed.biggestHit).toBe(st.biggestHit);
    expect(replayed.status).toBe(st.status);
    expect(replayed.matches).toBe(st.matches);
    expect(replayed.evolutionsTriggered).toBe(st.evolutionsTriggered);
    expect(replayed.hearts).toBe(st.hearts);
    expect(replayed.maxHearts).toBe(st.maxHearts);
    expect(replayed.coins).toBe(st.coins);

    // 2. Full buildPostHogBalanceBreakdown round-trip exposes exact fidelity & replay metrics
    const rawEvent = {
      event: 'fight_ended',
      distinct_id: 'player-parity',
      timestamp: '2026-12-07T11:00:00.000Z',
      properties: {
        ...props,
        env: 'prod',
        app_version: CURRENT_BALANCE_ERA.minVersion,
        duration_ms: Math.max(15_000, props.duration_ms),
      },
    };
    const breakdown = buildPostHogBalanceBreakdown([rawEvent], { eraScope: 'all', replayFights: true });
    expect(breakdown.fights).toHaveLength(1);
    const attr = breakdown.fights[0].attribution;
    expect(attr.fidelity).toBe('exact');
    expect(attr.replayedDamage).toBe(st.totalDamage);
    expect(attr.replayedBiggestHit).toBe(st.biggestHit);
    expect(attr.replayedStatus).toBe(st.status);
    expect(attr.replayedMatches).toBe(st.matches);
    expect(attr.replayedEvolutions).toBe(st.evolutionsTriggered);

    // 3. Backward compatibility: legacy PostHog events lacking new encounter fields still replay without throwing
    const {
      spire_base_max_hearts: _bmh,
      spire_shading_surge: _ss,
      spire_hazards: _hz,
      spire_parry: _pr,
      spire_biome: _bm,
      spire_difficulty: _df,
      ...legacyProps
    } = props as Record<string, unknown>;
    const legacyEvent = {
      ...rawEvent,
      properties: {
        ...legacyProps,
        env: 'prod',
        app_version: CURRENT_BALANCE_ERA.minVersion,
        duration_ms: Math.max(15_000, props.duration_ms),
      },
    };
    const legacyBreakdown = buildPostHogBalanceBreakdown([legacyEvent], {
      eraScope: 'all',
      replayFights: true,
    });
    expect(legacyBreakdown.fights).toHaveLength(1);
    expect(legacyBreakdown.fights[0].attribution.replayError).toBeUndefined();
    expect(legacyBreakdown.fights[0].attribution.replayedDamage).toBeGreaterThan(0);
  });
});
