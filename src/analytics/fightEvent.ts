/** Game analytics schema & single-event emitter (`fight_ended`). Enforces one wide event per game. */
import { MAIN_LEVELS, mainIndexOf } from '@/adventure/data/levels';
import { resolveEquippedEvoId } from '@/adventure/engine/evolutions';
import type { BattleRecord } from '@/adventure/history';
import type { FightRecording, FightTape } from '@/adventure/engine/replay';
import type {
  AdventureSave, BiomeId, BountyStats, DimensionProfile, LevelDef, LevelHazards, ParrySpec, RunState, SummitRunScaling,
} from '@/adventure/types';
import { capture, commitStagedEvent, stageEvent, updateFightFeedbackInAnalytics, type FightProfileUpdate } from './posthog';
import type { FunRating, FunTag } from './ratingTypes';

const round3 = (n: number): number => Math.round(n * 1000) / 1000;
const median = (vals: readonly number[]): number => {
  if (vals.length === 0) return 0;
  const s = [...vals].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};

export const FIGHT_EVENT = 'fight_ended';
export const FIGHT_RATED_EVENT = 'fight_rated';
export type { FunRating, FunTag };

export const POSITIVE_FUN_TAGS: readonly { id: FunTag; label: string }[] = [
  { id: 'great_build', label: 'Great build' }, { id: 'close_call', label: 'Close call' },
  { id: 'satisfying_combos', label: 'Juicy combos' }, { id: 'fair_challenge', label: 'Fair challenge' },
];
export const NEGATIVE_FUN_TAGS: readonly { id: FunTag; label: string }[] = [
  { id: 'too_hard', label: 'Too punishing' }, { id: 'too_easy', label: 'Too easy' },
  { id: 'unfair_rng', label: 'Bad board RNG' }, { id: 'too_slow', label: 'Too slow' },
  { id: 'confusing', label: 'Confusing' }, { id: 'bug_in_game', label: 'Bug in game' },
];
export const FUN_TAG_LABELS = Object.fromEntries(
  [...POSITIVE_FUN_TAGS, ...NEGATIVE_FUN_TAGS].map(t => [t.id, t.label])
) as Record<FunTag, string>;

export const levelOrderOf = (level: LevelDef): number => {
  const direct = MAIN_LEVELS.findIndex(l => l.id === level.id);
  if (direct >= 0) return direct + 1;
  const root = mainIndexOf(level);
  return root >= 0 ? root + 1 : 0;
};

export interface SpireFightMeta {
  runId: string; act: number; floor: number; ascension: number; endless: boolean;
  nodeKind: 'skirmish' | 'elite' | 'boss'; weaponLevels: Readonly<Record<string, number>>;
  parries: number; perfectParries: number; summitScaling?: SummitRunScaling;
  startingHearts?: number; baseMaxHearts?: number; startingHints?: number; boardSize?: number; timerSec?: number;
  shadingSurge?: boolean; dimensions?: DimensionProfile | null; hazards?: LevelHazards | null; parry?: ParrySpec | null;
  biome?: BiomeId; difficulty?: 1 | 2 | 3 | 4 | 5; extraEvolutionDurationMs?: number; extraEvolutionChargeBonus?: number;
  choices?: { offered: readonly string[]; picked: readonly string[]; bought: readonly string[]; rerolls: number };
}

export interface FightEventExtras {
  fightId?: string; funRating?: FunRating | null; funTags?: FunTag[]; replayOpened?: boolean;
  afterSave?: AdventureSave; spire?: SpireFightMeta; tailwindActive?: boolean;
}

const MAX_ANALYTICS_RECORDING_BYTES = 40_000;
const SLOT_UNLOCK_LEVEL_IDS = new Set(['1-10', '2-10']);

const EMPTY_BOUNTY_STATS: BountyStats = {
  totalSets: 0, rainbowSets: 0, purityChains: 0, threeStepPurities: 0,
  flawlessTimedWins: 0, maxOverkill: 0, evolutionsForged: 0, destructiveFights: 0,
  trapsDefused: 0, biggestHit: 0, parriesLanded: 0, fighterWins: {},
};

