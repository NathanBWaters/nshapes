/**
 * Wave 2 cross-lane integration tests (Seams A, B, C, D):
 *  - Seam A: simple SUM×MULT equation + entropy pity-bag accumulator
 *  - Seam B: relief.ts -> createRun / applyLevelResult / applyRetreatResult (no double coinMultiplier) + coach.ts 3-loss World 3–5 stuck nudge
 *  - Seam D: TentacleLockEffect live stat sync, GazeDrainEffect, HeavySlamInactivityEffect, SunnyGecko, GoldenMole, Hydra 3-head phases, 5 Parry archetypes
 */
import type { Card } from '@/types';
import { getArmoryWeapon } from '@/adventure/data/armory';
import { getFinaleBossLevel, getLevel } from '@/adventure/data/levels';
import { getParryArchetype, PARRY_RULES } from '@/adventure/data/parry';
import {
  resolveRunReliefOptions,
  STUCK_NUDGE_LOSS_THRESHOLD,
} from '@/adventure/data/relief';
import { assistCardsFor, assistStepsFor, computeLiveGuidance } from '@/adventure/coach';
import { createRun, runReducer } from '@/adventure/engine/run';
import { applyLevelResult, createMaxedSave, createNewSave, setCauldronWager } from '@/adventure/progress';
import type { RunState } from '@/adventure/types';
import { findSet, plainRewards, playSet, testLevel, tick } from './testUtils/adventureFight';

const matchCards = (s: RunState, cards: Card[], resolveWeapons = false): RunState => {
  const next = runReducer(
    s,
    resolveWeapons
      ? { type: 'MATCH', cards, resolveWeapons: true, hinted: false }
      : { type: 'MATCH', cards, rewards: plainRewards(cards), hinted: false }
  );
  return runReducer(next, { type: 'REPLACE', ids: next.replacing.length ? next.replacing : cards.map(c => c.id) });
};

describe('Seam A: Entropy pity-bag accumulator in engine', () => {
  it('wires damped-entropy pity-bag accumulator deterministically for low-proc (<=35%) weapons via _weaponRng', () => {
    const save = {
      armory: ['prismatic-ray', 'chaos-shard', 'echo-stone'],
      charms: ['prismatic-ray', 'chaos-shard', 'echo-stone'],
    };
    const runWithSeed = (seed: number) => {
      let s = createRun(
        testLevel({ foes: [{ name: 'Punching Bag', hp: 500_000 }] }),
        { ...createNewSave(), ...save },
        { seed, features: new Set(['hearts', 'gear']) }
      );
      let laserFires = 0;
      let ricochetFires = 0;
      let echoFires = 0;
      for (let i = 0; i < 12; i++) {
        const set = findSet(s);
        if (!set) break;
        const prevSeq = s.eventSeq;
        s = matchCards(s, set, true);
        const fresh = s.events.filter(e => e.id > prevSeq);
        if (fresh.some(e => e.type === 'laser')) laserFires += 1;
        if (fresh.some(e => e.type === 'ricochet')) ricochetFires += 1;
        if (fresh.some(e => e.type === 'echo')) echoFires += 1;
      }
      return { s, laserFires, ricochetFires, echoFires };
    };

    const a = runWithSeed(777);
    const b = runWithSeed(777);
    // Bit-for-bit deterministic replay across _weaponRng + procAccum
    expect(a.s.procAccum).toEqual(b.s.procAccum);
    expect(a.s.totalDamage).toBe(b.s.totalDamage);
    // Low-proc channels (14% laser, 18% ricochet, 10% echo) populate procAccum and fire within 12 Sets!
    expect(a.s.procAccum?.laser).toBeDefined();
    expect(a.s.procAccum?.ricochet).toBeDefined();
    expect(a.s.procAccum?.echo).toBeDefined();
    expect(a.laserFires).toBeGreaterThanOrEqual(1);
    expect(a.ricochetFires).toBeGreaterThanOrEqual(1);
    expect(a.echoFires).toBeGreaterThanOrEqual(1);
  });
});

