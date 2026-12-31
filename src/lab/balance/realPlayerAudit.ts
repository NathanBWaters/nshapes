/**
 * Hero balance as real players meet it (`realPlayerAudit.ts`), and the check that keeps it honest.
 *
 *  1. `runRealPlayerAudit` climbs with every hero on every difficulty using the typical player
 *     (`styles.ts`), who plays and shops as real ones were measured to,
 *     not a bot that always takes the best Set, and grades the spread between heroes.
 *  2. `compareWithRealFights` puts those predictions beside real `fight_ended` events. If people lose far more
 *     (or less) than predicted with a hero, the simulator is wrong about that hero: fix it before tuning anything.
 */
import type { CharacterName } from '@/types';
import { LAB_FIGHTER_PASSIVES } from '../catalog';
import type { LabDifficultyId } from '../types';
import type { RealPlayerStyle } from './playerModel';
import { simulateSummitPeakRun } from './simBot';
import { share, withoutLuck } from './stats';
import { configForStyle, playStyle } from './styles';

const FLOORS = [1, 2, 3, 4, 5, 6] as const;

export interface RealPlayerProfile {
  hero: CharacterName;
  style: RealPlayerStyle;
  label: string;
}

/** Extra simulator characters representing deliberate hero playstyles audited beside the 15 default heroes. */
export const REAL_PLAYER_EXTRA_PROFILES: readonly RealPlayerProfile[] = [
  { hero: 'Sleepy Sloth', style: 'sloth_4s', label: 'Sleepy Sloth (4s wait)' },
] as const;

/**
 * What `--check` holds every hero to on Standard, climbing with both Retries. The player is the median person, who should
 * get to the top 45 to 70% of the time (`goals.ts`), so no hero may be far under that. (Until v0.1.516 it was the two who
 * play the most, and the limits were 72% and 28 points.) A hero fails when luck cannot explain it:
 * of 16 rows with 100 climbs each, one is always 8 points lower than it should be.
 */
export const REAL_PLAYER_GATES = {
  weakestStandardClear: 0.4,
  standardSpread: 0.2,
  /** A warm-up floor is hardly ever lost. */
  warmUpFloorWin: 0.85,
} as const;

export interface RealPlayerFloor {
  tries: number;
  wins: number;
}

export interface RealPlayerRow {
  hero: CharacterName;
  /** Optional alternate player style (e.g. `'sloth_4s'` for a patient Sleepy Sloth who always waits 4s). */
  style?: RealPlayerStyle;
  /** Display label in reports when `style` is set; defaults to `hero`. */
  label?: string;
  difficulty: LabDifficultyId;
  climbs: number;
  /** Share of climbs that reach the top using up to 2 Retries. */
  clearRate: number;
  /** Share of climbs that reach the top without losing a fight. */
  flawlessRate: number;
  floors: Record<number, RealPlayerFloor>;
}

export interface RealPlayerReport {
  climbsPerHero: number;
  rows: RealPlayerRow[];
  failures: string[];
}

export const simulateRealPlayerRow = (
  hero: CharacterName,
  difficulty: LabDifficultyId,
  climbs: number,
  seedBase = 11_000_000,
  opts?: { style?: RealPlayerStyle; label?: string }
): RealPlayerRow => {
  const floors: Record<number, RealPlayerFloor> = Object.fromEntries(FLOORS.map(f => [f, { tries: 0, wins: 0 }]));
  let clears = 0;
  let flawless = 0;
  for (let i = 0; i < climbs; i++) {
    const run = simulateSummitPeakRun(hero, seedBase + i * 199, {
      difficulty,
      ...configForStyle(playStyle('typical'), i),
      ...(opts?.style ? { playerStyle: opts.style } : {}),
    });
    if (run.clearedMainClimb) clears += 1;
    if (run.clearedMainClimb && run.floors.every(f => f.won)) flawless += 1;
    for (const f of run.floors) {
      const floor = floors[f.floor];
      if (!floor) continue;
      floor.tries += 1;
      if (f.won) floor.wins += 1;
    }
  }
  return {
    hero,
    ...(opts?.style ? { style: opts.style } : {}),
    ...(opts?.label ? { label: opts.label } : {}),
    difficulty,
    climbs,
    clearRate: clears / climbs,
    flawlessRate: flawless / climbs,
    floors,
  };
};

export const gradeRealPlayerRows = (rows: readonly RealPlayerRow[]): string[] => {
  const standard = rows.filter(r => r.difficulty === 'standard');
  if (standard.length === 0) return [];
  const failures: string[] = [];
  const pct = (x: number) => `${Math.round(x * 100)}%`;
  for (const r of standard) {
    const name = r.label ?? r.hero;
    if (share(r.clearRate * r.climbs, r.climbs).high < REAL_PLAYER_GATES.weakestStandardClear) {
      failures.push(`${name} clears Standard ${pct(r.clearRate)} of the time (needs ${pct(REAL_PLAYER_GATES.weakestStandardClear)})`);
    }
    for (const f of [1, 2]) {
      const floor = r.floors[f];
      if (floor.tries > 0 && share(floor.wins, floor.tries).high < REAL_PLAYER_GATES.warmUpFloorWin) {
        failures.push(`${name} wins Floor ${f} only ${pct(floor.wins / floor.tries)} of the time (needs ${pct(REAL_PLAYER_GATES.warmUpFloorWin)})`);
      }
    }
  }
  const errors = standard.map(r => { const e = share(r.clearRate * r.climbs, r.climbs); return (e.high - e.low) / (2 * 1.96); });
  const rates = withoutLuck(standard.map(r => r.clearRate), errors);
  const spread = Math.max(...rates) - Math.min(...rates);
  if (spread > REAL_PLAYER_GATES.standardSpread) {
    failures.push(`Best and worst hero on Standard are ${Math.round(spread * 100)} points apart (limit ${Math.round(REAL_PLAYER_GATES.standardSpread * 100)})`);
  }
  return failures;
};

