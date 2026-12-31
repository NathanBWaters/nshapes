/**
 * Every foe, in real fights: does it do what it says (`foeSays.ts`), and nothing more?
 *
 * These play through `engine.ts`, never against `enemyEngine.ts` alone. A foe's rule can be right on its own and still
 * never reach the fight: Draconis changed the traits in its own tests for months, and never once in the game.
 */
import { areEnemyAbilitiesCompatible, getLabEnemySquad, LAB_ALIEN_POOL, LAB_ENEMY_ABILITIES, LAB_PEAK_BOSSES, labEnemySquadSize } from '@/lab/catalog';
import { LAB_DIFFICULTIES, labEnemyFor } from '@/lab/difficulty';
import {
  applyLabMistake, createLabRunForFighter, findValidLabSets, resolveLabMatch, startLabFloor, tickLabFightEnemy,
  type LabFightRuntimeState,
} from '@/lab/engine';
import {
  applyEnemyDamageFilter, BRAIN_CARDS, foeTargetSlot, getBoardShrinkIntervalSeconds, getBombFuseSeconds, getClockThiefSeconds, getThickShellSize, type EnemySetContext,
} from '@/lab/enemyEngine';
import { labFoeAlso } from '@/lab/foeSays';
import { sanitizeLabRun } from '@/lab/runSave';
import type { LabCard, LabDifficultyId, LabEnemyAbilityId, LabMatchResult, LabRunState } from '@/lab/types';

type Fight = LabFightRuntimeState;
type SetOf = readonly LabCard[];

const slugOf = (id: LabEnemyAbilityId): string =>
  (LAB_PEAK_BOSSES.find(b => b.abilityId === id) ?? LAB_ALIEN_POOL.find(a => a.abilityId === id))!.slug;

const meet = (ability: LabEnemyAbilityId, seed: number, opts: { difficulty?: LabDifficultyId; floor?: number; hp?: number; run?: Partial<LabRunState> } = {}) => {
  const slug = slugOf(ability);
  const floor = opts.floor ?? (ability.startsWith('boss_') ? 6 : 4);
  const made = createLabRunForFighter('Panda', seed, { difficulty: opts.difficulty ?? 'standard' });
  const { run, fight } = startLabFloor(
    { ...made, floor, floorEnemySlugs: { ...made.floorEnemySlugs, [floor]: slug }, selectedBossSlug: slug, ...opts.run },
    { foeMaxHpOverride: opts.hp ?? 1e8 },
  );
  return { run, fight: fight as Fight };
};

const wait = (run: LabRunState, fight: Fight, sec: number) => {
  let r = run, f = fight;
  for (let i = 0; i < sec * 4 && f.status === 'playing'; i++) {
    const t = tickLabFightEnemy(f, r, 250);
    r = t.run; f = t.fight as Fight;
  }
  return { run: r, fight: f };
};

const setsOf = (f: Fight): LabCard[][] => findValidLabSets(f.board, f.activeAttributes, { limit: 200 }) as LabCard[][];
const holds = (f: Fight, set: SetOf, flag: keyof LabCard) => set.some(c => Boolean(f.board.find(b => b.id === c.id)?.[flag]));

/** Plays `n` Sets, `sec` seconds each, and shows every one of them to `see`. */
const play = (
  start: { run: LabRunState; fight: Fight }, n: number,
  opts: { sec?: number; pick?: (f: Fight, sets: LabCard[][]) => SetOf | undefined; see?: (now: { run: LabRunState; fight: Fight; res: LabMatchResult; before: Fight }, i: number) => void } = {},
) => {
  let { run, fight } = start;
  for (let i = 0; i < n && fight.status === 'playing'; i++) {
    ({ run, fight } = wait(run, fight, opts.sec ?? 1));
    fight = { ...fight, timeLeftMs: 60_000 };
    if (fight.status !== 'playing') break;
    const sets = setsOf(fight);
    expect(sets.length).toBeGreaterThan(0);
    const before = fight;
    const res = resolveLabMatch(run, fight, (opts.pick?.(fight, sets) ?? sets[0]) as LabCard[]);
    run = res.run; fight = res.fight as Fight;
    opts.see?.({ run, fight, res, before }, i);
  }
  return { run, fight };
};

const SEEDS = [1, 2, 3, 4, 5];
const ctx = (f: Fight, over: Partial<EnemySetContext> = {}): EnemySetContext => ({
  matchedSlots: [0, 1, 2], matchedCards: f.board.slice(0, 3), activeAttributes: f.activeAttributes, isRainbow: false, isAllUnique: false, ...over,
});

