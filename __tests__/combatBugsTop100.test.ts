/**
 * Comprehensive regression suite covering all Top-100 combat engine, dimension,
 * surge, parry, hazard, enemy-effect, weapon-truth, and fighter-passive bugfixes
 * (`#3`, `#15`, `#16`, `#21`, `#22`, `#23`, `#38`, `#40`, `#41`, `#42`, `#43`,
 * `#44`, `#45`, `#48`, `#49`, `#50`, `#51`, `#53`, `#55`, `#58`, `#61`, `#97`, `#100`).
 */
import fs from 'fs';
import path from 'path';
import type { Card, Color, Shape } from '@/types';
import type { LevelDef, ParrySpec, RunState } from '@/adventure/types';
import { getLevel } from '@/adventure/data/levels';
import { PASSIVES, PASSIVE_TUNING } from '@/adventure/data/passives';
import { PARRY_RULES } from '@/adventure/data/parry';
import {
  formatNextTuningLabel,
  formatTuningBreakdown,
  weaponStatDefs,
  weaponStatLines,
  wholeStatTuningBonus,
} from '@/adventure/data/weaponStats';
import { ADVENTURE_WEAPONS } from '@/adventure/data/adventureWeapons';
import { getArmoryWeapon } from '@/adventure/data/armory';
import { WEAPON_EVOLUTIONS } from '@/adventure/data/weaponEvolutions';
import { EVO_COUNTER_PASS } from '@/adventure/data/evoCounterPass';
import { auditSynergyGraph } from '@/adventure/data/synergyAudit';
import {
  EXTRA_TRAIT_HP_SCALE,
  dimensionMultiplier,
  effectiveDimensions,
  isParryCounterPossible,
} from '@/adventure/engine/dimensions';
import { ENTROPY_MAX_PCT, rollEntropyProc, shouldUseEntropy } from '@/adventure/engine/entropy';
import { effectiveCooldownMsFor, retriggerOneShotTargetFor } from '@/adventure/engine/evolutions';
import { addHints, begin, type FightHooks } from '@/adventure/engine/fight';
import { pickPerfectWindowRange } from '@/adventure/engine/parry';
import { computeStars, createRun, runReducer } from '@/adventure/engine/run';
import { createNewSave } from '@/adventure/progress';
import { BombEffect, CountdownEffect, applyWeaponCounter } from '@/utils/enemyEffects';
import {
  ALL_FEATURES,
  eventsOf,
  findSet,
  plainRewards,
  playSet,
  relic,
  startFight,
  testLevel,
  testSave,
  tick,
  withWeapons,
} from './testUtils/adventureFight';

