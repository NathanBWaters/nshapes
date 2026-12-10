/**
 * Game analytics schema & single-event emitter (`fight_ended`).
 *
 * Strictly enforces the ONE-EVENT-PER-GAME rule:
 * - Adventure finished rounds stage `fight_ended` via `stageAdventureFight`
 *   while results are visible, merge player 👍/👎 + tag feedback directly into
 *   the staged event (`rateFight` -> `updateFightFeedbackInAnalytics`), and
 *   dispatch the single wide event on leaving results / app background.
 * - Abandoned/restarted Adventure fights, Free Play sessions, and Classic runs
 *   also emit at most one `fight_ended` wide event each.
 * - `replayFight(getLevel(level_id), save, recording)` deterministically rebuilds
 *   every Adventure fight server-side or locally.
 */
import { MAIN_LEVELS, mainIndexOf } from '@/adventure/data/levels';
import type { CauldronWagerTier } from '@/adventure/data/relief';
import { resolveEquippedEvoId } from '@/adventure/engine/evolutions';
import type { BattleRecord } from '@/adventure/history';
import type { FightTape } from '@/adventure/engine/replay';
import type {
  AdventureSave,
  BiomeId,
  DimensionProfile,
  LevelDef,
  LevelHazards,
  ParrySpec,
  RunState,
  ScalingPassiveId,
  SummitRunScaling,
} from '@/adventure/types';
import { round3 } from './normalizers';
import {
  capture,
  commitStagedEvent,
  stageEvent,
  updateFightFeedbackInAnalytics,
  type FightProfileUpdate,
} from './posthog';
import type { FunRating, FunTag } from './ratingTypes';

export const FIGHT_EVENT = 'fight_ended';
export const FIGHT_RATED_EVENT = 'fight_rated';

export type { FunRating, FunTag };

export const POSITIVE_FUN_TAGS: readonly { id: FunTag; label: string }[] = [
  { id: 'great_build', label: 'Great build' },
  { id: 'close_call', label: 'Close call' },
  { id: 'satisfying_combos', label: 'Juicy combos' },
  { id: 'fair_challenge', label: 'Fair challenge' },
];

export const NEGATIVE_FUN_TAGS: readonly { id: FunTag; label: string }[] = [
  { id: 'too_hard', label: 'Too punishing' },
  { id: 'too_easy', label: 'Too easy' },
  { id: 'unfair_rng', label: 'Bad board RNG' },
  { id: 'too_slow', label: 'Too slow' },
  { id: 'confusing', label: 'Confusing' },
  { id: 'bug_in_game', label: 'Bug in game' },
];

export const FUN_TAG_LABELS: Record<FunTag, string> = {
  great_build: 'Great build',
  close_call: 'Close call',
  satisfying_combos: 'Juicy combos',
  fair_challenge: 'Fair challenge',
  too_hard: 'Too punishing',
  too_easy: 'Too easy',
  unfair_rng: 'Bad board RNG',
  too_slow: 'Too slow',
  confusing: 'Confusing',
  bug_in_game: 'Bug in game',
};

const medianOf = (values: number[]): number | null => {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? Math.round(sorted[mid])
    : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
};

/** 1-based position along the campaign main path (side branches map to their root main level's ordinal). */
export const levelOrderOf = (level: LevelDef): number => {
  const direct = MAIN_LEVELS.findIndex(l => l.id === level.id);
  if (direct >= 0) return direct + 1;
  const root = mainIndexOf(level);
  return root >= 0 ? root + 1 : 0;
};

export interface SpireFightMeta {
  runId: string;
  act: number;
  floor: number;
  ascension: number;
  endless: boolean;
  nodeKind: 'skirmish' | 'elite' | 'boss';
  weaponLevels: Readonly<Record<string, number>>;
  parries: number;
  perfectParries: number;
  summitScaling?: SummitRunScaling;
  scalingPassive?: ScalingPassiveId | null;
  startingHearts?: number;
  baseMaxHearts?: number;
  startingHints?: number;
  startingGraces?: number;
  boardSize?: number;
  timerSec?: number;
  shadingSurge?: boolean;
  dimensions?: DimensionProfile | null;
  hazards?: LevelHazards | null;
  parry?: ParrySpec | null;
  biome?: BiomeId;
  difficulty?: 1 | 2 | 3 | 4 | 5;
  extraEvolutionDurationMs?: number;
  extraEvolutionChargeBonus?: number;
  choices?: {
    offered: readonly string[];
    picked: readonly string[];
    bought: readonly string[];
    rerolls: number;
  };
}

