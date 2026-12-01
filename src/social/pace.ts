/**
 * Builders extracting compact Social Build Snapshots, Enemy-HP Pace Traces,
 * and minimal deterministic Replay Save Snapshots from Adventure & Summit runs.
 */
import type { AdventureSave, LevelDef, RunState } from '@/adventure/types';
import { damagePerMinute } from '@/adventure/history';
import type { FightRecording } from '@/adventure/engine/replay';
import { createNewSave } from '@/adventure/progress';
import type { SpireLastFightSnapshot, SpireRun } from '@/spire/types';
import {
  adventureLeaderboardScope,
  sanitizePaceTrace,
  summitDailyLeaderboardScope,
  summitStandardLeaderboardScope,
  type PaceTracePoint,
  type SocialBuildSnapshot,
  type SocialReplayBundle,
  type SocialRunStats,
  type SubmitRunRequest,
} from './protocol';

/** Extract compact enemy-HP% + cumulative damage trace from a completed fight. */
export function extractPaceTrace(run: RunState): PaceTracePoint[] {
  const maxHp = Math.max(1, run.foeMaxHp);
  const points: PaceTracePoint[] = [{ tMs: 0, foeHpPct: 1, dmg: 0 }];
  let cumDmg = 0;
  for (const entry of run.log) {
    cumDmg += Math.max(0, Math.round(entry.damage));
    const entryMax = Math.max(1, entry.foeMaxHp || maxHp);
    const pct = Math.max(0, Math.min(1, entry.foeHp / entryMax));
    points.push({
      tMs: Math.max(0, Math.round(entry.t)),
      foeHpPct: pct,
      dmg: cumDmg,
    });
  }
  const finalPct = Math.max(0, Math.min(1, run.foeHp / maxHp));
  const endT = Math.max(points[points.length - 1]?.tMs ?? 0, Math.round(run.elapsedMs));
  points.push({ tMs: endT, foeHpPct: finalPct, dmg: Math.max(cumDmg, Math.round(run.totalDamage)) });
  return sanitizePaceTrace(points);
}

/** Strip an `AdventureSave` down to the exact build fields needed for deterministic `createRun` / `replayFight`. */
export function extractReplaySaveSnapshot(save: AdventureSave): Record<string, unknown> {
  return {
    selectedFighter: save.selectedFighter,
    unlockedFighters: save.unlockedFighters,
    armory: save.armory,
    charms: save.charms,
    equippedEvolutions: save.equippedEvolutions,
    unlockedWeaponEvolutions: save.unlockedWeaponEvolutions,
    skillNodes: save.skillNodes,
    upgrades: save.upgrades,
    weaponTuning: save.weaponTuning,
    legacyWeaponTiers: save.legacyWeaponTiers,
    stars: save.stars,
    tailwindActive: Boolean(save.tailwindActive),
    ...(save.cauldronWager ? { cauldronWager: save.cauldronWager } : {}),
    ...(typeof save.coins === 'number' ? { coins: save.coins } : {}),
    ...(save.coinsUnlocked ? { coinsUnlocked: true } : {}),
    ...(save.consecutiveLosses && Object.keys(save.consecutiveLosses).length > 0
      ? { consecutiveLosses: { ...save.consecutiveLosses } }
      : {}),
  };
}

/** Rehydrate a minimal save snapshot into a complete `AdventureSave` safe for `replayFight`. */
export function hydrateReplaySaveSnapshot(snapshot?: Record<string, unknown> | null): AdventureSave {
  const base = createNewSave();
  if (!snapshot || typeof snapshot !== 'object') return base;
  return {
    ...base,
    ...(snapshot as Partial<AdventureSave>),
  };
}