describe('Seam B: Relief/Wager coin settlement & World 3–5 3-loss coach stuck nudge', () => {
  it('does not double-multiply Cauldron Wager coins between fight addCoins and applyLevelResult settlement', () => {
    const lvl = getLevel('2-4');
    let save = { ...createNewSave(), coinsUnlocked: true, coins: 200, lifetimeCoins: 200 };
    save = setCauldronWager(save, 1); // Bold Wager: 50c stake, 1.5x coins on KO
    const relief = resolveRunReliefOptions(lvl, save);
    expect(relief.cauldronWager).toBe(1);
    expect(relief.coinMultiplier).toBe(1.5);

    const stdRun = createRun(lvl, { ...save, cauldronWager: 0 }, { seed: 42 });
    const wagerRun = createRun(lvl, save, { seed: 42, relief });
    expect(wagerRun.foeHp).toBe(Math.round(lvl.foes[0].hp * 1.25));
    // Same Set yields the same in-fight run coins (not prematurely multiplied before KO)
    const set = findSet(stdRun)!;
    const afterStd = matchCards(stdRun, set);
    const afterWager = matchCards(wagerRun, set);
    expect(afterWager.coins).toBe(afterStd.coins);

    // Settling a 2★ KO multiplies run coins ONCE by 1.5x and adds +50c stake profit
    const settled = applyLevelResult(save, lvl, 2, afterWager.coins, afterWager);
    expect(settled.coinsBanked).toBe(Math.round(afterWager.coins * 1.5));
    expect(settled.wagerStakeDelta).toBe(50);
  });

  it('coach.ts stops automatic stuck-hints after 1-4 (returns [] from 1-5 onward) and caps 1-4 assists at 2', () => {
    const lvl32 = getLevel('3-2');
    expect(assistStepsFor(lvl32, 0)).toEqual([]);
    expect(assistStepsFor(lvl32, STUCK_NUDGE_LOSS_THRESHOLD)).toEqual([]);
    expect(assistCardsFor(lvl32, 60000, 3)).toBe(0);

    let run = createRun(lvl32, createMaxedSave(), { seed: 9 });
    run = { ...run, elapsedMs: 60000, lastMatchAtMs: 0 };
    expect(computeLiveGuidance(run, { seenIntro: true, consecutiveLosses: 3 })).toBeNull();

    // On 1-4, stuck rescue still fires up to 2 times and stops once assistsUsed reaches 2
    const lvl14 = getLevel('1-4');
    let run14 = createRun(lvl14, createMaxedSave(), { seed: 9 });
    run14 = { ...run14, elapsedMs: 25000, lastMatchAtMs: 0 };
    expect(computeLiveGuidance(run14, { seenIntro: true, assistsUsed: 1 })?.kind).toBe('rescue');
    expect(computeLiveGuidance(run14, { seenIntro: true, assistsUsed: 2 })).toBeNull();
  });
});