export interface FightEventExtras {
  fightId?: string;
  funRating?: FunRating | null;
  funTags?: FunTag[];
  replayOpened?: boolean;
  afterSave?: AdventureSave;
  spire?: SpireFightMeta;
  /** True when Friendly Tailwind loss-streak relief was active (excluded from standard balance cohorts). */
  tailwindActive?: boolean;
  /** Active Starfall Cauldron upward coin wager tier (0 = Standard, 1 = Bold, 2 = Starfall). */
  cauldronWager?: CauldronWagerTier;
}

const highestWorldFromSave = (save: AdventureSave, wonWorld: number | null): number => {
  let highest = wonWorld ?? 1;
  for (const [id, stars] of Object.entries(save.stars ?? {})) {
    if ((stars ?? 0) > 0) {
      const w = Number(id.split('-')[0]) || 1;
      if (w > highest) highest = w;
    }
  }
  return highest;
};

export const fightEventProps = (
  level: LevelDef,
  run: RunState,
  record: BattleRecord,
  tape: FightTape,
  extras: FightEventExtras = {}
) => {
  const world = Number(level.id.split('-')[0]) || null;
  const fightId = extras.fightId ?? record.fightId ?? `${record.at}-${tape.recording.seed}`;
  const funRating = extras.funRating ?? record.funRating ?? null;
  const funTags = extras.funTags ?? record.funTags ?? [];
  const funScore = funRating === 'up' ? 1 : funRating === 'down' ? 0 : null;

  const findTimes = run.log
    .filter(e => e.kind === 'set' && e.set && e.set.sinceLastMs > 0)
    .map(e => e.set!.sinceLastMs);
  const medianFindMs = medianOf(findTimes);
  const maxDroughtMs = findTimes.length > 0 ? Math.max(...findTimes) : Math.round(run.elapsedMs);

  const triggeredDamage = run.log.reduce((sum, e) => sum + Math.max(0, e.damage - e.setDamage), 0);
  const triggeredDamageShare = record.damage > 0 ? round3(triggeredDamage / record.damage) : 0;
  const biggestHitShare = record.damage > 0 ? round3(record.biggestHit / record.damage) : 0;
  const foeHpPctLeft = run.foeMaxHp > 0 ? round3(Math.max(0, run.foeHp) / run.foeMaxHp) : 0;
  const closeCall =
    (record.outcome === 'won' && run.hearts !== null && run.hearts <= 1) ||
    (record.outcome === 'lost' && foeHpPctLeft <= 0.15);
  const diedWithHints = record.outcome === 'lost' && (run.stats.hints ?? 0) > 0;
  // Sets made on a card that was being pointed out: a guided step, the companion's stuck help, a hint or an auto-hint.
  // With `max_drought_ms` it says how much a player leans on help, and where.
  const helpedSets = tape.recording.actions.filter(x => 'a' in x && x.a.type === 'MATCH' && x.a.hinted === true).length;

  const totalStarsBefore = Object.values(tape.save.stars ?? {}).reduce((a, b) => a + b, 0);
  const levelsClearedBefore = Object.values(tape.save.stars ?? {}).filter(s => s > 0).length;
  const accuracy =
    record.sets + record.mistakes > 0 ? round3(record.sets / (record.sets + record.mistakes)) : null;

  const spire = extras.spire;
  const tailwindActive = Boolean(extras.tailwindActive ?? run.tailwindActive ?? false);
  const cauldronWager: CauldronWagerTier = extras.cauldronWager ?? run.cauldronWager ?? 0;
  const parries = spire?.parries ?? run.parriesLanded ?? run.fightMetrics?.parries ?? 0;
  const perfectParries =
    spire?.perfectParries ?? run.perfectParriesLanded ?? run.fightMetrics?.perfectParries ?? 0;

  const equippedEvolutions: Record<string, string> = {};
  if (run.features?.has('evolutions')) {
    const explicitEvos = {
      ...(record.equippedEvolutions ?? {}),
      ...(run.equippedEvolutions ?? {}),
    };
    const unlockedEvos = run.unlockedWeaponEvolutions ?? tape.save.unlockedWeaponEvolutions ?? [];
    const activeByWeapon = new Map((run.weaponEvolutions ?? []).map(t => [t.weaponId, t.evoId]));
    for (const w of run.weapons) {
      const evoId = activeByWeapon.get(w.id) ?? resolveEquippedEvoId(w.id, explicitEvos, unlockedEvos);
      if (typeof evoId === 'string' && evoId.length > 0) equippedEvolutions[w.id] = evoId;
    }
  }
  const peakBaseDamage = Math.round(run.fightMetrics?.maxBaseDamage ?? record.peakBaseDamage ?? 0);
  const synergyScoreTotal = Object.values(run.synergy ?? {}).reduce(
    (sum, v) => sum + (typeof v === 'number' && Number.isFinite(v) ? v : 0),
    0
  );
  const weaponEvosTriggered: Record<string, number> = { ...(run.fightMetrics?.weaponEvos ?? {}) };

  return {
    fight_id: fightId,
    mode: spire ? 'spire' : 'adventure',
    level_id: level.id,
    level_name: level.name,
    level_order: spire ? spire.floor : levelOrderOf(level),
    world: spire ? spire.act : world,
    side_path: !!level.branchOf,
    boss: !!level.isBoss,
    practice: !!level.rules.sandbox,
    ...(spire
      ? {
          spire_run_id: spire.runId,
          spire_act: spire.act,
          spire_floor: spire.floor,
          spire_ascension: spire.ascension,
          spire_endless: spire.endless,
          spire_node_kind: spire.nodeKind,
          spire_weapon_levels: spire.weaponLevels,
          spire_summit_scaling: spire.summitScaling ?? run.summitScaling ?? null,
          spire_scaling_passive:
            spire.scalingPassive !== undefined ? spire.scalingPassive : (run.scalingPassive ?? null),
          spire_starting_hearts: spire.startingHearts ?? run.log[0]?.hearts ?? null,
          spire_base_max_hearts: spire.baseMaxHearts ?? level.rules.hearts ?? null,
          spire_starting_hints: spire.startingHints ?? level.rules.startingHints ?? null,
          spire_starting_graces: spire.startingGraces ?? level.rules.startingGraces ?? null,
          spire_board_size: spire.boardSize ?? level.rules.boardSize ?? null,
          spire_timer_sec: spire.timerSec ?? level.rules.timer ?? null,
          spire_shading_surge:
            spire.shadingSurge !== undefined ? spire.shadingSurge : (level.rules.shadingSurge ?? null),
          spire_dimensions:
            spire.dimensions !== undefined ? spire.dimensions : (level.rules.dimensions ?? null),
          spire_hazards: spire.hazards !== undefined ? spire.hazards : (level.rules.hazards ?? null),
          spire_parry: spire.parry !== undefined ? spire.parry : (level.foes[0]?.parry ?? null),
          spire_biome: spire.biome ?? level.biome ?? null,
          spire_difficulty: spire.difficulty ?? level.difficulty ?? null,
          spire_extra_evo_duration_ms:
            spire.extraEvolutionDurationMs ?? level.rules.extraEvolutionDurationMs ?? 0,
          spire_extra_evo_charge_bonus:
            spire.extraEvolutionChargeBonus ?? level.rules.extraEvolutionChargeBonus ?? 0,
        }
      : {}),
    parries,
    perfect_parries: perfectParries,
    foe: record.foe,
    fighter: record.fighter,
    outcome: record.outcome,
    end_reason: run.endReason ?? null,
    stars: record.stars,
    // How many times this level had been started before this fight
    attempt: (tape.save.plays?.[level.id] ?? 0) + 1,
    best_stars_before: tape.save.stars?.[level.id] ?? 0,
    total_stars_before: totalStarsBefore,
    levels_cleared_before: levelsClearedBefore,
    damage: record.damage,
    dpm: record.dpm,
    biggest_hit: record.biggestHit,
    biggest_hit_share: biggestHitShare,
    peak_base_damage: peakBaseDamage,
    synergy_score_total: synergyScoreTotal,
    triggered_damage: triggeredDamage,
    triggered_damage_share: triggeredDamageShare,
    sets: record.sets,
    mistakes: record.mistakes,
    accuracy,
    duration_ms: record.durationMs,
    median_find_ms: medianFindMs,
    max_drought_ms: maxDroughtMs,
    hearts_left: run.hearts,
    max_hearts: run.maxHearts,
    foe_hp_left: Math.max(0, Math.round(run.foeHp)),
    foe_max_hp: run.foeMaxHp,
    foe_hp_pct_left: foeHpPctLeft,
    close_call: closeCall,
    died_with_hints: diedWithHints,
    helped_sets: helpedSets,
    hints_used: run.roundStats?.hintsUsed ?? 0,
    graces_used: run.roundStats?.gracesUsed ?? 0,
    coins: record.coins,
    evolutions: record.evolutions,
    evolutions_forged: run.forgedEvolutions ?? [],
    equipped_evolutions: equippedEvolutions,
    weapon_evos_triggered: weaponEvosTriggered,
    waves_reached: run.wave,
    xp_level: 0,
    weapons: record.weapons,
    weapons_offered: [...(spire?.choices?.offered ?? []), ...(tape.choices?.offered ?? [])],
    weapons_picked: [...(spire?.choices?.picked ?? []), ...(tape.choices?.picked ?? [])],
    weapons_bought: [...(spire?.choices?.bought ?? []), ...(tape.choices?.bought ?? [])],
    shop_rerolls: (spire?.choices?.rerolls ?? 0) + (tape.choices?.rerolls ?? 0),
    charms: tape.save.charms,
    skill_nodes: run.skillNodes.length,
    fun_rating: funRating,
    fun_score: funScore,
    fun_tags: funTags,
    replay_opened: extras.replayOpened ?? false,
    tailwindActive,
    cauldronWager,
    seed: tape.recording.seed,
    recording_format: tape.recording.format,
    recording: tape.recording,
    save: tape.save,
  };
};