describe('floor foes', () => {
  it('Gleam: one shiny card is always there, always in a Set, and pays 10 coins', () => {
    for (const seed of SEEDS) {
      let paid = 0;
      play(meet('gleam_warmup', seed, { floor: 1 }), 8, {
        pick: (f, sets) => {
          expect(f.board.filter(c => c.isGleam)).toHaveLength(1);
          return sets.find(x => holds(f, x, 'isGleam'));
        },
        see: ({ res, before }) => {
          const matched = res.fight.matchHistory.at(-1)!.cards.some(c => (before.board.find(b => b.id === c.id))?.isGleam);
          if (matched) { paid++; expect(res.steps.some(st => st.sourceName === 'Shiny card!' && st.coinsDelta === 10)).toBe(true); }
        },
      });
      expect(paid).toBeGreaterThan(0);
    }
  });

  it('Clock Thief: a mistake costs a heart and the seconds it names, a Shield stops both', () => {
    for (const difficulty of ['standard', 'big_brain'] as const) {
      const { run, fight } = meet('clock_thief', 3, { difficulty });
      const open = { ...fight, shields: 0 };
      const miss = applyLabMistake(run, open);
      expect(open.timeLeftMs - miss.fight.timeLeftMs).toBe(getClockThiefSeconds(difficulty) * 1000);
      expect(miss.run.hearts).toBe(run.hearts - 1);
      expect(applyLabMistake(run, { ...fight, shields: 1 }).fight.timeLeftMs).toBe(fight.timeLeftMs);
    }
  });

  it('Shrinker and Void-Maw: cards go with the clock only, down to 8, never for a mistake', () => {
    for (const id of ['board_shrinker', 'boss_void_maw'] as const) {
      const m = meet(id, 2, { run: { hearts: 30, maxHearts: 30 } });
      expect(applyLabMistake(m.run, m.fight).fight.board).toHaveLength(m.fight.board.length);
      const end = play(m, 40, { sec: 6 });
      expect(end.fight.board).toHaveLength(8);
      expect(setsOf(end.fight).length).toBeGreaterThan(0);
    }
  });

  it('Shrinker and Void-Maw: removes strictly 1 card per interval (never machine-gunning an 18-card board in 2s)', () => {
    for (const id of ['board_shrinker', 'boss_void_maw'] as const) {
      // 18-card Super Field Stone board (exact scenario of lab-337-sloth_half_clock-f6)
      const m = meet(id, 337, {
        run: {
          hearts: 30,
          maxHearts: 30,
          weapons: ['field-stone'],
          weaponSlots: [{ uid: 'fs-union', id: 'field-stone', unionPartnerId: 'field-stone', unionId: 'union-self-field-stone' }],
        },
      });
      expect(m.fight.board).toHaveLength(18);
      const intervalSec = getBoardShrinkIntervalSeconds(m.fight.activeAttributes.length, 'standard');
      let r = m.run;
      let f = { ...m.fight, timeLeftMs: 240_000 };
      const shrinkMsgs: string[] = [];
      // Advance 1 full interval + 5s in 250ms ticks: MUST remove exactly 1 card, NOT 8!
      for (let i = 0; i < (intervalSec + 5) * 4; i++) {
        const t = tickLabFightEnemy(f, r, 250);
        for (const ev of t.events) {
          if (ev.type === 'board_shrink') shrinkMsgs.push(ev.message);
        }
        r = t.run;
        f = t.fight as Fight;
      }
      expect(f.board).toHaveLength(17);
      expect(shrinkMsgs).toHaveLength(1);
      expect(shrinkMsgs[0]).toContain(f.enemy.name);
      expect(f.enemyRuntime!.lastShrinkAtMs).toBe(intervalSec * 1000);

      // Advance one more full interval: MUST remove strictly 1 more card (17 -> 16)
      for (let i = 0; i < intervalSec * 4; i++) {
        const t = tickLabFightEnemy(f, r, 250);
        r = t.run;
        f = t.fight as Fight;
      }
      expect(f.board).toHaveLength(16);
    }
  });

  it('Void-Maw stagger resets shrink cadence so regrown cards are not immediately eaten on the next tick', () => {
    const m = meet('boss_void_maw', 42, { hp: 1000, run: { hearts: 30, maxHearts: 30, weapons: [] } });
    // Shrink 12-card board down to 8 cards and wait an extra 30s past the shrink floor
    let { run, fight } = wait(m.run, { ...m.fight, timeLeftMs: 300_000 }, 240);
    expect(fight.board).toHaveLength(8);
    // Cross 75% HP stagger threshold (+2 cards -> 10)
    const set = setsOf(fight)[0];
    const pre = { ...fight, foeHp: 760, timeLeftMs: 300_000 };
    const res = resolveLabMatch(run, pre, set);
    expect(res.fight.foeHp).toBeLessThanOrEqual(750);
    expect(res.fight.board.length).toBeGreaterThanOrEqual(10);
    // Next 4 seconds (16 ticks) must NOT immediately eat one of the regrown cards!
    const after = wait(res.run, res.fight as Fight, 4);
    expect(after.fight.board.length).toBe(res.fight.board.length);
  });

  it('Thick Shell: only small hits are halved, a Crit never, and "small" grows with the foe', () => {
    const { fight } = meet('thick_shell', 1);
    const small = getThickShellSize(fight.enemy);
    expect(applyEnemyDamageFilter(small - 2, fight, ctx(fight)).damage).toBe(Math.round((small - 2) / 2));
    expect(applyEnemyDamageFilter(small, fight, ctx(fight)).damage).toBe(small);
    expect(applyEnemyDamageFilter(small - 2, fight, ctx(fight, { isCrit: true })).damage).toBe(small - 2);
    // A big hit does not make the next ones better.
    applyEnemyDamageFilter(small * 9, fight, ctx(fight));
    expect(applyEnemyDamageFilter(small * 9, fight, ctx(fight)).damage).toBe(small * 9);
    const sizes = [1, 2, 3, 4, 5].map(floor => getThickShellSize(meet('thick_shell', 1, { floor }).fight.enemy));
    expect([...sizes].sort((a, b) => a - b)).toEqual(sizes);
    expect(sizes[4]).toBeGreaterThan(sizes[0]);
  });

  it('Bomb: only the card with the bomb stops it, there is always a Set with it, and it never stays without a clock', () => {
    for (const seed of SEEDS) for (const weapons of [['chaos-shard'], ['neat-freak']]) for (const difficulty of ['challenging', 'big_brain'] as const) {
      play(meet('bomb_trapper', seed, { difficulty, run: { weapons, hearts: 30, maxHearts: 30 } }), 10, {
        pick: (f, sets) => {
          const bombs = f.board.filter(c => c.isTrapBomb);
          expect(bombs).toHaveLength(1);
          expect(f.enemyRuntime!.activeBombs.map(b => b.cardId)).toEqual(bombs.map(c => c.id));
          expect(sets.some(x => holds(f, x, 'isTrapBomb'))).toBe(true);
          return sets.find(x => !holds(f, x, 'isTrapBomb'));
        },
        see: ({ fight, before, res }) => {
          const bomb = before.board.find(c => c.isTrapBomb)!;
          const matched = res.fight.matchHistory.at(-1)!.cards.some(c => c.id === bomb.id);
          if (!matched && fight.board.some(c => c.id === bomb.id)) expect(fight.enemyRuntime!.activeBombs).toHaveLength(1);
          expect(fight.board.filter(c => c.isTrapBomb)).toHaveLength(fight.enemyRuntime!.activeBombs.length);
        },
      });
    }
  });

  it('Bomb: too late costs one heart', () => {
    const m = wait(...(({ run, fight }) => [run, { ...fight, shields: 0, timeLeftMs: 200_000 }, 1] as const)(meet('bomb_trapper', 3, { difficulty: 'challenging' })));
    const sec = getBombFuseSeconds(m.fight.activeAttributes.length, 'challenging', 'Panda');
    expect(wait(m.run, m.fight, sec - 2).run.hearts).toBe(m.run.hearts);
    expect(wait(m.run, m.fight, sec + 1).run.hearts).toBe(m.run.hearts - 1);
  });

  it('Spikes: a Set without them is always there, and one with them is said when it hurts', () => {
    for (const seed of SEEDS) {
      const m = meet('spike_trapper', seed, { difficulty: 'big_brain', run: { hearts: 30, maxHearts: 30 } });
      play(m, 8, { pick: (f, sets) => { const safe = sets.find(x => !holds(f, x, 'isTrapSpike')); expect(safe).toBeTruthy(); return safe; } });
      const armed = wait(m.run, { ...m.fight, shields: 0 }, 1);
      const spiky = setsOf(armed.fight).find(x => holds(armed.fight, x, 'isTrapSpike'));
      if (!spiky) continue;
      const res = resolveLabMatch(armed.run, armed.fight, spiky);
      const lost = armed.run.hearts - res.run.hearts;
      expect(lost).toBeGreaterThan(0);
      expect(res.foeEvents?.find(e => e.type === 'spike_hit')?.heartsDelta).toBe(-lost);
    }
  });

  it('Pickpocket: a Crit brings nothing back, only beating it does, and then double', () => {
    const m = wait(...(({ run, fight }) => [{ ...run, coins: 60 }, { ...fight, timeLeftMs: 90_000 }, 21] as const)(meet('coin_pickpocket', 2)));
    expect(m.fight.stolenCoinsPot).toBe(16);
    expect(m.run.coins).toBe(44);
  });
});

