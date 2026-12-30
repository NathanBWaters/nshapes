/**
 * "Would this make me stronger right now?" People answer it by looking at a card and their build. The simulated player
 * answers it by trying: the next floor's first Sets, twice with the same luck, with the card and without it.
 */
import { findValidLabSets, pickLabHintSet, resolveLabMatch, startLabFloor, tickLabFightEnemy } from '../engine';
import type { LabRunState } from '../types';
import { TRIES } from './playerShop';

const TRY_SETS = 6;
const SET_MS = 5_000;

/** ln(damage) of the first Sets of the next floor. The foe cannot fall and the clock cannot run out. */
export const strengthNow = (start: LabRunState, luck: number): number => {
  let { run, fight } = startLabFloor({ ...start, rngState: luck });
  const endless = { foeHp: 1e15, timeLeftMs: fight.timeLeftMs };
  let damage = 0;
  for (let n = 0; n < TRY_SETS; n++) {
    fight = { ...fight, ...endless, status: 'playing' };
    run = { ...run, hearts: Math.max(3, run.hearts) };
    ({ run, fight } = tickLabFightEnemy(fight, run, SET_MS, { isChainPlaying: false }));
    const sets = findValidLabSets(fight.board, fight.activeAttributes, { limit: 40 });
    const set = pickLabHintSet(fight, run, sets) ?? sets[0];
    if (!set) break;
    const before = fight.damageDealt;
    const hit = resolveLabMatch(run, fight, [...set]);
    if (!hit.valid) break;
    ({ run, fight } = hit);
    damage += Math.max(0, fight.damageDealt - before);
  }
  return Math.log(Math.max(1, damage));
};

const meanStrength = (run: LabRunState, tries: number): number =>
  TRIES.slice(0, tries).reduce((sum, luck) => sum + strengthNow(run, luck), 0) / tries;

/** What a Roll changes. With everything else the same, the build is the same and need not be tried again. */
const NOT_THE_BUILD: readonly string[] = ['shop', 'stats', 'rngState'];
let last: { run: LabRunState; tries: number; strength: number } | null = null;
const sameBuild = (a: LabRunState, b: LabRunState): boolean =>
  (Object.keys(b) as (keyof LabRunState)[]).every(key => NOT_THE_BUILD.includes(key) || a[key] === b[key]);
const strengthOf = (run: LabRunState, tries: number): number => {
  if (!last || last.tries !== tries || !sameBuild(last.run, run)) last = { run, tries, strength: meanStrength(run, tries) };
  return last.strength;
};

/** How much stronger each of these is than `now`, as ln(ratio). */
export const strengthGains = (now: LabRunState, options: readonly (LabRunState | null)[], tries: number = TRIES.length): number[] => {
  const base = strengthOf(now, tries);
  return options.map(o => (o ? meanStrength(o, tries) - base : 0));
};
