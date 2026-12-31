/**
 * Heroes are tuned against how people really pick Sets (`playerModel.ts`), not a bot that always finds the best one.
 */
import { createLabRunForFighter, findValidLabSets, resolveLabMatch, startLabFloor } from '../src/lab/engine';
import { LAB_FIGHTER_PASSIVES } from '../src/lab/catalog';
import { HERO } from '../src/lab/heroRules';
import { pickPlayerSet, samplePlayerFindMs } from '../src/lab/balance/playerModel';
import {
  compareWithRealFights,
  gradeRealPlayerRows,
  REAL_PLAYER_EXTRA_PROFILES,
  runRealPlayerAudit,
  simulateRealPlayerRow,
  type RealPlayerRow,
} from '../src/lab/balance/realPlayerAudit';

const dice = (seed: number) => {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
};

const row = (over: Partial<RealPlayerRow> = {}): RealPlayerRow => ({
  hero: 'Sly Fox',
  difficulty: 'standard',
  climbs: 100,
  clearRate: 0.9,
  flawlessRate: 0.7,
  floors: Object.fromEntries([1, 2, 3, 4, 5, 6].map(f => [f, { tries: 100, wins: 90 + (f <= 2 ? 10 : 0) }])),
  ...over,
});

describe('real-player hero balance', () => {
  it('takes longer to find a Set when the board has fewer of them', () => {
    const { run, fight } = startLabFloor({ ...createLabRunForFighter('Panda', 5), floor: 3 });
    const average = (sets: number) => {
      const rng = dice(1);
      return Array.from({ length: 400 }, () => samplePlayerFindMs(run, fight, sets, rng)).reduce((a, b) => a + b, 0) / 400;
    };
    expect(average(3)).toBeGreaterThan(average(20) * 1.4);
  });

  it('is drawn to Turtle’s middle spot, but does not always take it', () => {
    const middleShare = (hero: 'Cairn Turtle' | 'Sly Fox') => {
      const rng = dice(3);
      let middle = 0;
      for (let seed = 1; seed <= 300; seed++) {
        const { run, fight } = startLabFloor({ ...createLabRunForFighter('Cairn Turtle', seed * 17), floor: 2 });
        const sets = findValidLabSets(fight.board, fight.activeAttributes, { limit: 400 });
        const pick = pickPlayerSet({ ...run, fighter: hero }, fight, sets, 4, rng)!;
        if (pick.some(c => c.id === fight.board[4].id)) middle += 1;
      }
      return middle / 300;
    };
    expect(middleShare('Cairn Turtle')).toBeGreaterThan(middleShare('Sly Fox') * 1.5);
    expect(middleShare('Cairn Turtle')).toBeLessThan(0.95);
  });

  it('puts Corgi’s golden ball on the card that is in the most Sets, at the start and after every fetch', () => {
    for (let seed = 1; seed <= 25; seed++) {
      let { run, fight } = startLabFloor({ ...createLabRunForFighter('Corgi', seed * 31), floor: 3 });
      for (let turn = 0; turn < 3 && fight.status === 'playing'; turn++) {
        const sets = findValidLabSets(fight.board, fight.activeAttributes, { limit: 400 });
        const withBall = sets.filter(s => s.some(c => fight.board.find(b => b.id === c.id)?.isGoldenBall));
        if (turn === 0) expect(withBall.length).toBeGreaterThan(0);
        const next = resolveLabMatch(run, { ...fight, foeHp: 1e9, foeMaxHp: 1e9 }, withBall[0] ?? sets[0]);
        run = next.run;
        fight = next.fight as typeof fight;
        expect(fight.board.filter(c => c.isGoldenBall)).toHaveLength(1);
      }
    }
  });

  it('keeps every hero climbable for a real player on Standard', () => {
    // A small sample to catch a hero falling off a cliff. `npm run balance:real-player -- --check` is the real gate.
    const rows = LAB_FIGHTER_PASSIVES.map(p => simulateRealPlayerRow(p.fighter, 'standard', 2));
    const mean = rows.reduce((s, r) => s + r.clearRate, 0) / rows.length;
    // The median person clears about half (that report, 100 climbs a hero). These 30 climbs swing 18 points to either side of it.
    expect(mean).toBeGreaterThan(0.3);
    // Two climbs say nothing about one hero, but their dozen fights do: 72% are won, and a fair hero falls under 25% once
    // in more than a thousand tries.
    for (const r of rows) {
      const floors = Object.values(r.floors);
      const won = floors.reduce((s, f) => s + f.wins, 0) / floors.reduce((s, f) => s + f.tries, 0);
      expect({ hero: r.hero, ok: won >= 0.25 }).toEqual({ hero: r.hero, ok: true });
    }
  });

  it('fails the audit when one hero lags the rest', () => {
    expect(gradeRealPlayerRows([row(), row({ hero: 'Axolotl', clearRate: 0.95 })])).toEqual([]);
    const failures = gradeRealPlayerRows([row({ clearRate: 0.25 }), row({ hero: 'Axolotl', clearRate: 0.95 })]);
    expect(failures.join(' ')).toContain('Sly Fox');
    expect(failures.join(' ')).toContain('70 points apart');
  });

  it('flags a hero people lose with far more than predicted, counting only first tries', () => {
    const fight = (climb: number, floor: number, outcome: 'won' | 'lost', minute: number) => ({
      timestamp: `2026-12-29T00:${String(minute).padStart(2, '0')}:00Z`,
      properties: { mode: 'lab', fighter: 'Sly Fox', lab_difficulty: 'standard', lab_run_id: `r${climb}`, lab_floor: floor, outcome },
    });
    const bad = Array.from({ length: 8 }, (_, i) => fight(i, 3, i < 6 ? 'lost' : 'won', i));
    expect(compareWithRealFights([row()], bad)[0]).toMatchObject({ hero: 'Sly Fox', fights: 8, lost: 6, verdict: 'harder than predicted' });
    // The same lost build retried twice is one piece of evidence, not three.
    const retried = [fight(1, 3, 'lost', 1), fight(1, 3, 'lost', 2), fight(1, 3, 'lost', 3)];
    expect(compareWithRealFights([row()], retried)[0]).toMatchObject({ fights: 1, lost: 1, verdict: 'too few fights' });
  });

  it('models a patient Sleepy Sloth style that always waits for the 4-second rule unless time is almost up', () => {
    const { run, fight } = startLabFloor({ ...createLabRunForFighter('Sleepy Sloth', 11), floor: 1 });
    const draws = Array.from({ length: 200 }, (_, i) => i / 199);
    const defaultSamples = draws.map(u => samplePlayerFindMs(run, fight, 12, () => u));
    const patientSamples = draws.map(u =>
      samplePlayerFindMs(run, fight, 12, () => u, { style: 'sloth_4s', timeLeftMs: 30_000, clockSpeedMult: run.clockSpeedMult })
    );
    expect(defaultSamples.some(ms => ms < HERO.slothWaitMs)).toBe(true);
    expect(patientSamples.every(ms => ms >= HERO.slothWaitMs)).toBe(true);
    // Natural long looks (> 4.25s) stay unchanged
    const slowIdx = defaultSamples.findIndex(ms => ms > HERO.slothWaitMs + 1000);
    expect(slowIdx).toBeGreaterThanOrEqual(0);
    expect(patientSamples[slowIdx]).toBe(defaultSamples[slowIdx]);
    // Nearly dry clock: clicks immediately instead of waiting past 0s
    const fastIdx = defaultSamples.findIndex(ms => ms < 2500);
    expect(fastIdx).toBeGreaterThanOrEqual(0);
    const urgent = samplePlayerFindMs(run, fight, 12, () => draws[fastIdx], {
      style: 'sloth_4s',
      timeLeftMs: 2_000,
      clockSpeedMult: run.clockSpeedMult,
    });
    expect(urgent).toBe(defaultSamples[fastIdx]);
  });

  it('audits Sleepy Sloth (4s wait) alongside the default Sleepy Sloth without colliding in PostHog comparisons', () => {
    expect(REAL_PLAYER_EXTRA_PROFILES.some(p => p.hero === 'Sleepy Sloth' && p.style === 'sloth_4s')).toBe(true);
    const audit = runRealPlayerAudit({ climbs: 4, difficulties: ['standard'], heroes: ['Sleepy Sloth'] });
    expect(audit.rows).toHaveLength(2);
    expect(audit.rows.map(r => r.label ?? r.hero)).toEqual(['Sleepy Sloth', 'Sleepy Sloth (4s wait)']);
    expect(audit.rows[1].style).toBe('sloth_4s');
    // compareWithRealFights keys against the baseline row, never overwritten by the alternate style row
    const baseRow = row({ hero: 'Sleepy Sloth', floors: Object.fromEntries([1, 2, 3, 4, 5, 6].map(f => [f, { tries: 100, wins: 95 }])) });
    const altRow = row({ hero: 'Sleepy Sloth', style: 'sloth_4s', label: 'Sleepy Sloth (4s wait)', floors: Object.fromEntries([1, 2, 3, 4, 5, 6].map(f => [f, { tries: 100, wins: 50 }])) });
    const events = Array.from({ length: 6 }, (_, i) => ({
      timestamp: `2026-12-30T00:0${i}:00Z`,
      properties: { mode: 'lab', fighter: 'Sleepy Sloth', lab_difficulty: 'standard', lab_run_id: `r${i}`, lab_floor: 1, outcome: 'won' },
    }));
    const compared = compareWithRealFights([baseRow, altRow], events);
    expect(compared).toHaveLength(1);
    expect(compared[0].expectedLost).toBeLessThan(1);
  });
});