const buildAdventureProfileDelta = (
  level: LevelDef,
  run: RunState,
  record: BattleRecord,
  tape: FightTape,
  extras: FightEventExtras
): FightProfileUpdate => {
  if (extras.spire) {
    return {
      mode: 'spire',
      outcome: record.outcome,
      durationMs: record.durationMs,
      fighter: record.fighter,
      weapons: record.weapons,
      spireFloor: extras.spire.floor,
      spireAct: extras.spire.act,
      funRating: extras.funRating ?? record.funRating ?? null,
    };
  }
  const saveAfter = extras.afterSave ?? tape.save;
  const world = Number(level.id.split('-')[0]) || 1;
  return {
    mode: 'adventure',
    outcome: record.outcome,
    durationMs: record.durationMs,
    fighter: record.fighter,
    weapons: record.weapons,
    levelOrder: levelOrderOf(level),
    levelId: level.id,
    world,
    highestWorldUnlocked: highestWorldFromSave(saveAfter, record.outcome === 'won' ? world : null),
    levelsClearedCount: Object.values(saveAfter.stars ?? {}).filter(s => (s ?? 0) > 0).length,
    starsTotal: Object.values(saveAfter.stars ?? {}).reduce((a, b) => a + (b ?? 0), 0),
    unlocksCount:
      (saveAfter.armory?.length ?? 0) +
      (saveAfter.unlockedFighters?.length ?? 0),
    funRating: extras.funRating ?? record.funRating ?? null,
  };
};