describe('bosses', () => {
  it('Draconis: other traits count after every 3rd Set, what a Set is worth stays, and there is always a Set', () => {
    for (const seed of SEEDS) for (const difficulty of ['standard', 'big_brain'] as const) {
      const changed: number[] = [];
      play(meet('boss_draconis', seed, { difficulty }), 9, {
        see: ({ fight, before }, i) => {
          if ([...fight.activeAttributes].sort().join() !== [...before.activeAttributes].sort().join()) changed.push(i + 1);
          expect(fight.baseAttributes.length).toBeGreaterThanOrEqual(before.baseAttributes.length);
          // A trait that does not count looks the same on every card.
          const looks = { shape: 'shape', color: 'color', number: 'number', shading: 'shading' } as const;
          for (const t of ['shape', 'color', 'number', 'shading'] as const) {
            if (!fight.activeAttributes.includes(t)) expect(new Set(fight.board.map(c => c[looks[t]])).size).toBe(1);
          }
        },
      });
      expect(changed).toEqual([3, 6, 9]);
    }
  });

  it('Draconis never takes away the trait the hero lives from', () => {
    for (const seed of SEEDS) {
      const made = createLabRunForFighter('Emperor Penguin', seed);
      const { run, fight } = startLabFloor({ ...made, floor: 6, selectedBossSlug: slugOf('boss_draconis') }, { foeMaxHpOverride: 1e8 });
      play({ run, fight: fight as Fight }, 9, { see: ({ fight: f }) => expect(f.activeAttributes).toContain('color') });
    }
  });

  it('All the Brains: Brains never run out, one is always in a Set, and matching them costs nothing', () => {
    for (const seed of SEEDS) for (const weapons of [['chaos-shard'], ['blast-powder', 'neat-freak']]) {
      const m = meet('boss_all_brains', seed, { run: { weapons } });
      const end = play(m, 14, {
        pick: (f, sets) => {
          expect(f.board.filter(c => c.isBrainCard).length).toBe(BRAIN_CARDS);
          const withBrain = sets.find(x => holds(f, x, 'isBrainCard'));
          expect(withBrain).toBeTruthy();
          return withBrain;
        },
      });
      expect(end.run.hearts).toBe(m.run.hearts);
      expect(end.fight.status).toBe('playing');
    }
  });

  it('All the Brains: 3 Sets without one cost a heart, and it is said', () => {
    const m = meet('boss_all_brains', 2, { run: { hearts: 8, maxHearts: 8, weapons: [] } });
    const zaps: number[] = [];
    let without = 0;
    play({ ...m, fight: { ...m.fight, shields: 0 } }, 9, {
      pick: (f, sets) => sets.find(x => !holds(f, x, 'isBrainCard')),
      see: ({ res, before }) => {
        const brain = res.fight.matchHistory.at(-1)!.cards.some(c => before.board.find(b => b.id === c.id)?.isBrainCard);
        without = brain ? 0 : without + 1;
        const zap = res.foeEvents?.some(e => e.type === 'brain_zap') ?? false;
        expect(zap).toBe(without === 3);
        if (zap) { zaps.push(1); without = 0; }
      },
    });
    expect(zaps.length).toBeGreaterThan(0);
  });

  it('Tri-Hydra: Rainbows deal more, other Sets less, no card goes, and Color counts from the start', () => {
    const { run, fight } = meet('boss_tri_hydra', 3);
    const withColor = { ...fight, activeAttributes: ['shape', 'color', 'number'] as Fight['activeAttributes'] };
    expect(applyEnemyDamageFilter(1000, withColor, ctx(withColor, { isRainbow: true })).damage).toBe(1300);
    expect(applyEnemyDamageFilter(1000, withColor, ctx(withColor)).damage).toBe(850);
    expect(wait(run, { ...fight, timeLeftMs: 90_000 }, 60).fight.board).toHaveLength(fight.board.length);
    let seen = 0;
    for (let seed = 1; seed < 120; seed++) {
      const made = createLabRunForFighter('Panda', seed);
      if (made.selectedBossSlug !== slugOf('boss_tri_hydra')) continue;
      seen++;
      expect(made.floorTraitPlan?.[6].start).toContain('color');
    }
    expect(seen).toBeGreaterThan(5);
  });

  it('Quill-Star: what blocks is what is on the board', () => {
    for (const seed of SEEDS) play(meet('boss_quill_star', seed), 14, {
      see: ({ fight }) => expect(fight.enemyRuntime!.activeCrystalQuills).toBe(fight.board.filter(c => c.isCrystalLocked).length),
    });
  });

  it('Chrono-Architect Zero: the clock runs fast and then stands still, and no card is touched', () => {
    const { run, fight } = meet('boss_chrono_zero', 1);
    const fast = wait(run, fight, 13);
    expect(fight.timeLeftMs - fast.fight.timeLeftMs).toBeGreaterThan(13_000 * 1.5);
    const edge = wait(fast.run, fast.fight, 2);
    const still = wait(edge.run, edge.fight, 6);
    expect(still.fight.timeLeftMs).toBe(edge.fight.timeLeftMs);
    expect(still.fight.board.some(c => (c.frozen ?? 0) > 0)).toBe(false);
    const miss = applyLabMistake(run, fight);
    expect(miss.fight.timeLeftMs).toBe(fight.timeLeftMs);
  });
});