/**
 * Strip non-replay save bloat (bounty progress, cosmetics, play history, unequipped armory)
 * while preserving 100% of fields read by `replayFight()` / `startingLoadout()` / `resolveRunReliefOptions()`.
 */
export function compactSaveForAnalytics(save: AdventureSave, level: LevelDef): AdventureSave {
  const isSandbox = Boolean(level.rules.sandbox);
  const equippedCharms = [...new Set(save.charms ?? [])].filter(id => (save.armory ?? []).includes(id));
  const charmSet = new Set(equippedCharms);

  const pickByCharm = <T,>(rec: Record<string, T> | undefined): Record<string, T> => {
    const out: Record<string, T> = {};
    if (!rec) return out;
    for (const id of equippedCharms) {
      if (rec[id] !== undefined) out[id] = rec[id];
    }
    return out;
  };

  const compactStars: Record<string, number> = {};
  for (const [k, v] of Object.entries(save.stars ?? {})) {
    if ((v ?? 0) > 0 && (isSandbox || k === level.id || SLOT_UNLOCK_LEVEL_IDS.has(k))) {
      compactStars[k] = v;
    }
  }
  const compactCleared = (save.clearedLevels ?? []).filter(
    id => isSandbox || id === level.id || SLOT_UNLOCK_LEVEL_IDS.has(id),
  );
  const compactUpgrades: Record<string, number> = {};
  for (const [k, v] of Object.entries(save.upgrades ?? {})) {
    if (typeof v === 'number' && v > 0) compactUpgrades[k] = v;
  }

  const allUnlockedEvos = save.unlockedWeaponEvolutions ?? [];
  const relevantUnlockedEvos = allUnlockedEvos.filter(evoId => {
    const wid = evoId.split(':')[0];
    return charmSet.has(wid);
  });
  if (relevantUnlockedEvos.length === 0 && allUnlockedEvos.length > 0) {
    relevantUnlockedEvos.push(allUnlockedEvos[0]);
  }

  const levelChallenges = save.activeChallengeToggles?.[level.id];
  const levelLosses = save.consecutiveLosses?.[level.id];
  const relevantEquippedLenses: Record<string, { weaponId: string; evoId?: string }> = {};
  for (const [lensId, binding] of Object.entries(save.equippedSwapLenses ?? {})) {
    if (binding && charmSet.has(binding.weaponId)) relevantEquippedLenses[lensId] = binding;
  }
  const relevantLensIds = Object.keys(relevantEquippedLenses);
  const activeBp = save.activeBlueprintId
    ? (save.summitBlueprints ?? []).find(b => b.id === save.activeBlueprintId && charmSet.has(b.weaponId)) ?? null
    : null;

  return {
    version: 1,
    coins: 0,
    lifetimeCoins: 0,
    stars: compactStars,
    ...(compactCleared.length > 0 ? { clearedLevels: compactCleared } : {}),
    ...(levelChallenges && levelChallenges.length > 0 ? { activeChallengeToggles: { [level.id]: [...levelChallenges] } } : {}),
    plays: {},
    fighterLevels: {},
    unlockedFighters: [save.selectedFighter],
    armory: equippedCharms,
    upgrades: compactUpgrades,
    weaponUpgrades: pickByCharm(save.weaponUpgrades),
    weaponTuning: pickByCharm(save.weaponTuning),
    legacyWeaponTiers: pickByCharm(save.legacyWeaponTiers),
    coinsUnlocked: Boolean(save.coinsUnlocked),
    workshopUnlocked: Boolean(save.workshopUnlocked),
    seenMechanics: isSandbox
      ? [...(save.seenMechanics ?? [])]
      : (save.seenMechanics ?? []).filter(m => m === level.introduces),
    seenCoachMarks: [],
    selectedFighter: save.selectedFighter,
    charm: save.charm,
    charms: equippedCharms,
    equippedEvolutions: pickByCharm(save.equippedEvolutions),
    unlockedWeaponEvolutions: relevantUnlockedEvos,
    bountiesUnlocked: false,
    completedBounties: [],
    bountyProgress: {},
    bountyStats: EMPTY_BOUNTY_STATS,
    unlockedEvolutions: [],
    discoveredEvolutions: [],
    musicOn: false,
    effectsOn: false,
    revealedPaths: [],
    claimedMapKeys: {},
    swapsUnlocked: Boolean(save.swapsUnlocked),
    ...(relevantLensIds.length > 0 ? { unlockedSwapLenses: relevantLensIds, equippedSwapLenses: relevantEquippedLenses } : {}),
    ...(activeBp ? { summitBlueprints: [activeBp], activeBlueprintId: activeBp.id } : {}),
    ...(typeof levelLosses === 'number' && levelLosses > 0 ? { consecutiveLosses: { [level.id]: levelLosses } } : {}),
    ...(save.tailwindActive ? { tailwindActive: true } : {}),
  };
}

