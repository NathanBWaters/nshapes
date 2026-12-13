/** Shared headless simulation fixtures & log-metric scanners for `src/adventure/balance/*`. */
import type { AttributeName } from '@/types';
import type { AdventureSave, LevelDef, RunState } from '../types';
import { ALL_ARMORY_WEAPON_IDS, getArmoryWeapon } from '../data/armory';
import { SLOT_4_UNLOCK_LEVEL_ID, SLOT_5_UNLOCK_LEVEL_ID } from '../data/features';
import { getLevel } from '../data/levels';
import { MAX_TUNING_TIER, weaponStatLines } from '../data/weaponStats';
import { BOTS, simulateRun, type BotProfile } from '../engine/bot';
import { totalCompoundingFightMult } from '../engine/fight';
import type { RunOverrides } from '../engine/run';
import { createMaxedSave } from '../progress';
import { seedOf } from './stats';

export const FIVE_TRAITS: readonly AttributeName[] = ['shape', 'color', 'number', 'shading', 'background'];
const TRAIT_BOARD_SIZE: Record<number, number | undefined> = { 4: 15, 5: 18 };

export interface DummyLevelOptions {
  name?: string; hp?: number; timer: number; hearts: number; traits: number;
  shadingSurge?: boolean; boardSize?: number; useExplicitBoardSize?: boolean;
  parry?: LevelDef['foes'][number]['parry']; hazards?: LevelDef['rules']['hazards'];
}

/** Build a standardized unkillable training-dummy LevelDef (`parry: null` by default). */
export const makeDummyLevel = (from: string, opts: DummyLevelOptions): LevelDef => {
  const ref = getLevel(from);
  return {
    ...ref,
    foes: [{ name: opts.name ?? 'Training Dummy', icon: ref.foes[0].icon, hp: opts.hp ?? 1e7, parry: opts.parry === undefined ? null : opts.parry }],
    rules: {
      ...ref.rules,
      attributes: FIVE_TRAITS.slice(0, opts.traits),
      boardSize: opts.useExplicitBoardSize ? opts.boardSize : (opts.boardSize ?? TRAIT_BOARD_SIZE[opts.traits]),
      shadingSurge: opts.shadingSurge, hazards: opts.hazards, moves: undefined, timer: opts.timer, hearts: opts.hearts,
    },
    challenge: { kind: 'noMistakes' },
  };
};

/** Set every Armory weapon to an exact level/tuning floor while unlocking 3–6 belt slots. */
export const makeGearFields = (
  levelFor: number | ((id: string) => number),
  tuned: boolean,
  allowSlots = 6
): Pick<AdventureSave, 'armory' | 'stars' | 'completedBounties' | 'legacyWeaponTiers' | 'weaponTuning' | 'upgrades'> => {
  const armory = [...ALL_ARMORY_WEAPON_IDS];
  const lvOf = typeof levelFor === 'function' ? levelFor : () => levelFor;
  const stars: Record<string, number> = {
    ...(allowSlots >= 4 ? { [SLOT_4_UNLOCK_LEVEL_ID]: 1 } : {}),
    ...(allowSlots >= 5 ? { [SLOT_5_UNLOCK_LEVEL_ID]: 1 } : {}),
  };
  return {
    armory, stars, completedBounties: [], upgrades: allowSlots >= 6 ? { charm_belt: 1 } : {},
    legacyWeaponTiers: Object.fromEntries(armory.map(id => [id, Math.max(0, lvOf(id) - 1)])),
    weaponTuning: tuned
      ? Object.fromEntries(armory.map(id => {
          const w = getArmoryWeapon(id);
          return [id, w ? Object.fromEntries(weaponStatLines(w, { level: lvOf(id), tuning: {} }).filter(l => l.tunable).map(l => [l.key, MAX_TUNING_TIER])) : {}];
        }))
      : {},
  };
};