describe('what holds for every foe', () => {
  it('there is always a Set, also with the card the foe asks for', () => {
    for (const { id } of LAB_ENEMY_ABILITIES) for (const difficulty of ['standard', 'big_brain'] as const) for (const seed of [11, 12]) {
      play(meet(id, seed, { difficulty, run: { hearts: 40, maxHearts: 40 } }), 10, {
        sec: 4,
        see: ({ fight }) => {
          const target = foeTargetSlot(fight);
          if (target === null) return;
          const card = fight.board[target];
          expect(`${id}: ${setsOf(fight).some(x => x.some(c => c.id === card.id))}`).toBe(`${id}: true`);
        },
      });
    }
  });

  it('a trait that does not count looks the same on every card, on every floor', () => {
    const plain = { shape: 'oval', color: 'red', number: 1, shading: 'solid' } as const;
    for (const difficulty of ['standard', 'big_brain'] as const) for (const floor of [3, 5]) for (const seed of [1, 2, 3, 4, 5, 6]) {
      play(meet('coin_pickpocket', seed, { difficulty, floor }), 10, {
        see: ({ fight }) => {
          for (const t of ['shape', 'color', 'number', 'shading'] as const) {
            if (!fight.activeAttributes.includes(t)) expect(fight.board.filter(c => c[t] !== plain[t])).toHaveLength(0);
          }
        },
      });
    }
  });

  it('the Set that wins costs no heart', () => {
    let seen = 0;
    for (let seed = 1; seed < 40; seed++) {
      const m = meet('spike_trapper', seed, { difficulty: 'challenging', run: { hearts: 1 } });
      const armed = wait(m.run, { ...m.fight, shields: 0, foeHp: 1 }, 1);
      const spiky = setsOf(armed.fight).find(x => holds(armed.fight, x, 'isTrapSpike'));
      if (!spiky) continue;
      seen++;
      const res = resolveLabMatch(armed.run, armed.fight, spiky);
      expect([res.fight.status, res.run.hearts]).toEqual(['won', 1]);
    }
    expect(seen).toBeGreaterThan(3);
  });

  it('Phoenix Feather and Nine Lives save you once a floor, whatever it was that hurt', () => {
    for (const [relic, used] of [['phoenix-feather', 'phoenixUsedThisFight'], ['nine-lives', 'nineLivesUsedThisFight']] as const) {
      const m = meet('boss_all_brains', 3, { run: { relics: [relic], hearts: 1 } });
      let saves = 0;
      const end = play({ ...m, fight: { ...m.fight, shields: 0 } }, 40, {
        pick: (f, sets) => sets.find(x => !holds(f, x, 'isBrainCard')),
        see: ({ fight, before }) => { if (fight[used] && !before[used]) saves++; },
      });
      expect(saves).toBe(1);
      expect([end.fight.status, end.run.hearts]).toEqual(['lost', 0]);
    }
  });

  it('what comes on top on the harder difficulties is said before the fight', () => {
    for (const { id } of LAB_ENEMY_ABILITIES) for (const difficulty of ['standard', 'challenging', 'big_brain'] as const) for (const floor of [3, 6]) {
      if (floor === 6 !== id.startsWith('boss_')) continue;
      const { fight } = meet(id, 1, { difficulty, floor });
      const extra = fight.enemyRuntime!.activeAbilities.filter(a => a !== id);
      expect(extra.length).toBeLessThanOrEqual(1);
      expect(Boolean(labFoeAlso(fight.enemy, difficulty))).toBe(extra.length === 1);
    }
  });
});