function compactRecordingForAnalytics(
  recording: FightRecording,
): { recording?: FightRecording; recording_omitted_bytes?: number } {
  try {
    const len = JSON.stringify(recording).length;
    if (len <= MAX_ANALYTICS_RECORDING_BYTES) return { recording };
    return { recording_omitted_bytes: len };
  } catch {
    return {};
  }
}

const highestWorldFromSave = (save: AdventureSave, wonWorld: number | null): number => {
  let highest = wonWorld ?? 1;
  for (const [id, stars] of Object.entries(save.stars ?? {})) {
    if ((stars ?? 0) > 0) highest = Math.max(highest, Number(id.split('-')[0]) || 1);
  }
  return highest;
};

export const fightEventProps = (
  level: LevelDef, run: RunState, record: BattleRecord, tape: FightTape, extras: FightEventExtras = {}
) => {
  const world = Number(level.id.split('-')[0]) || null;
  const fightId = extras.fightId ?? record.fightId ?? `${record.at}-${tape.recording.seed}`;
  const funRating = extras.funRating ?? record.funRating ?? null;
  const findTimes = run.log.filter(e => e.kind === 'set' && e.set && e.set.sinceLastMs > 0).map(e => e.set!.sinceLastMs);
  const triggeredDamage = run.log.reduce((sum, e) => sum + Math.max(0, e.damage - e.setDamage), 0);
  const foeHpPctLeft = run.foeMaxHp > 0 ? round3(Math.max(0, run.foeHp) / run.foeMaxHp) : 0;
  const spire = extras.spire;
  const starsVals = Object.values(tape.save.stars ?? {});

  const equippedEvolutions: Record<string, string> = {};
  if (run.features?.has('evolutions')) {
    const explicit = { ...(record.equippedEvolutions ?? {}), ...(run.equippedEvolutions ?? {}) };
    const unlocked = run.unlockedWeaponEvolutions ?? tape.save.unlockedWeaponEvolutions ?? [];
    const activeByW = new Map((run.weaponEvolutions ?? []).map(t => [t.weaponId, t.evoId]));
    for (const w of run.weapons) {
      const evoId = activeByW.get(w.id) ?? resolveEquippedEvoId(w.id, explicit, unlocked);
      if (typeof evoId === 'string' && evoId.length > 0) equippedEvolutions[w.id] = evoId;
    }
  }

  return {
    fight_id: fightId, mode: spire ? 'spire' : 'adventure',
    level_id: level.id, level_name: level.name, level_order: spire ? spire.floor : levelOrderOf(level),
    world: spire ? spire.act : world, side_path: !!level.branchOf, boss: !!level.isBoss, practice: !!level.rules.sandbox,
    ...(spire ? {
      spire_run_id: spire.runId, spire_act: spire.act, spire_floor: spire.floor, spire_ascension: spire.ascension,
      spire_endless: spire.endless, spire_node_kind: spire.nodeKind, spire_weapon_levels: spire.weaponLevels,
      spire_summit_scaling: spire.summitScaling ?? run.summitScaling ?? null,
      spire_starting_hearts: spire.startingHearts ?? run.log[0]?.hearts ?? null,
      spire_base_max_hearts: spire.baseMaxHearts ?? level.rules.hearts ?? null,
      spire_starting_hints: spire.startingHints ?? level.rules.startingHints ?? null,
      spire_board_size: spire.boardSize ?? level.rules.boardSize ?? null,
      spire_timer_sec: spire.timerSec ?? level.rules.timer ?? null,
      spire_shading_surge: spire.shadingSurge !== undefined ? spire.shadingSurge : (level.rules.shadingSurge ?? null),
      spire_dimensions: spire.dimensions !== undefined ? spire.dimensions : (level.rules.dimensions ?? null),
      spire_hazards: spire.hazards !== undefined ? spire.hazards : (level.rules.hazards ?? null),
      spire_parry: spire.parry !== undefined ? spire.parry : (level.foes[0]?.parry ?? null),
      spire_biome: spire.biome ?? level.biome ?? null,
      spire_difficulty: spire.difficulty ?? level.difficulty ?? null,
      spire_extra_evo_duration_ms: spire.extraEvolutionDurationMs ?? level.rules.extraEvolutionDurationMs ?? 0,
      spire_extra_evo_charge_bonus: spire.extraEvolutionChargeBonus ?? level.rules.extraEvolutionChargeBonus ?? 0,
    } : {}),
    parries: spire?.parries ?? run.parriesLanded ?? run.fightMetrics?.parries ?? 0,
    perfect_parries: spire?.perfectParries ?? run.perfectParriesLanded ?? run.fightMetrics?.perfectParries ?? 0,
    foe: record.foe, fighter: record.fighter, outcome: record.outcome, end_reason: run.endReason ?? null, stars: record.stars,
    attempt: (tape.save.plays?.[level.id] ?? 0) + 1,
    best_stars_before: tape.save.stars?.[level.id] ?? 0,
    total_stars_before: starsVals.reduce((a, b) => a + b, 0),
    levels_cleared_before: starsVals.filter(s => s > 0).length,
    damage: record.damage, dpm: record.dpm, biggest_hit: record.biggestHit,
    biggest_hit_share: record.damage > 0 ? round3(record.biggestHit / record.damage) : 0,
    peak_base_damage: Math.round(run.fightMetrics?.maxBaseDamage ?? record.peakBaseDamage ?? 0),
    synergy_score_total: Object.values(run.synergy ?? {}).reduce((s, v) => s + (typeof v === 'number' && Number.isFinite(v) ? v : 0), 0),
    triggered_damage: triggeredDamage,
    triggered_damage_share: record.damage > 0 ? round3(triggeredDamage / record.damage) : 0,
    sets: record.sets, mistakes: record.mistakes,
    accuracy: record.sets + record.mistakes > 0 ? round3(record.sets / (record.sets + record.mistakes)) : null,
    duration_ms: record.durationMs,
    median_find_ms: findTimes.length > 0 ? Math.round(median(findTimes)) : null,
    max_drought_ms: findTimes.length > 0 ? Math.max(...findTimes) : Math.round(run.elapsedMs),
    hearts_left: run.hearts, max_hearts: run.maxHearts,
    foe_hp_left: Math.max(0, Math.round(run.foeHp)), foe_max_hp: run.foeMaxHp, foe_hp_pct_left: foeHpPctLeft,
    close_call: (record.outcome === 'won' && run.hearts !== null && run.hearts <= 1) || (record.outcome === 'lost' && foeHpPctLeft <= 0.15),
    died_with_hints: record.outcome === 'lost' && (run.stats.hints ?? 0) > 0,
    helped_sets: (tape.recording.actions ?? []).filter(x => Boolean(x) && typeof x === 'object' && 'a' in x && x.a?.type === 'MATCH' && x.a.hinted === true).length,
    hints_used: run.roundStats?.hintsUsed ?? 0, coins: record.coins, evolutions: record.evolutions,
    evolutions_forged: run.forgedEvolutions ?? [], equipped_evolutions: equippedEvolutions,
    weapon_evos_triggered: { ...(run.fightMetrics?.weaponEvos ?? {}) }, waves_reached: run.wave, xp_level: 0,
    weapons: record.weapons,
    weapons_offered: [...(spire?.choices?.offered ?? []), ...(tape.choices?.offered ?? [])],
    weapons_picked: [...(spire?.choices?.picked ?? []), ...(tape.choices?.picked ?? [])],
    weapons_bought: [...(spire?.choices?.bought ?? []), ...(tape.choices?.bought ?? [])],
    shop_rerolls: (spire?.choices?.rerolls ?? 0) + (tape.choices?.rerolls ?? 0),
    charms: tape.save.charms, skill_nodes: 0,
    fun_rating: funRating, fun_score: funRating === 'up' ? 1 : funRating === 'down' ? 0 : null,
    fun_tags: extras.funTags ?? record.funTags ?? [], replay_opened: extras.replayOpened ?? false,
    tailwindActive: Boolean(extras.tailwindActive ?? run.tailwindActive ?? false),
    seed: tape.recording.seed,
    recording_format: tape.recording.format,
    ...compactRecordingForAnalytics(tape.recording),
    save: compactSaveForAnalytics(tape.save, level),
  };
};