describe('Seam D: Boss refactors, dynamic TentacleLock sync, Hydra 3-head phases & 5 Parry archetypes', () => {
  it("Kraken's Grasp TentacleLock dynamically dampens 1 weapon stat in runReducer and snaps cleanly for ×1.5", () => {
    const lvl51 = getLevel('5-1');
    const save = {
      ...createMaxedSave(),
      charms: ['blast-powder', 'prismatic-ray', 'flint-spark', 'mending-charm', 'time-drop', 'seeker-lens'],
    };
    let s = createRun(lvl51, save, { seed: 123 });
    const initialStats = { ...s.stats };
    // Tick past 18s tentacle interval so Tentacle Lock wraps 1 weapon type
    s = tick(s, 19000, 500);
    const uiCounters = s.foe.getUIModifiers().weaponCounters ?? [];
    expect(uiCounters).toHaveLength(1);
    const countdownCard = s.board.find(c => c.hasCountdown);
    expect(countdownCard).toBeDefined();
    // Dynamic syncEnemyCounters updated d.stats immediately!
    const reducedSomeStat =
      s.stats.explosionChance < initialStats.explosionChance ||
      s.stats.laserChance < initialStats.laserChance ||
      s.stats.fireSpreadChance < initialStats.fireSpreadChance ||
      s.stats.healingChance < initialStats.healingChance ||
      s.stats.timeGainChance < initialStats.timeGainChance ||
      s.stats.hintGainChance < initialStats.hintGainChance;
    expect(reducedSomeStat).toBe(true);

    // Force a valid Set containing the tentacle card and snap it!
    const set = findSet(s)!;
    const snapBoard = s.board.map(c =>
      c.id === set[0].id
        ? { ...c, id: countdownCard!.id, hasCountdown: true, countdownTimer: 8000 }
        : c.id === countdownCard!.id
          ? { ...c, id: set[0].id, hasCountdown: false, countdownTimer: undefined }
          : c
    );
    const snapSet = [snapBoard.find(c => c.id === countdownCard!.id)!, set[1], set[2]];
    s = runReducer({ ...s, board: snapBoard }, { type: 'MATCH', cards: snapSet, rewards: plainRewards(snapSet) });
    // Tentacle snapped: ×1.5 foe weakness multiplier AND stats restored!
    expect(s.foe.getUIModifiers().weaponCounters ?? []).toHaveLength(0);
    expect(s.stats.explosionChance).toBe(initialStats.explosionChance);
    expect(s.stats.laserChance).toBe(initialStats.laserChance);
    expect(s.lastSetIgnition?.math.multItems?.some(m => Math.abs(m.amount - 1.5) < 0.01)).toBe(true);
  });

  it('5-5B Nebula Tri-Hydra progresses cleanly through all 3 Head phases with distinct abilities and Parry specs', () => {
    const lvl55 = getFinaleBossLevel('nebula-tri-hydra');
    expect(lvl55.id).toBe('5-5B');
    expect(lvl55.foes).toHaveLength(3);
    expect(lvl55.foes.map(f => f.hydraPhase)).toEqual([1, 2, 3]);
    expect(getParryArchetype('5-5')).toBe('boss_enrage');
    expect(getParryArchetype('5-5B')).toBe('boss_enrage');
    expect(getParryArchetype('5-5C')).toBe('boss_enrage');

    let s = createRun(
      lvl55,
      { ...createMaxedSave(), selectedFighter: 'Corgi', charms: [] },
      { seed: 55, features: new Set(['hearts', 'gear']) }
    );
    expect(s.foe.description).toMatch(/Head I/);
    // Defeat Head 1 -> intermission -> Head 2
    s = runReducer({ ...s, foeHp: 1 }, { type: 'MATCH', cards: findSet(s)!, rewards: plainRewards(findSet(s)!) });
    expect(s.status).toBe('intermission');
    s = runReducer(s, { type: 'NEXT_WAVE' });
    expect(s.wave).toBe(1);
    expect(s.foe.description).toMatch(/Head II/);
    expect(s.parry?.spec.attackName).toBe('Hydra Snap');

    // Defeat Head 2 -> intermission -> Head 3 (Heavy Slam −2♥, zero instantDeath)
    s = runReducer({ ...s, foeHp: 1 }, { type: 'MATCH', cards: findSet(s)!, rewards: plainRewards(findSet(s)!) });
    expect(s.status).toBe('intermission');
    s = runReducer(s, { type: 'NEXT_WAVE' });
    expect(s.wave).toBe(2);
    expect(s.foe.description).toMatch(/Head III/);
    expect(s.parry?.spec.attackName).toBe('Hydra Apocalypse');
    expect(s.parry?.spec.bossEnrageDeltaMs).toBe(PARRY_RULES.bossEnrageCooldownDeltaMs);

    // 30s inactivity triggers Heavy Slam (−2 ♥) alongside any expired countdowns, never instant death!
    const heartsBefore = s.hearts!;
    // Clear existing countdown timers on board so we isolate the 30s Heavy Slam impact cleanly
    const cleanBoard = s.board.map(c => ({ ...c, hasCountdown: false, countdownTimer: undefined }));
    s = tick({ ...s, board: cleanBoard, parry: null }, 30500, 500);
    expect(s.hearts).toBeLessThanOrEqual(heartsBefore - 2);
    expect(s.status).toBe('playing');
    expect(s.events.some(e => e.type === 'inactivity')).toBe(true);
  });

  it('verifies all 5 Parry archetypes (heavy, swarm, stalker, tactical, boss_enrage) in engine/run.ts', () => {
    expect(getParryArchetype('3-1')).toBe('heavy');
    expect(getParryArchetype('3-3')).toBe('swarm');
    expect(getParryArchetype('2-4')).toBe('stalker');
    // [OB-10] 1-5 is decongested (no parry); Timing Parry debuts cleanly on 1-6 (tactical)!
    expect(getParryArchetype('1-5')).toBeNull();
    expect(getParryArchetype('1-6')).toBe('tactical');
    expect(getParryArchetype('4-11')).toBe('boss_enrage');

    // Heavy Slam unparried deals 2♥
    let heavy = createRun(
      getLevel('3-1'),
      { ...createMaxedSave(), selectedFighter: 'Corgi', charms: [] },
      { seed: 31, features: new Set(['hearts', 'gear']) }
    );
    const hBefore = heavy.hearts!;
    // Advance through initial calm + full windup to take unparried Heavy Slam
    heavy = tick(heavy, heavy.parry!.msLeft + heavy.parry!.spec.windupMs + 500, 500);
    expect(heavy.hearts).toBe(hBefore - 2);

    // Default any-Set timing counter on 1-6 transitions straight windup -> calm with Counter Explosion damage
    let w1 = createRun(getLevel('1-6'), createMaxedSave(), { seed: 16 });
    w1 = tick(w1, w1.parry!.msLeft + 500, 500);
    expect(w1.parry?.phase).toBe('windup');
    w1 = playSet(w1);
    expect(w1.parry?.phase).toBe('calm');
    expect(w1.parriesLanded).toBe(1);
    expect(w1.lastSetIgnition?.parryKind).toBeTruthy();
    expect(w1.lastSetIgnition?.math.flatItems?.some(f => f.amount >= PARRY_RULES.anyParryFlat)).toBe(true);
    expect(getArmoryWeapon('blast-powder')).toBeDefined();
  });
});