export function buildAdventureSubmitRequest(params: {
  level: LevelDef;
  run: RunState;
  save: AdventureSave;
  stars: number;
  recording?: FightRecording | null;
  challengedReplayId?: string;
}): SubmitRunRequest {
  const { level, run, save, stars, recording, challengedReplayId } = params;
  const dpm = Math.round(damagePerMinute(run));
  const clearMs = Math.max(100, Math.round(run.elapsedMs));
  const victory = stars > 0;
  const weapons = run.weapons.map(w => ({
    id: w.id,
    level: run.weaponBuilds?.[w.id]?.level ?? 1,
    ...(run.equippedEvolutions?.[w.id] ? { evolutionId: run.equippedEvolutions[w.id] } : {}),
  }));

  const build: SocialBuildSnapshot = {
    fighter: run.fighter,
    weapons,
    skillNodes: save.skillNodes?.[run.fighter] ?? [],
    upgrades: save.upgrades ?? {},
    levelId: level.id,
    levelName: level.name,
    foeName: run.foeName,
    foeIcon: run.foeIcon,
    stars,
  };

  const stats: SocialRunStats = {
    dpm,
    clearMs,
    biggestHit: Math.round(run.biggestHit),
    totalDamage: Math.round(run.totalDamage),
    matches: run.matches,
    mistakes: run.mistakes,
    stars,
    victory,
  };

  let replayBundle: SocialReplayBundle | null = null;
  if (recording) {
    replayBundle = {
      recordingJson: JSON.stringify(recording),
      saveSnapshotJson: JSON.stringify(extractReplaySaveSnapshot(save)),
    };
  }

  return {
    scope: adventureLeaderboardScope(level.id),
    mode: 'adventure',
    seed: recording?.seed ?? run.rng,
    stats,
    build,
    paceTrace: extractPaceTrace(run),
    replayBundle,
    ...(challengedReplayId ? { challengedReplayId } : {}),
  };
}

export function buildSummitSubmitRequest(params: {
  spireRun: SpireRun;
  victory: boolean;
  lastFight: SpireLastFightSnapshot | null;
  challengedReplayId?: string;
}): SubmitRunRequest {
  const { spireRun, victory, lastFight, challengedReplayId } = params;
  const scope =
    spireRun.isDaily && spireRun.dailyDate
      ? summitDailyLeaderboardScope(spireRun.dailyDate)
      : summitStandardLeaderboardScope();

  const lastRunState = lastFight?.run;
  const paceTrace = lastRunState ? extractPaceTrace(lastRunState) : [];
  const clearMs = Math.max(
    100,
    Math.round(
      lastRunState?.elapsedMs ??
        Math.max(1000, spireRun.stats.floorsCleared * 35_000),
    ),
  );
  const dpm = Math.round(spireRun.stats.peakDpm || (lastRunState ? damagePerMinute(lastRunState) : 0));
  const biggestHit = Math.round(spireRun.stats.biggestHit || lastRunState?.biggestHit || 0);

  const weapons = spireRun.weapons.map(id => ({
    id,
    level: spireRun.weaponLevels?.[id] ?? 1,
    ...(spireRun.equippedEvolutions?.[id] ? { evolutionId: spireRun.equippedEvolutions[id] } : {}),
  }));

  const build: SocialBuildSnapshot = {
    fighter: spireRun.fighter,
    weapons,
    skillNodes: spireRun.skillNodes ?? [],
    ascension: spireRun.ascension,
    ...(spireRun.dailyDate ? { dailyDate: spireRun.dailyDate } : {}),
    ...(spireRun.dailyMutatorId ? { mutatorId: spireRun.dailyMutatorId } : {}),
    floorsCleared: spireRun.stats.floorsCleared,
    act: spireRun.act,
    ...(lastFight?.level?.name ? { levelName: lastFight.level.name } : {}),
    ...(lastRunState?.foeName ? { foeName: lastRunState.foeName } : {}),
    ...(lastRunState?.foeIcon ? { foeIcon: lastRunState.foeIcon } : {}),
  };

  const stats: SocialRunStats = {
    dpm,
    clearMs,
    biggestHit,
    totalDamage: Math.round(spireRun.stats.totalDamage || lastRunState?.totalDamage || 0),
    matches: spireRun.stats.totalSets || lastRunState?.matches || 0,
    mistakes: lastRunState?.mistakes ?? 0,
    stars: victory ? 3 : 0,
    victory,
    floorsCleared: spireRun.stats.floorsCleared,
    act: spireRun.act,
    ascension: spireRun.ascension,
  };

  let replayBundle: SocialReplayBundle | null = null;
  if (lastFight?.recording) {
    replayBundle = {
      recordingJson: JSON.stringify(lastFight.recording),
      ...(lastFight.saveSnapshot
        ? { saveSnapshotJson: JSON.stringify(extractReplaySaveSnapshot(lastFight.saveSnapshot)) }
        : {}),
      ...(lastFight.level
        ? { levelSnapshotJson: JSON.stringify(lastFight.level) }
        : {}),
    };
  }

  return {
    scope,
    mode: 'summit',
    seed: spireRun.seed,
    stats,
    build,
    paceTrace,
    replayBundle,
    ...(challengedReplayId ? { challengedReplayId } : {}),
  };
}