const buildProfileDelta = (level: LevelDef, record: BattleRecord, tape: FightTape, extras: FightEventExtras): FightProfileUpdate => {
  const base = { outcome: record.outcome, durationMs: record.durationMs, fighter: record.fighter, weapons: record.weapons, funRating: extras.funRating ?? record.funRating ?? null };
  if (extras.spire) return { ...base, mode: 'spire', spireFloor: extras.spire.floor, spireAct: extras.spire.act };
  const saveAfter = extras.afterSave ?? tape.save, world = Number(level.id.split('-')[0]) || 1;
  const stars = Object.values(saveAfter.stars ?? {});
  return {
    ...base, mode: 'adventure', levelOrder: levelOrderOf(level), levelId: level.id, world,
    highestWorldUnlocked: highestWorldFromSave(saveAfter, record.outcome === 'won' ? world : null),
    levelsClearedCount: stars.filter(s => (s ?? 0) > 0).length,
    starsTotal: stars.reduce((a, b) => a + (b ?? 0), 0),
    unlocksCount: (saveAfter.armory?.length ?? 0) + (saveAfter.unlockedFighters?.length ?? 0),
  };
};

export const stageAdventureFight = (level: LevelDef, run: RunState, record: BattleRecord, tape: FightTape, extras: FightEventExtras = {}): string => {
  const fightId = extras.fightId ?? record.fightId ?? `${record.at}-${tape.recording.seed}`;
  stageEvent(FIGHT_EVENT, fightEventProps(level, run, record, tape, { ...extras, fightId }), { fightId, profileDelta: buildProfileDelta(level, record, tape, extras) });
  return fightId;
};
export const stageSpireFight = (level: LevelDef, run: RunState, record: BattleRecord, tape: FightTape, extras: FightEventExtras & { spire: SpireFightMeta }): string =>
  stageAdventureFight(level, run, record, tape, extras);