/** Every climb the audit makes: one row each, so they can be played on several processes at once. */
export interface RealPlayerJob {
  hero: CharacterName;
  difficulty: LabDifficultyId;
  climbs: number;
  style?: RealPlayerStyle;
  label?: string;
}

export const realPlayerJobs = (opts: {
  climbs: number;
  difficulties?: readonly LabDifficultyId[];
  heroes?: readonly CharacterName[];
  includeExtraProfiles?: boolean;
}): RealPlayerJob[] => {
  const heroes = opts.heroes ?? LAB_FIGHTER_PASSIVES.map(p => p.fighter);
  const extraProfiles =
    opts.includeExtraProfiles === false
      ? []
      : REAL_PLAYER_EXTRA_PROFILES.filter(p => heroes.includes(p.hero));
  return (opts.difficulties ?? (['standard', 'challenging', 'big_brain'] as const)).flatMap(difficulty =>
    [...heroes.map(hero => ({ hero })), ...extraProfiles].map(who => ({ ...who, difficulty, climbs: opts.climbs }))
  );
};

export const playRealPlayerJob = ({ hero, difficulty, climbs, style, label }: RealPlayerJob): RealPlayerRow =>
  simulateRealPlayerRow(hero, difficulty, climbs, undefined, style ? { style, label } : undefined);

export const toRealPlayerReport = (climbs: number, rows: RealPlayerRow[]): RealPlayerReport => ({
  climbsPerHero: climbs,
  rows,
  failures: gradeRealPlayerRows(rows),
});

export const runRealPlayerAudit = (opts: Parameters<typeof realPlayerJobs>[0]): RealPlayerReport =>
  toRealPlayerReport(opts.climbs, realPlayerJobs(opts).map(playRealPlayerJob));

// ─── Predictions beside real fights ──────────────────────────────────────────

export interface HeroSurprise {
  hero: string;
  /** First tries at a floor. Retries of the same lost build are left out: they are not new evidence. */
  fights: number;
  lost: number;
  expectedLost: number;
  /** Chance of a result at least this far from the prediction, if the prediction were right. */
  chance: number;
  verdict: 'as predicted' | 'harder than predicted' | 'easier than predicted' | 'too few fights';
}

const MIN_FIGHTS = 5;
const SURPRISE = 0.05;

/** Chance of each number of losses, given each fight's own chance of being lost. */
const lossDistribution = (lossChances: readonly number[]): number[] => {
  let dist = [1];
  for (const p of lossChances) {
    const next = new Array<number>(dist.length + 1).fill(0);
    dist.forEach((mass, k) => {
      next[k] += mass * (1 - p);
      next[k + 1] += mass * p;
    });
    dist = next;
  }
  return dist;
};

export const compareWithRealFights = (
  rows: readonly RealPlayerRow[],
  events: readonly Record<string, unknown>[]
): HeroSurprise[] => {
  const predicted = new Map(rows.filter(r => !r.style || r.style === 'default').map(r => [`${r.hero}|${r.difficulty}`, r]));
  const fights = events
    .map(e => ({ at: String(e.timestamp ?? ''), p: (e.properties ?? e) as Record<string, unknown> }))
    .filter(({ p }) => p.mode === 'lab' && p.lab_is_coop !== true && (p.outcome === 'won' || p.outcome === 'lost'))
    .sort((a, b) => a.at.localeCompare(b.at));

  const seen = new Set<string>();
  const byHero = new Map<string, { chances: number[]; lost: number }>();
  for (const { p } of fights) {
    const floor = Number(p.lab_floor);
    const row = predicted.get(`${String(p.fighter)}|${String(p.lab_difficulty ?? 'standard')}`);
    const cell = row?.floors[floor];
    if (!row || !cell || cell.tries === 0) continue;
    const firstTry = `${String(p.lab_run_id)}|${floor}`;
    if (seen.has(firstTry)) continue;
    seen.add(firstTry);
    const hero = byHero.get(row.hero) ?? { chances: [], lost: 0 };
    hero.chances.push((cell.tries - cell.wins + 1) / (cell.tries + 2));
    if (p.outcome === 'lost') hero.lost += 1;
    byHero.set(row.hero, hero);
  }

  return [...byHero]
    .map(([hero, { chances, lost }]): HeroSurprise => {
      const expectedLost = chances.reduce((s, x) => s + x, 0);
      const dist = lossDistribution(chances);
      const harder = lost >= expectedLost;
      const chance = dist.reduce((s, mass, k) => s + ((harder ? k >= lost : k <= lost) ? mass : 0), 0);
      const verdict =
        chances.length < MIN_FIGHTS ? 'too few fights' : chance > SURPRISE ? 'as predicted' : harder ? 'harder than predicted' : 'easier than predicted';
      return { hero, fights: chances.length, lost, expectedLost, chance, verdict };
    })
    .sort((a, b) => a.chance - b.chance);
};