/**
 * Stages `fight_ended` while the results screen is displayed so any 👍/👎 feedback
 * merges directly into that single event without inflating event volume.
 */
export const stageAdventureFight = (
  level: LevelDef,
  run: RunState,
  record: BattleRecord,
  tape: FightTape,
  extras: FightEventExtras = {}
): string => {
  const fightId = extras.fightId ?? record.fightId ?? `${record.at}-${tape.recording.seed}`;
  const props = fightEventProps(level, run, record, tape, { ...extras, fightId });
  const profileDelta = buildAdventureProfileDelta(level, run, record, tape, extras);
  stageEvent(FIGHT_EVENT, props, { fightId, profileDelta });
  return fightId;
};

/** Stages a Starfall Spire `fight_ended` event while the reward/end screen is visible so 👍/👎 feedback merges in place. */
export const stageSpireFight = (
  level: LevelDef,
  run: RunState,
  record: BattleRecord,
  tape: FightTape,
  extras: FightEventExtras & { spire: SpireFightMeta }
): string => stageAdventureFight(level, run, record, tape, extras);

/** Flushes a staged Adventure `fight_ended` event when leaving results or backgrounding. */
export const commitAdventureFight = (reason: string = 'navigation'): boolean =>
  commitStagedEvent(reason, true);