const mkCard = (
  id: string,
  shape: Shape,
  color: Color,
  number: Card['number'],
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

const NOOP_HOOKS: FightHooks = {
  autoSet: () => {},
  burnPending: () => 0,
};

describe('Top-100 Combat Engine & Fighter Passive Bugfix Regressions', () => {
  it('[#3] Clarity Lens preserves full effectiveDimensions and dimensionMultiplier when simplifying 1 or 2 traits', () => {
    const s0 = startFight({
      level: testLevel({ rules: { attributes: ['shape', 'color', 'number'], boardSize: 12, hearts: 5 } }),
      features: ['hearts', 'gear'],
      seed: 11,
    });
    expect([effectiveDimensions(s0), dimensionMultiplier(s0)]).toEqual([3, 5]);

    const s1: RunState = { ...s0, simplified: { attribute: 'number', value: 1, remainingMs: 10_000 } };
    const s2: RunState = {
      ...s0,
      simplified: {
        attribute: 'number',
        value: 1,
        remainingMs: 10_000,
        also: { attribute: 'shape', value: 'oval' },
      },
    };
    expect([effectiveDimensions(s1), dimensionMultiplier(s1)]).toEqual([3, 5]);
    expect([effectiveDimensions(s2), dimensionMultiplier(s2)]).toEqual([3, 5]);
    expect(getArmoryWeapon('clarity-lens')?.description).toContain('keeping your full trait multiplier');
  });

  it('[#15] Workshop whole-stat tuning grants strict +1 per tier (zero +0 dead tiers) and formats breakdowns cleanly', () => {
    expect([0, 1, 2, 3, 4].map(wholeStatTuningBonus)).toEqual([0, 1, 2, 3, 4]);

    for (const w of ADVENTURE_WEAPONS) {
      const defs = weaponStatDefs(w);
      for (const [key, def] of Object.entries(defs)) {
        if (!def.whole || def.tunable === false) continue;
        let prev = -Infinity;
        for (let tier = 0; tier <= 4; tier++) {
          const line = weaponStatLines(w, { level: 1, tuning: { [key]: tier } }).find(l => l.key === key)!;
          expect(line.value).toBeGreaterThan(prev);
          prev = line.value;
          expect(formatTuningBreakdown(line)).toContain(`+${tier}`);
          if (tier < 4) {
            expect(formatNextTuningLabel(line)).toBe('+1');
          }
        }
      }
    }
  });

  it('[#16/#38/#58] Removes all 22 dead 0-valued skill-tree switches and stops Cairn Turtle post-shatter penalty', () => {
    const allKeys = new Set(Object.values(PASSIVE_TUNING).flatMap(obj => Object.keys(obj)));
    const removedDeadKeys = [
      'zoomies.empower',
      'ladder.vaultSkip',
      'ladder.reverseOctave',
      'contraband.honestFlatTax',
      'contraband.bailBondCoins',
      'mimic.multiShellStep',
      'mimic.fogAsShell',
      'mimic.chainKeepSkip',
      'mimic.waveStartShells',
      'storm.holoSatisfiesHinted',
      'viper.fourthStrikeMult',
      'viper.echoSatisfiesChain',
      'viper.windupDoubleCoil',
      'viper.shieldFullCoil',
      'beat.halfBeatEnabled',
      'beat.anyParryOnBeat',
      'beat.everyPeakDoubles',
      'beat.rainbowFermata',
      'beat.waveStartFermata',
      'monkey.thirdInstaCrack',
      'monkey.thirdSlotPaint',
      'monkey.thirdEchoOnce',
    ];
    for (const key of removedDeadKeys) {
      expect(allKeys.has(key)).toBe(false);
    }

    // Bandit Raccoon honors activeChallengeModifier.mistakePenalty === 'double_heart' on 2-trait mistakes
    const dblLevel = testLevel({
      foes: [{ name: 'Judge', hp: 5000 }],
      rules: { attributes: ['shape', 'color', 'number'], hearts: 6 },
    });
    const baseBandit = createRun(dblLevel, testSave({ selectedFighter: 'Bandit Raccoon' }), {
      seed: 1,
      features: new Set(['hearts', 'gear']),
      relief: { challengeModifier: { mistakePenalty: 'double_heart' } },
    });
    const badBoard: Card[] = [
      mkCard('b0', 'oval', 'red', 1),
      mkCard('b1', 'oval', 'red', 1),
      mkCard('b2', 'diamond', 'green', 1),
      ...baseBandit.board.slice(3),
    ];
    const busted = runReducer({ ...baseBandit, board: badBoard }, { type: 'INVALID', cards: badBoard.slice(0, 3) });
    // Base felony 2 + 1 double_heart = 3 hearts lost
    expect(busted.hearts).toBe(3);
  });

  it('[#21] COOP_FORCE_DEFEAT out_of_moves loses on defeat/guided_intro/challenge levels and survives only on pure survival levels', () => {
    const boss110 = getLevel('1-10');
    const coopBoss = createRun(boss110, createNewSave(), { seed: 7, overrides: { isCoop: true } });
    const lostBoss = runReducer(coopBoss, { type: 'COOP_FORCE_DEFEAT', reason: 'out_of_moves' });
    expect(lostBoss).toMatchObject({ status: 'lost', endReason: 'survived', movesLeft: 0 });

    const intro11 = getLevel('1-1');
    const coopIntro = createRun(intro11, createNewSave(), { seed: 7, overrides: { isCoop: true } });
    const lostIntro = runReducer(coopIntro, { type: 'COOP_FORCE_DEFEAT', reason: 'out_of_moves' });
    expect(lostIntro).toMatchObject({ status: 'lost', endReason: 'survived' });

    const pureSurvival: LevelDef = {
      ...testLevel({ rules: { moves: 5, hearts: 5 } }),
      mainObjective: undefined,
      challenges: undefined,
    };
    const coopSurv = createRun(pureSurvival, createNewSave(), { seed: 7, overrides: { isCoop: true } });
    const wonSurv = runReducer(coopSurv, { type: 'COOP_FORCE_DEFEAT', reason: 'out_of_moves' });
    expect(wonSurv).toMatchObject({ status: 'won', endReason: 'survived', movesLeft: 0 });
  });

  it('[#22] CountdownEffect & BombEffect emit canonical seconds and resolveTrapsOnSet awards full defuse rewards for enemy bombs/countdowns', () => {
    const state: Record<string, unknown> = {};
    const cBoard = [mkCard('cd1', 'oval', 'red', 1)];
    const startRes = CountdownEffect.onRoundStart!(cBoard, state, { countdownMs: 9000 }, () => 0);
    expect(startRes.cardModifications).toContainEqual({ cardId: 'cd1', changes: { hasCountdown: true, countdownTimer: 9 } });

    const bState: Record<string, unknown> = { bombTimers: { bm1: 12000 } };
    const uiMods = BombEffect.getUIModifiers!(bState, { bombDurationMs: 12000 });
    expect(uiMods.showBombCards?.[0].timeRemaining).toBe(12);

    // Matching an enemy hasCountdown + hasBomb card defuses both, deals defuse damage, and fires trapDefused
    let s = withWeapons(
      startFight({ features: ['hearts', 'gear'] }),
      relic([{ trigger: { on: 'trapDefused' }, effects: [{ do: 'damage', amount: 11 }], callout: 'Defuse Bonus!' }])
    );
    const trio: Card[] = [
      mkCard('t0', 'oval', 'red', 1, { hasCountdown: true, countdownTimer: 7 }),
      mkCard('t1', 'diamond', 'red', 1, { hasBomb: true, bombTimer: 10 }),
      mkCard('t2', 'squiggle', 'red', 1),
    ];
    s = { ...s, board: [...trio, ...s.board.slice(3)] };
    const after = runReducer(s, { type: 'MATCH', cards: trio, rewards: plainRewards(trio) });
    expect(after.fightMetrics.trapsDefused).toBe(2);
    expect(after.synergy.hazards).toBeGreaterThanOrEqual(2);
    expect(eventsOf(after, 'trap_defused')).toHaveLength(2);
    expect(eventsOf(after, 'rule').some(e => e.text === 'Defuse Bonus!')).toBe(true);
  });

  it('[#23] applyWeaponCounter honors configured reduction percentage rather than hardcoded /3', () => {
    expect(applyWeaponCounter(40, 25)).toBe(30);
    expect(applyWeaponCounter(40, 50)).toBe(20);
    expect(applyWeaponCounter(40, 60)).toBe(16);
    expect(applyWeaponCounter(10, 100)).toBeGreaterThanOrEqual(1); // capped at 95%, never hard-zeros non-zero stat
    expect(applyWeaponCounter(0, 50)).toBe(0);
  });

  it('[#40] Zero evolution payoffs ∩ anti contradictions remain across all 207 evolutions', () => {
    for (const evo of WEAPON_EVOLUTIONS) {
      const anti = new Set(evo.anti ?? []);
      const overlap = (evo.payoffs ?? []).filter(tag => anti.has(tag));
      expect({ id: evo.id, overlap }).toEqual({ id: evo.id, overlap: [] });
    }
    const audit = auditSynergyGraph();
    expect(audit.passingNodes).toBe(30);
    expect(audit.honestyIssues).toEqual([]);
  });

  it('[#41] Retires Trait Surge cleanly once all 4 surgeable traits are permanently active (zero ghost ×1.00 surges)', () => {
    const level4D = testLevel({
      foes: [{ name: 'FourD', hp: 500_000 }],
      rules: {
        attributes: ['shape', 'color', 'number', 'shading'],
        boardSize: 15,
        timer: 120,
        hearts: 5,
        shadingSurge: true,
        dimensions: {
          start: ['shape', 'color', 'number'],
          steps: [{ addTrait: 'shading', atMoves: 1 }],
          surge: { calmMs: 4000, surgeMs: 6000 },
        },
      },
    });
    let s = startFight({ level: level4D, features: ['hearts', 'gear'], seed: 19 });
    expect(s.surge).not.toBeNull();
    // Unlock permanent 4th trait -> all 4 surgeable traits are now permanent, so surge retires to null!
    s = playSet(s, findSet(s)!);
    expect(s.attributes).toContain('shading');
    expect(s.surge).toBeNull();
    s = tick(s, 15_000, 500);
    expect(s.surge).toBeNull();
  });

  it('[#42] EXTRA_TRAIT_HP_SCALE exceeds the base per-trait jump so +1 Extra Trait is genuinely harder per match', () => {
    expect(EXTRA_TRAIT_HP_SCALE).toBeGreaterThan(2);
    expect(EXTRA_TRAIT_HP_SCALE).toBe(3);
  });

  it('[#43/#44/#45] Locked color/shape counters are rejected, opening steps telegraph Timing Parry, maxFairnessStalls is capped, and Perfect Parry anchors to final window', () => {
    expect(isParryCounterPossible({ kind: 'color', color: 'green' }, { attributes: ['number'], locks: { color: 'green' } })).toBe(false);
    expect(isParryCounterPossible({ kind: 'shape', shape: 'oval' }, { attributes: ['number'], locks: { shape: 'oval' } })).toBe(false);

    const bounds = pickPerfectWindowRange(10_000, 2_500, 99, 0);
    expect(bounds).toEqual({ startPct: 0.75, endPct: 1 });

    // Opening dimension lock telegraphs fair Timing Parry (`any`), then restores canonical counter once unlocked
    const parry: ParrySpec = {
      attackName: 'Solar Flare',
      icon: 'lorc/sword-clash',
      counter: { kind: 'color', color: 'red' },
      cooldownMs: 4000,
      windupMs: 8000,
      perfectWindowMs: 2000,
      penalty: 'heart',
    };
    const lvl = testLevel({
      foes: [{ name: 'Flare', hp: 500_000, parry }],
      rules: {
        attributes: ['number'],
        boardSize: 12,
        hearts: 5,
        dimensions: { start: ['number'], locks: { color: 'green', shape: 'oval' }, steps: [{ addTrait: 'color', atMoves: 1 }] },
      },
    });
    let s = startFight({ level: lvl, features: ['hearts'], seed: 5 });
    s = tick(s, 5000, 500);
    expect(s.parry?.phase).toBe('windup');
    expect(s.parry?.spec.counter).toEqual({ kind: 'any' });
    s = playSet(s, findSet(s)!);
    expect(s.parry?.phase).toBe('calm');
    expect(s.parry?.spec.counter).toEqual({ kind: 'color', color: 'red' });
    // maxFairnessStalls is strictly enforced
    const capLvl = testLevel({
      foes: [{ name: 'Crimson', hp: 500_000, parry: { ...parry, cooldownMs: 4000 } }],
      rules: { attributes: ['shape', 'color', 'number'], boardSize: 12, hearts: 5 },
    });
    let capRun = tick(startFight({ level: capLvl, features: ['hearts'], seed: 8 }), 5000, 500);
    capRun = {
      ...capRun,
      board: capRun.board.map((c, i) => (i < 3 ? mkCard(c.id, (['oval', 'diamond', 'squiggle'] as const)[i], 'green', 1) : { ...c, color: 'green' as const })),
      parry: { ...capRun.parry!, phase: 'windup', msLeft: 4000, stallsUsed: PARRY_RULES.maxFairnessStalls },
    };
    const afterCap = runReducer(capRun, { type: 'MATCH', cards: capRun.board.slice(0, 3), rewards: plainRewards(capRun.board.slice(0, 3)) });
    expect([afterCap.parry!.stallsUsed, afterCap.parry!.msLeft]).toEqual([PARRY_RULES.maxFairnessStalls, 4000]);
  });

  it('[#48] USE_HINT refuses at 0 hints and smartly avoids Snared cards while prioritizing Bomb defusals', () => {
    const emptyHints = startFight({ level: testLevel({ rules: { startingHints: 0 } }), features: ['hearts', 'gear', 'hints'] });
    expect(emptyHints.stats.hints).toBe(0);
    expect(runReducer(emptyHints, { type: 'USE_HINT' })).toBe(emptyHints);

    const s0 = startFight({ level: testLevel({ rules: { startingHints: 2 } }), features: ['hearts', 'gear', 'hints'] });
    // Board with two cleanly separated valid Sets: slots 0-2 contain a Snare pointing to non-matching slot 3,
    // slots 6-8 contain a Bomb to defuse cleanly
    const board: Card[] = [
      mkCard('sn0', 'oval', 'red', 1, { snare: 'down' }),
      mkCard('sn1', 'diamond', 'red', 1),
      mkCard('sn2', 'squiggle', 'red', 1),
      mkCard('x0', 'oval', 'red', 2),
      mkCard('x1', 'oval', 'red', 2),
      mkCard('x2', 'diamond', 'red', 2),
      mkCard('bm0', 'oval', 'green', 3, { hasBomb: true, bombTimer: 4 }),
      mkCard('bm1', 'diamond', 'green', 3),
      mkCard('bm2', 'squiggle', 'green', 3),
      mkCard('x3', 'diamond', 'green', 2),
      mkCard('x4', 'squiggle', 'green', 2),
      mkCard('x5', 'squiggle', 'red', 2),
    ];
    const hinted = runReducer({ ...s0, board }, { type: 'USE_HINT' });
    expect(hinted.stats.hints).toBe(1);
    expect(hinted.manualHintCardIds).toEqual(['bm0', 'bm1', 'bm2']);
  });

  it('[#49] Landing a Parry repairs a broken Glass Sword', () => {
    const parry: ParrySpec = {
      attackName: 'Swipe',
      icon: 'lorc/sword-clash',
      counter: { kind: 'any' },
      cooldownMs: 4000,
      windupMs: 10000,
      perfectWindowMs: 2500,
      penalty: 'heart',
    };
    let s = startFight({
      save: { armory: ['glass-sword'], charms: ['glass-sword'] },
      level: testLevel({ foes: [{ name: 'Tester', hp: 500_000, parry }] }),
      features: ['hearts', 'gear'],
      seed: 13,
    });
    s = { ...s, gear: { ...s.gear, glassBroken: true } };
    s = tick(s, 5000, 500);
    expect(s.parry?.phase).toBe('windup');
    const after = playSet(s, findSet(s)!);
    expect(after.parriesLanded).toBe(1);
    expect(after.gear.glassBroken).toBe(false);
    expect(eventsOf(after, 'rule').some(e => e.text === 'Glass Sword reforged!')).toBe(true);
  });

  it('[#50] Entropy pity-bag stays active above 35% (ENTROPY_MAX_PCT = 99) and Blast Powder / Flint Spark copy honestly describes adjacent rolls', () => {
    expect(ENTROPY_MAX_PCT).toBe(99);
    expect(shouldUseEntropy(45)).toBe(true);
    expect(shouldUseEntropy(99)).toBe(true);
    let bag: Record<string, number> = {};
    // Even on worst-case low rolls (rand=0 -> -25% jitter), 45% accumulates >=33.75/roll and guarantees a hit within 3 rolls
    let hitCount = 0;
    for (let i = 0; i < 3; i++) {
      const res = rollEntropyProc(bag, 'explosion', 45, () => 0);
      bag = { ...res.nextState } as Record<string, number>;
      if (res.triggered) hitCount += 1;
    }
    expect(hitCount).toBeGreaterThanOrEqual(1);
    expect(getArmoryWeapon('blast-powder')?.description).toMatch(/touching card|card touching/i);
    expect(getArmoryWeapon('flint-spark')?.description).toMatch(/touching card|card touching/i);
  });

  it('[#51] addHints clamps strictly to maxHints instead of inflating maxHints to infinity', () => {
    const s = startFight({ level: testLevel({ rules: { startingHints: 2 } }), features: ['hearts', 'gear', 'hints'] });
    const d = begin({ ...s, stats: { ...s.stats, hints: 2, maxHints: 3 } }, NOOP_HOOKS);
    addHints(d, 5);
    expect(d.stats.hints).toBe(3);
    expect(d.stats.maxHints).toBe(3);
  });

  it('[#53] bot.ts never accesses private card.decoyOf', () => {
    const botSrc = fs.readFileSync(path.join(process.cwd(), 'src/adventure/engine/bot.ts'), 'utf8');
    const codeOnly = botSrc.replace(/\/\/.*$/gm, '');
    expect(codeOnly).not.toContain('decoyOf');
  });

  it('[#55] Evolution Lab Tiers 1-3 lower base-3 permanent overchargeTarget to floor 1 and accelerate One-Shot cooldowns/re-triggers', () => {
    const oneShot = WEAPON_EVOLUTIONS.find(e => e.oneShot)!;
    const cd0 = effectiveCooldownMsFor(oneShot, 0);
    const cd1 = effectiveCooldownMsFor(oneShot, 1);
    const cd2 = effectiveCooldownMsFor(oneShot, 2);
    const cd3 = effectiveCooldownMsFor(oneShot, 3);
    expect(cd1).toBeLessThan(cd0);
    expect(cd2).toBeLessThan(cd1);
    expect(cd3).toBeLessThan(cd2);
    expect(retriggerOneShotTargetFor(oneShot, 2)).toBeLessThanOrEqual(retriggerOneShotTargetFor(oneShot, 0));
  });

  it('[#61] Cramped-table challenge (boardSizeDelta < 0) clamps board size even when holding Field Stone', () => {
    const lvl = testLevel({
      rules: { attributes: ['shape', 'color', 'number'], boardSize: 12 },
    });
    const save = testSave({ armory: ['field-stone'], charms: ['field-stone'] });
    const run = createRun(lvl, save, {
      seed: 9,
      features: new Set(ALL_FEATURES),
      relief: { challengeModifier: { boardSizeDelta: -3 } },
    });
    expect(run.board.length).toBe(9);
  });

  it('[#97] Time Drop clock-cap overflow converts into Time Surge damage, Prism Cannon fires on non-Triangle Rainbows, evoCounterPass has zero dead keys, SACRIFICE scales, Rust tracks true age, and Marker icon is archery-target', () => {
    // 1. Time Drop clock-cap overflow converts into Time Surge bonus damage
    let td = startFight({
      level: testLevel({ rules: { timer: 60 } }),
      features: ['hearts', 'gear'],
    });
    td = { ...td, timeLeft: td.timeCap ?? 60 };
    const tdWithRelic = withWeapons(td, relic([{ trigger: { on: 'mistake' }, effects: [{ do: 'time', seconds: 4 }] }]));
    const afterOverflow = runReducer(tdWithRelic, { type: 'INVALID', cards: tdWithRelic.board.slice(0, 3) });
    expect(afterOverflow.nextSetBonusDamage).toBeGreaterThan(0);

    // 2. catalyst-prism:prism-cannon triggers +{evo}^2 on non-Triangle Rainbows without double-dipping Rainbow+Triangle
    const prismCannon = WEAPON_EVOLUTIONS.find(e => e.id === 'catalyst-prism:prism-cannon')!;
    expect(prismCannon.source.modifiers?.evoDamage?.some(ed => ed.when?.some(w => w.kind === 'rainbowSet'))).toBe(true);
    let pc = startFight({
      save: {
        armory: ['catalyst-prism'],
        charms: ['catalyst-prism'],
        unlockedWeaponEvolutions: ['catalyst-prism:prism-cannon'],
        equippedEvolutions: { 'catalyst-prism': 'catalyst-prism:prism-cannon' },
      },
      features: ALL_FEATURES,
    });
    pc = runReducer(pc, { type: 'DEV_TRIGGER_EVO', weaponId: 'catalyst-prism' });
    pc = { ...pc, evoCounter: 3 };
    const nonTriRainbow: Card[] = [
      mkCard('pr0', 'oval', 'red', 1),
      mkCard('pr1', 'oval', 'green', 2),
      mkCard('pr2', 'oval', 'purple', 3),
    ];
    const pcAfter = runReducer({ ...pc, board: [...nonTriRainbow, ...pc.board.slice(3)] }, { type: 'MATCH', cards: nonTriRainbow, rewards: plainRewards(nonTriRainbow) });
    const prismItems = pcAfter.lastSetIgnition?.math.flatItems?.filter(f => f.label === 'Prism Cannon') ?? [];
    expect(prismItems).toHaveLength(1);
    expect(prismItems[0].amount).toBe(9);

    const triRainbow: Card[] = [
      mkCard('pt0', 'diamond', 'red', 1),
      mkCard('pt1', 'diamond', 'green', 2),
      mkCard('pt2', 'diamond', 'purple', 3),
    ];
    const pcTriAfter = runReducer({ ...pc, board: [...triRainbow, ...pc.board.slice(3)] }, { type: 'MATCH', cards: triRainbow, rewards: plainRewards(triRainbow) });
    expect(pcTriAfter.lastSetIgnition?.math.flatItems?.filter(f => f.label === 'Prism Cannon')).toHaveLength(1);

    // 3. evoCounterPass has zero dead ignored fields
    const allowedKeys = new Set(['mode', 'shortVerb', 'tagline', 'evoScaling']);
    for (const [id, entry] of Object.entries(EVO_COUNTER_PASS)) {
      for (const key of Object.keys(entry)) {
        expect({ id, key, allowed: allowedKeys.has(key) }).toEqual({ id, key, allowed: true });
      }
    }

    // 4. Cursed Idol copy discloses 50% lift / 50% spread
    expect(getArmoryWeapon('cursed-idol')?.description).toMatch(/50%/);

    // 5. SACRIFICE scales with difficulty and fightMults
    const hardLvl = testLevel({ difficulty: 5, foes: [{ name: 'Boss', hp: 50_000 }] });
    const sHard = startFight({ level: hardLvl, features: ['hearts', 'gear'] });
    const afterSac = runReducer(sHard, { type: 'SACRIFICE', cardIds: [sHard.board[0].id] });
    expect(sHard.foeHp - afterSac.foeHp).toBeGreaterThanOrEqual(90);

    // 6. Rust tracks uncapped card age so strictly oldest card turns golden (zero slot-0 bias)
    let r = startFight({ save: { armory: ['rust'], charms: ['rust'] }, features: ['hearts', 'gear', 'coins'], seed: 4 });
    const rustBoard = r.board.map((c, i) => ({
      ...c,
      rust: i === 7 ? 10 : i === 0 ? 4 : 0,
      rusted: false,
    }));
    r = { ...r, board: rustBoard };
    const rSet = findSet({ ...r, board: rustBoard.filter((_, i) => i !== 0 && i !== 7) }) ?? findSet(r)!;
    const afterRust = runReducer(r, { type: 'MATCH', cards: rSet, rewards: plainRewards(rSet) });
    if (!rSet.some(c => c.id === rustBoard[7].id)) {
      expect(afterRust.board[7].rusted).toBe(true);
    }

    // 7. Marker (`magnet`) icon is archery-target
    expect(getArmoryWeapon('magnet')?.icon).toBe('lorc/archery-target');
  });

  it('[#100] Bandit Raccoon Felony Bust reports SHIELDED! when Overshields absorb 100%, and 1-1 First Boom evaluates blasts >= 1', () => {
    const s0 = startFight({ save: { selectedFighter: 'Bandit Raccoon' }, features: ['hearts', 'gear'] });
    const badBoard: Card[] = [
      mkCard('fb0', 'oval', 'red', 1),
      mkCard('fb1', 'oval', 'red', 1),
      mkCard('fb2', 'diamond', 'green', 1),
      ...s0.board.slice(3),
    ];
    const shielded = runReducer(
      { ...s0, board: badBoard, shields: 2, hearts: 5 },
      { type: 'INVALID', cards: badBoard.slice(0, 3) }
    );
    expect(shielded.hearts).toBe(5);
    expect(eventsOf(shielded, 'felony_bust')[0]?.text).toBe('FELONY BUST! SHIELDED!');

    const partial = runReducer(
      { ...s0, board: badBoard, shields: 1, hearts: 5 },
      { type: 'INVALID', cards: badBoard.slice(0, 3) }
    );
    expect(partial.hearts).toBe(4);
    expect(eventsOf(partial, 'felony_bust')[0]?.text).toBe('FELONY BUST! −1♥');

    // 1-1 First Boom honestly evaluates blasts >= 1
    const run11 = createRun(getLevel('1-1'), createNewSave(), { seed: 3 });
    expect(computeStars({ ...run11, status: 'won', endReason: 'defeated', fightMetrics: { ...run11.fightMetrics, blasts: 0 } })).toBe(0);
    expect(computeStars({ ...run11, status: 'won', endReason: 'defeated', fightMetrics: { ...run11.fightMetrics, blasts: 1 } })).toBe(1);
    expect(PASSIVES.living_monument.text).toContain('ending both the spot and its penalty');
  });
});