export const commitAdventureFight = (reason = 'navigation'): boolean => commitStagedEvent(reason, true);
export const commitSpireFight = (reason = 'spire_navigation'): boolean => commitStagedEvent(reason, true);

export const rateFight = (
  fightId: string, feedback: { funRating: FunRating | null; funTags: FunTag[] },
  extra: { replayOpened?: boolean; source?: 'results' | 'history' | 'free_play' | 'classic' | 'spire' | 'lab' } = {}
): { updatedStaged: boolean } => {
  const updatedStaged = updateFightFeedbackInAnalytics(fightId, feedback, { replayOpened: extra.replayOpened });
  if (!updatedStaged && feedback.funRating !== null) {
    capture(FIGHT_RATED_EVENT, {
      fight_id: fightId, fun_rating: feedback.funRating, fun_score: feedback.funRating === 'up' ? 1 : 0,
      fun_tags: feedback.funTags, source: extra.source ?? 'results',
    });
  }
  return { updatedStaged };
};

export const markReplayOpened = (fightId: string): boolean => updateFightFeedbackInAnalytics(fightId, {}, { replayOpened: true });

export const trackFight = (level: LevelDef, run: RunState, record: BattleRecord, tape: FightTape, extras: FightEventExtras = {}) =>
  capture(FIGHT_EVENT, fightEventProps(level, run, record, tape, extras), { profileDelta: buildProfileDelta(level, record, tape, extras) });