/** Construct a clean bench save with exact weapon levels/tuning and empty belt/evolutions by default. */
export const makePureBenchSave = (
  levelFor: number | ((id: string) => number),
  tuned: boolean,
  allowSlots = 6,
  extra?: Partial<AdventureSave>
): AdventureSave => ({
  ...createMaxedSave(), ...makeGearFields(levelFor, tuned, allowSlots),
  charms: [], unlockedWeaponEvolutions: [], equippedEvolutions: {}, ...extra,
});

/** Expand `[weaponId, evoSlug]` tuples into `charms` and `equippedEvolutions`. */
export const gearFromPairs = (gear: readonly (readonly [string, string])[]) => ({
  charms: gear.map(([w]) => w),
  equippedEvolutions: Object.fromEntries(gear.map(([w, slug]) => [w, `${w}:${slug}`])),
});

/** Aggregate pre-multiplier Set base damage, total Set damage, and Synergy hook bonus across a fight log. */
export const scanSetDamage = (log: RunState['log'], withDimScale = false) => {
  let baseDmg = 0, setDmg = 0, synergyDmg = 0;
  for (const e of log) {
    if (e.kind !== 'set' || !e.set || e.setDamage <= 0) continue;
    const preMult = Math.max(0, e.set.baseDamageBeforeMult ?? e.set.cards + e.set.flatBonus);
    baseDmg += Math.min(e.setDamage, withDimScale ? preMult * Math.max(1, e.set.dimensionMultiplier ?? 1) : preMult);
    setDmg += e.setDamage;
    synergyDmg += Math.max(0, e.set.synergyBonus ?? 0);
  }
  return { baseDmg, setDmg, synergyDmg };
};

/** Opening and trailing `windowMs` DPM rates for a finished fight state. */
export const windowDpm = (log: RunState['log'], elapsedMs: number, windowMs = 30000) => {
  const endFrom = Math.max(0, elapsedMs - windowMs);
  const startWin = Math.max(1000, Math.min(windowMs, elapsedMs));
  const endWin = Math.max(1000, elapsedMs - endFrom);
  const start = log.filter(e => e.t < windowMs).reduce((a, e) => a + e.damage, 0) * (60000 / startWin);
  const end = log.filter(e => e.t >= endFrom).reduce((a, e) => a + e.damage, 0) * (60000 / endWin);
  return { start, end };
};

/** Remaining clock or moves share in `[0, 1]` (or `fallback` on untimed/move-free fights). */
export const clockLeftShare = (level: LevelDef, state: RunState, fallback = 0): number =>
  level.rules.timer && state.timeLeft !== null ? Math.max(0, state.timeLeft) / level.rules.timer
    : level.rules.moves && state.movesLeft !== null ? Math.max(0, state.movesLeft) / level.rules.moves : fallback;

export interface BeltBatchMetrics {
  damages: number[]; mults: number[]; evoCounters: number[]; matches: number[];
  wins: number; koWins: number; timerWins: number; survived: number; endHeartsSum: number;
}

/** Shared seeded simulation loop collecting damage, compounding mult, evoCounter, wins, and survival. */
export const runBeltBatch = (
  level: LevelDef, save: AdventureSave, runs: number, seedBase = 1000, bot: BotProfile = BOTS.average, overrides?: RunOverrides
): BeltBatchMetrics => {
  const out: BeltBatchMetrics = { damages: [], mults: [], evoCounters: [], matches: [], wins: 0, koWins: 0, timerWins: 0, survived: 0, endHeartsSum: 0 };
  const simOpts = overrides ? { skipPicks: true, overrides } : { skipPicks: true };
  for (let i = 0; i < runs; i++) {
    const { state } = simulateRun(level, save, bot, seedOf(i, seedBase), undefined, simOpts);
    out.damages.push(state.totalDamage);
    out.mults.push(totalCompoundingFightMult(state));
    out.evoCounters.push(state.evoCounter ?? 0);
    out.matches.push(state.matches);
    if (state.status === 'won') {
      out.wins += 1;
      if (state.endReason === 'defeated' || state.foeHp <= 0) out.koWins += 1;
      else out.timerWins += 1;
    }
    if (state.endReason !== 'hearts') out.survived += 1;
    out.endHeartsSum += state.hearts ?? 0;
  }
  return out;
};