/** Flushes a staged Starfall Spire `fight_ended` event when leaving rewards/end screen or backgrounding. */
export const commitSpireFight = (reason: string = 'spire_navigation'): boolean =>
  commitStagedEvent(reason, true);

/**
 * Updates fun rating & tags on an active staged `fight_ended` event (emitting 0 extra
 * events), or falls back to a lightweight retrospective `fight_rated` event when the
 * fight was already flushed to PostHog earlier (e.g. after `app_backgrounded` while
 * viewing Results/Spire, or rated later from Camp -> History).
 */
export const rateFight = (
  fightId: string,
  feedback: { funRating: FunRating | null; funTags: FunTag[] },
  extra: { replayOpened?: boolean; source?: 'results' | 'history' | 'free_play' | 'classic' | 'spire' } = {}
): { updatedStaged: boolean } => {
  const updatedStaged = updateFightFeedbackInAnalytics(fightId, feedback, {
    replayOpened: extra.replayOpened,
  });
  if (!updatedStaged && feedback.funRating !== null) {
    capture(FIGHT_RATED_EVENT, {
      fight_id: fightId,
      fun_rating: feedback.funRating,
      fun_score: feedback.funRating === 'up' ? 1 : 0,
      fun_tags: feedback.funTags,
      source: extra.source ?? 'results',
    });
  }
  return { updatedStaged };
};

/** Marks on the currently staged event whether the player inspected FightReplay without overwriting ratings. */
export const markReplayOpened = (fightId: string): boolean =>
  updateFightFeedbackInAnalytics(fightId, {}, { replayOpened: true });

/** Sends one `fight_ended` event immediately (used for abandoned/restarted mid-fight runs). */
export const trackFight = (
  level: LevelDef,
  run: RunState,
  record: BattleRecord,
  tape: FightTape,
  extras: FightEventExtras = {}
) =>
  capture(FIGHT_EVENT, fightEventProps(level, run, record, tape, extras), {
    profileDelta: buildAdventureProfileDelta(level, run, record, tape, extras),
  });

export interface FreePlayFightPayload {
  fightId: string;
  difficulty: string;
  fighter: string;
  weapons: string[];
  sets: number;
  mistakes: number;
  score: number;
  durationMs: number;
  funRating: FunRating | null;
}

/** Emits a single wide `fight_ended` event when a Free Play session ends with at least one Set or mistake. */
export const trackFreePlayFight = (p: FreePlayFightPayload) => {
  const funScore = p.funRating === 'up' ? 1 : p.funRating === 'down' ? 0 : null;
  const accuracy = p.sets + p.mistakes > 0 ? round3(p.sets / (p.sets + p.mistakes)) : null;
  capture(
    FIGHT_EVENT,
    {
      fight_id: p.fightId,
      mode: 'free_play',
      level_id: `freeplay-${p.difficulty}`,
      level_name: `Free Play (${p.difficulty})`,
      difficulty: p.difficulty,
      outcome: 'left',
      fighter: p.fighter,
      weapons: p.weapons,
      sets: p.sets,
      mistakes: p.mistakes,
      accuracy,
      damage: p.score,
      duration_ms: Math.max(0, Math.round(p.durationMs)),
      fun_rating: p.funRating,
      fun_score: funScore,
      fun_tags: [],
    },
    {
      profileDelta: {
        mode: 'free_play',
        outcome: 'left',
        durationMs: p.durationMs,
        fighter: p.fighter,
        weapons: p.weapons,
        funRating: p.funRating,
      },
    }
  );
};