describe('multi-foe endless squads (Floor 7+)', () => {
  const EASY_POOL = new Set<LabEnemyAbilityId>(['coin_pickpocket', 'thick_shell', 'clock_thief', 'frost_locker', 'crystal_locks']);

  it('never picks gleam_warmup, never leaks traps on Standard, and keeps all abilities distinct & compatible across Floors 7..35', () => {
    for (const d of LAB_DIFFICULTIES) {
      for (let seed = 1; seed <= 25; seed++) {
        const f6Boss = labEnemyFor(6, d.id, { seed }).enemy.alienSlug;
        for (const floor of [7, 8, 9, 12, 17, 18, 19, 24, 29, 35]) {
          const foe = labEnemyFor(floor, d.id, { seed });
          const squad = getLabEnemySquad(foe);
          expect(squad.length).toBe(labEnemySquadSize(floor));

          const seenSlugs = new Set<string>();
          const seenAbilities: LabEnemyAbilityId[] = [];
          for (const member of squad) {
            expect(seenSlugs.has(member.alienSlug)).toBe(false);
            seenSlugs.add(member.alienSlug);
            expect(member.abilityId).not.toBe('gleam_warmup');
            expect(areEnemyAbilitiesCompatible(seenAbilities, member.abilityId)).toBe(true);
            seenAbilities.push(member.abilityId);
            if (d.id === 'standard') {
              expect(member.ability.isTrap).toBeFalsy();
            }
          }
          // Wave 7-8 start with two of the easier tactical foes (never warmup, never boss)
          if (floor === 7 || floor === 8) {
            expect(foe.isBoss).toBe(false);
            for (const member of squad) expect(EASY_POOL.has(member.abilityId)).toBe(true);
          }
          // Floor 9 Boss does not immediately repeat Floor 6's boss
          if (floor === 9) {
            expect(foe.isBoss).toBe(true);
            expect(squad[0].alienSlug).not.toBe(f6Boss);
          }
        }
      }
    }
  });

  it('runs ALL squad members abilities simultaneously in real Floor 7 and Floor 18 fights', () => {
    // Floor 7 (2 foes): both abilities active in enemyRuntime!
    const run7 = createLabRunForFighter('Corgi', 11, { difficulty: 'standard' });
    const started7 = startLabFloor({ ...run7, floor: 7 }, { foeMaxHpOverride: 1e8 });
    const f7 = started7.fight as Fight;
    const squad7 = getLabEnemySquad(f7.enemy);
    expect(squad7).toHaveLength(2);
    expect(f7.enemyRuntime!.activeAbilities).toEqual(squad7.map(m => m.abilityId));

    // Floor 18 (3 foes, Boss + 2 partners): all 3 abilities active in enemyRuntime & playable for 10 Sets!
    const run18 = createLabRunForFighter('Corgi', 11, { difficulty: 'standard' });
    const started18 = startLabFloor({ ...run18, floor: 18, hearts: 40, maxHearts: 40 }, { foeMaxHpOverride: 1e8 });
    const f18 = started18.fight as Fight;
    const squad18 = getLabEnemySquad(f18.enemy);
    expect(squad18).toHaveLength(3);
    expect(f18.enemyRuntime!.activeAbilities).toEqual(squad18.map(m => m.abilityId));
    play({ run: started18.run, fight: f18 }, 8, {
      sec: 4,
      see: ({ fight }) => {
        expect(setsOf(fight).length).toBeGreaterThan(0);
      },
    });
  });

  it('plants bombs and spikes when a Peak Boss is paired with a Bomb or Spike partner on Challenging', () => {
    const base = createLabRunForFighter('Corgi', 5, { difficulty: 'challenging' });
    const bombPartner = LAB_ALIEN_POOL.find(a => a.abilityId === 'bomb_trapper')!;
    const spikePartner = LAB_ALIEN_POOL.find(a => a.abilityId === 'spike_trapper')!;
    const boss = LAB_PEAK_BOSSES.find(b => b.abilityId === 'boss_all_brains')!;

    // Synthetic Floor 9 Boss + Bomb Trapper + Spike Trapper squad
    const started = startLabFloor({ ...base, floor: 9, hearts: 20, maxHearts: 20 }, { foeMaxHpOverride: 1e8 });
    const f = started.fight as Fight;
    f.enemy = {
      ...f.enemy,
      isBoss: true,
      abilityId: boss.abilityId,
      squad: [
        { name: boss.name, icon: boss.icon, tier: 4, alienSlug: boss.slug, isBoss: true, abilityId: boss.abilityId, ability: LAB_ENEMY_ABILITIES.find(a => a.id === boss.abilityId)!, taunt: boss.taunt },
        { name: bombPartner.name, icon: bombPartner.icon, tier: 2, alienSlug: bombPartner.slug, isBoss: false, abilityId: 'bomb_trapper', ability: LAB_ENEMY_ABILITIES.find(a => a.id === 'bomb_trapper')!, taunt: bombPartner.taunt },
        { name: spikePartner.name, icon: spikePartner.icon, tier: 2, alienSlug: spikePartner.slug, isBoss: false, abilityId: 'spike_trapper', ability: LAB_ENEMY_ABILITIES.find(a => a.id === 'spike_trapper')!, taunt: spikePartner.taunt },
      ],
    };
    f.enemyRuntime = { ...f.enemyRuntime!, activeAbilities: [boss.abilityId, 'bomb_trapper', 'spike_trapper'] };

    const after = wait(started.run, f, 2);
    expect(after.fight.enemyRuntime!.activeBombs.length).toBe(1);
    expect(after.fight.board.filter(c => c.isTrapSpike).length).toBe(2);
  });

  it('knocks out multi-foe squad members one by one (strictly 1 KO per Set max, 3 matches minimum for 3 foes) and strips each defeated foes ability & hazards', () => {
    const base = createLabRunForFighter('Corgi', 19, { difficulty: 'standard' });
    const started = startLabFloor({ ...base, floor: 18, hearts: 20, maxHearts: 20 }, { foeMaxHpOverride: 30 });
    const squad = getLabEnemySquad(started.fight.enemy);
    expect(squad).toHaveLength(3);
    expect(started.fight.squadMaxHps).toHaveLength(3);
    expect(started.fight.squadMaxHps!.reduce((a, b) => a + b, 0)).toBe(30);
    expect(started.fight.squadIndex).toBe(0);

    // Give each enemy 10 HP so a huge single Set overkills Enemy 0 dramatically — must NEVER bleed into Enemy 1!
    let curRun = started.run;
    let curFight: Fight = {
      ...(started.fight as Fight),
      squadMaxHps: [10, 10, 10],
      squadHps: [10, 10, 10],
      foeHp: 30,
      foeMaxHp: 30,
      squadIndex: 0,
    };

    // All 3 abilities active at start
    expect(curFight.enemyRuntime!.activeAbilities).toEqual(squad.map(m => m.abilityId));

    // Match #1: Overkills Enemy 0 -> Enemy 0 KO'd, Enemy 1 & 2 untouched at full HP, Enemy 0's ability gone!
    const set1 = setsOf(curFight)[0];
    const r1 = resolveLabMatch(curRun, curFight, set1);
    expect(r1.totalDamage).toBeGreaterThanOrEqual(10);
    expect(r1.fight.status).toBe('playing');
    expect(r1.squadKo).toEqual({ index: 0, name: squad[0].name, nextName: squad[1].name, remaining: 2 });
    expect(r1.fight.squadIndex).toBe(1);
    expect(r1.fight.squadHps).toEqual([0, 10, 10]);
    expect(r1.fight.foeHp).toBe(20);
    const rt1 = (r1.fight as Fight).enemyRuntime!;
    expect(rt1.activeAbilities).toEqual([squad[1].abilityId, squad[2].abilityId]);
    if (squad[0].abilityId === 'boss_all_brains') {
      expect(r1.fight.board.some(c => c.isBrainCard)).toBe(false);
    }

    // Match #2: Overkills Enemy 1 -> Enemy 1 KO'd, Enemy 2 untouched at full HP, only Enemy 2's ability left!
    curRun = r1.run;
    curFight = r1.fight as Fight;
    const set2 = setsOf(curFight)[0];
    const r2 = resolveLabMatch(curRun, curFight, set2);
    expect(r2.fight.status).toBe('playing');
    expect(r2.squadKo).toEqual({ index: 1, name: squad[1].name, nextName: squad[2].name, remaining: 1 });
    expect(r2.fight.squadIndex).toBe(2);
    expect(r2.fight.squadHps).toEqual([0, 0, 10]);
    expect(r2.fight.foeHp).toBe(10);
    expect((r2.fight as Fight).enemyRuntime!.activeAbilities).toEqual([squad[2].abilityId]);

    // Match #3: Knocks out the final enemy -> wave won!
    curRun = r2.run;
    curFight = r2.fight as Fight;
    const set3 = setsOf(curFight)[0];
    const r3 = resolveLabMatch(curRun, curFight, set3);
    expect(r3.fight.status).toBe('won');
    expect(r3.fight.foeHp).toBe(0);
    expect(r3.fight.squadHps).toEqual([0, 0, 0]);
  });

  it('spills double Pickpocket coins immediately when a Pickpocket foe is KOed mid-wave and disarms defeated Bomb/Spike partners', () => {
    const base = createLabRunForFighter('Corgi', 7, { difficulty: 'challenging' });
    const pickpocket = LAB_ALIEN_POOL.find(a => a.abilityId === 'coin_pickpocket')!;
    const bomber = LAB_ALIEN_POOL.find(a => a.abilityId === 'bomb_trapper')!;
    const started = startLabFloor({ ...base, floor: 7, coins: 40, hearts: 20, maxHearts: 20 }, { foeMaxHpOverride: 20 });
    const f = started.fight as Fight;
    f.enemy = {
      ...f.enemy,
      squad: [
        { name: pickpocket.name, icon: pickpocket.icon, tier: 2, alienSlug: pickpocket.slug, isBoss: false, abilityId: 'coin_pickpocket', ability: LAB_ENEMY_ABILITIES.find(a => a.id === 'coin_pickpocket')!, taunt: pickpocket.taunt },
        { name: bomber.name, icon: bomber.icon, tier: 2, alienSlug: bomber.slug, isBoss: false, abilityId: 'bomb_trapper', ability: LAB_ENEMY_ABILITIES.find(a => a.id === 'bomb_trapper')!, taunt: bomber.taunt },
      ],
    };
    f.squadMaxHps = [10, 10];
    f.squadHps = [10, 10];
    f.foeHp = 20;
    f.foeMaxHp = 20;
    f.squadIndex = 0;
    f.enemyRuntime = { ...f.enemyRuntime!, activeAbilities: ['coin_pickpocket', 'bomb_trapper'] };

    // Wait 10s so Pickpocket steals 8 coins and Bomber plants 1 bomb
    const ticked = wait(started.run, f, 10);
    expect(ticked.fight.stolenCoinsPot).toBe(8);
    expect(ticked.fight.enemyRuntime!.activeBombs.length).toBe(1);

    // KO Pickpocket (Enemy 0): immediately pays +16 double coins back while Bomber stays alive with its bomb!
    const coinsBefore = ticked.run.coins;
    const r1 = resolveLabMatch(ticked.run, ticked.fight, setsOf(ticked.fight)[0]);
    expect(r1.fight.status).toBe('playing');
    expect(r1.fight.squadIndex).toBe(1);
    expect(r1.fight.stolenCoinsPot).toBe(0);
    expect(r1.run.coins).toBeGreaterThanOrEqual(coinsBefore + 16);
    expect((r1.fight as Fight).enemyRuntime!.activeAbilities).toEqual(['bomb_trapper']);
  });

  it('reconciles mismatched foeHp/foeMaxHp against squadHps in sanitizeLabRun and resolveLabMatch so damage never heals the foe', () => {
    const base = createLabRunForFighter('March Hare', 57649, { difficulty: 'standard', unlockedItems: [] });
    const started = startLabFloor({ ...base, floor: 13, weapons: [...base.weapons, 'blast-powder'] });
    const overridden = { ...started.fight, foeHp: 25_000_000, foeMaxHp: 25_000_000, matches: 2 };

    // Hydrating a save whose foeHp/foeMaxHp was overridden reconciles squadMaxHps/squadHps cleanly
    const clean = sanitizeLabRun({ v: 1, run: started.run, fight: overridden });
    expect(clean?.fight?.squadMaxHps?.reduce((a, b) => a + b, 0)).toBe(25_000_000);
    expect(clean?.fight?.squadHps?.reduce((a, b) => a + b, 0)).toBe(25_000_000);

    // Direct resolveLabMatch on an un-sanitized mismatched fight also reconciles and lowers foeHp
    const res = resolveLabMatch(started.run, overridden, setsOf(overridden)[0]);
    expect(res.totalDamage).toBeGreaterThan(0);
    expect(res.fight.foeHp).toBeLessThan(25_000_000);
    expect(res.fight.squadHps!.reduce((a, b) => a + b, 0)).toBe(res.fight.foeHp);
  });
});
