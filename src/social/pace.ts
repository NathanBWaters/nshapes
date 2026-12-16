/**
 * Builders extracting Social Build Snapshots, Frozen Appearance Snapshots,
 * Enemy-HP Pace Traces, and deterministic Replay Save Snapshots.
 */
import { version as APP_VERSION } from '../../package.json';
import { CURRENT_BALANCE_ERA_ID } from '@/analytics/currentBalanceEra';
import { getArmoryWeapon } from '@/adventure/data/armory';
import { getWeaponEvolution } from '@/adventure/data/evolutions';
import type { AdventureSave, LevelDef, RunState } from '@/adventure/types';
import { damagePerMinute } from '@/adventure/history';
import type { FightRecording } from '@/adventure/engine/replay';
import { createNewSave } from '@/adventure/progress';
import { resolveRigCharacterId } from '@/rig/mannequin';
import type { WardrobeLoadout } from '@/rig/types';
import { WardrobeStorage } from '@/rig/wardrobeStore';
import type { SpireLastFightSnapshot, SpireRun } from '@/spire/types';
import {
  EMPTY_FROZEN_WARDROBE, adventureLeaderboardScope, sanitizeFrozenAppearance, sanitizeFrozenWardrobe,
  sanitizePaceTrace, summitDailyLeaderboardScope, summitStandardLeaderboardScope,
  type FrozenAppearanceSnapshot, type FrozenWardrobeSnapshot, type FrozenWeaponSnapshot,
  type PaceTracePoint, type SocialReplayBundle, type SocialWeaponBuildEntry, type SubmitRunRequest,
} from './protocol';

function readCurrentFighterWardrobe(fighter: string): FrozenWardrobeSnapshot {
  try { return sanitizeFrozenWardrobe(WardrobeStorage.get(fighter)); }
  catch { return { ...EMPTY_FROZEN_WARDROBE, swatches: {} }; }
}

export function buildFrozenAppearanceSnapshot(params: {
  fighter: string; weapons: readonly SocialWeaponBuildEntry[];
  wardrobe?: WardrobeLoadout | FrozenWardrobeSnapshot | null;
  foeName?: string; foeIcon?: string; appVersion?: string;
}): FrozenAppearanceSnapshot {
  const wardrobe = params.wardrobe ? sanitizeFrozenWardrobe(params.wardrobe) : readCurrentFighterWardrobe(params.fighter);
  const rigId = resolveRigCharacterId(params.fighter) ?? undefined;
  const weaponSnapshots: FrozenWeaponSnapshot[] = params.weapons.slice(0, 12).map(w => {
    const def = getArmoryWeapon(w.id);
    const evo = w.evolutionId ? getWeaponEvolution(w.evolutionId) : undefined;
    return {
      id: w.id, name: def?.name ?? w.id, level: w.level,
      ...(def?.icon ? { icon: def.icon } : {}),
      ...(w.evolutionId ? { evolutionId: w.evolutionId } : {}),
      ...(evo?.name ? { evolutionName: evo.name } : {}),
    };
  });
  const appVersion = params.appVersion ?? APP_VERSION;
  const raw: FrozenAppearanceSnapshot = {
    v: 1, fighter: params.fighter, wardrobe, appVersion,
    ...(rigId ? { rigId } : {}),
    ...(weaponSnapshots.length > 0 ? { weaponSnapshots } : {}),
    ...(params.foeName ? { foeName: params.foeName } : {}),
    ...(params.foeIcon ? { foeIcon: params.foeIcon } : {}),
  };
  return sanitizeFrozenAppearance(raw, params.fighter) ?? { v: 1, fighter: params.fighter, ...(rigId ? { rigId } : {}), wardrobe, appVersion };
}

export function extractPaceTrace(run: RunState): PaceTracePoint[] {
  const maxHp = Math.max(1, Number.isFinite(run.foeMaxHp) ? run.foeMaxHp : 1);
  const points: PaceTracePoint[] = [{ tMs: 0, foeHpPct: 1, dmg: 0 }];
  let cumDmg = 0;
  let maxT = 0;
  for (const entry of run.log) {
    cumDmg += Number.isFinite(entry.damage) ? Math.max(0, Math.round(entry.damage)) : 0;
    const entryMax = Math.max(1, Number.isFinite(entry.foeMaxHp) && entry.foeMaxHp > 0 ? entry.foeMaxHp : maxHp);
    const tMs = Number.isFinite(entry.t) ? Math.max(0, Math.round(entry.t)) : maxT;
    if (tMs > maxT) maxT = tMs;
    points.push({ tMs, foeHpPct: Math.max(0, Math.min(1, (Number.isFinite(entry.foeHp) ? entry.foeHp : entryMax) / entryMax)), dmg: cumDmg });
  }
  const endT = Math.max(maxT, Number.isFinite(run.elapsedMs) ? Math.max(0, Math.round(run.elapsedMs)) : 0);
  const finalPct = Math.max(0, Math.min(1, (Number.isFinite(run.foeHp) ? run.foeHp : 0) / maxHp));
  const safeTotal = Number.isFinite(run.totalDamage) ? Math.max(0, Math.round(run.totalDamage)) : 0;
  points.push({ tMs: endT, foeHpPct: finalPct, dmg: Math.max(cumDmg, safeTotal) });
  return sanitizePaceTrace(points);
}

export function extractReplaySaveSnapshot(save: AdventureSave, frozenWardrobe?: FrozenWardrobeSnapshot | null): Record<string, unknown> {
  return {
    selectedFighter: save.selectedFighter, unlockedFighters: save.unlockedFighters,
    armory: save.armory, charms: save.charms,
    equippedEvolutions: save.equippedEvolutions, unlockedWeaponEvolutions: save.unlockedWeaponEvolutions,
    upgrades: save.upgrades, weaponTuning: save.weaponTuning, legacyWeaponTiers: save.legacyWeaponTiers,
    stars: save.stars, tailwindActive: Boolean(save.tailwindActive),
    ...(Array.isArray(save.clearedLevels) && save.clearedLevels.length > 0 ? { clearedLevels: [...save.clearedLevels] } : {}),
    ...(save.activeChallengeToggles && Object.keys(save.activeChallengeToggles).length > 0 ? { activeChallengeToggles: { ...save.activeChallengeToggles } } : {}),
    ...(Array.isArray(save.completedBounties) && save.completedBounties.length > 0 ? { completedBounties: [...save.completedBounties] } : {}),
    ...(Array.isArray(save.seenMechanics) && save.seenMechanics.length > 0 ? { seenMechanics: [...save.seenMechanics] } : {}),
    ...(save.weaponUpgrades && Object.keys(save.weaponUpgrades).length > 0 ? { weaponUpgrades: { ...save.weaponUpgrades } } : {}),
    ...(typeof save.coins === 'number' ? { coins: save.coins } : {}),
    ...(save.coinsUnlocked ? { coinsUnlocked: true } : {}),
    ...(save.consecutiveLosses && Object.keys(save.consecutiveLosses).length > 0 ? { consecutiveLosses: { ...save.consecutiveLosses } } : {}),
    ...(frozenWardrobe ? { frozenWardrobe } : {}),
  };
}

export function extractFrozenWardrobeFromSaveSnapshot(snapshot?: Record<string, unknown> | null): FrozenWardrobeSnapshot | null {
  const raw = snapshot && typeof snapshot === 'object' ? (snapshot as { frozenWardrobe?: unknown }).frozenWardrobe : null;
  return raw && typeof raw === 'object' ? sanitizeFrozenWardrobe(raw) : null;
}

export function hydrateReplaySaveSnapshot(snapshot?: Record<string, unknown> | null): AdventureSave {
  const base = createNewSave();
  return snapshot && typeof snapshot === 'object' ? { ...base, ...(snapshot as Partial<AdventureSave>) } : base;
}

function buildReplayBundle(
  recording: FightRecording | null | undefined, save: AdventureSave | null | undefined,
  wardrobe: FrozenWardrobeSnapshot, level?: LevelDef | null,
): SocialReplayBundle | null {
  if (!recording) return null;
  return {
    recordingJson: JSON.stringify(recording),
    ...(save ? { saveSnapshotJson: JSON.stringify(extractReplaySaveSnapshot(save, wardrobe)) } : {}),
    ...(level ? { levelSnapshotJson: JSON.stringify(level) } : {}),
  };
}

export function buildAdventureSubmitRequest(params: {
  level: LevelDef; run: RunState; save: AdventureSave; stars: number;
  recording?: FightRecording | null; challengedReplayId?: string;
  wardrobe?: WardrobeLoadout | FrozenWardrobeSnapshot | null; clientRunId?: string;
}): SubmitRunRequest {
  const { level, run, save, stars, recording, challengedReplayId, wardrobe } = params;
  const clearMs = Math.max(100, Math.round(run.elapsedMs));
  const seed = recording?.seed ?? run.rng;
  const weapons = run.weapons.map(w => ({
    id: w.id, level: run.weaponBuilds?.[w.id]?.level ?? 1,
    ...(run.equippedEvolutions?.[w.id] ? { evolutionId: run.equippedEvolutions[w.id] } : {}),
  }));
  const appearance = buildFrozenAppearanceSnapshot({ fighter: run.fighter, weapons, wardrobe, foeName: run.foeName, foeIcon: run.foeIcon });

  return {
    scope: adventureLeaderboardScope(level.id), mode: 'adventure', seed,
    stats: {
      dpm: Math.round(damagePerMinute(run)), clearMs, biggestHit: Math.round(run.biggestHit),
      totalDamage: Math.round(run.totalDamage), matches: run.matches, mistakes: run.mistakes, stars, victory: stars > 0,
    },
    build: { fighter: run.fighter, weapons, upgrades: save.upgrades ?? {}, levelId: level.id, levelName: level.name, foeName: run.foeName, foeIcon: run.foeIcon, stars },
    appearance, paceTrace: extractPaceTrace(run),
    replayBundle: buildReplayBundle(recording, save, appearance.wardrobe),
    clientRunId: params.clientRunId ?? `adv:${level.id}:${seed}:${clearMs}:${Math.round(run.totalDamage)}:${run.matches}`,
    appVersion: APP_VERSION, balanceEra: CURRENT_BALANCE_ERA_ID,
    ...(challengedReplayId ? { challengedReplayId } : {}),
  };
}

export function computeSummitClimbDurationMs(spireRun: SpireRun, victory: boolean, lastFight: SpireLastFightSnapshot | null): number {
  const recordedFloors = spireRun.climbHighlights?.floors ?? [];
  const sumFloorMs = recordedFloors.reduce(
    (sum, f) => sum + (Number.isFinite(f.elapsedMs) ? Math.max(0, Math.round(f.elapsedMs)) : 0),
    0,
  );
  const lastRunElapsedMs = lastFight?.run && Number.isFinite(lastFight.run.elapsedMs)
    ? Math.max(0, Math.round(lastFight.run.elapsedMs))
    : 0;
  if (sumFloorMs > 0) {
    const lastFloor = recordedFloors[recordedFloors.length - 1];
    // On defeat, if the losing fight wasn't appended to climbHighlights.floors yet, include it without double-counting.
    const needsAppendLostFight = !victory && lastRunElapsedMs > 0 && lastFloor?.won === true;
    const total = sumFloorMs + (needsAppendLostFight ? lastRunElapsedMs : 0);
    return Math.max(500, total, lastRunElapsedMs);
  }
  if (lastRunElapsedMs > 0) return Math.max(500, lastRunElapsedMs);
  return Math.max(1000, spireRun.stats.floorsCleared * 35_000);
}

export function buildSummitSubmitRequest(params: {
  spireRun: SpireRun; victory: boolean; lastFight: SpireLastFightSnapshot | null;
  challengedReplayId?: string; wardrobe?: WardrobeLoadout | FrozenWardrobeSnapshot | null; clientRunId?: string;
}): SubmitRunRequest {
  const { spireRun, victory, lastFight, challengedReplayId, wardrobe } = params;
  const scope = spireRun.isDaily && spireRun.dailyDate
    ? summitDailyLeaderboardScope(spireRun.dailyDate)
    : summitStandardLeaderboardScope({ ascension: spireRun.ascension, endless: spireRun.endless });
  const lastRun = lastFight?.run;
  const clearMs = computeSummitClimbDurationMs(spireRun, victory, lastFight);
  const weapons = spireRun.weapons.map(id => ({
    id, level: spireRun.weaponLevels?.[id] ?? 1,
    ...(spireRun.equippedEvolutions?.[id] ? { evolutionId: spireRun.equippedEvolutions[id] } : {}),
  }));
  const appearance = buildFrozenAppearanceSnapshot({ fighter: spireRun.fighter, weapons, wardrobe, foeName: lastRun?.foeName, foeIcon: lastRun?.foeIcon });
  const totalMistakes = typeof spireRun.climbHighlights?.totalMistakes === 'number' && Number.isFinite(spireRun.climbHighlights.totalMistakes)
    ? Math.max(0, Math.round(spireRun.climbHighlights.totalMistakes))
    : (lastRun?.mistakes ?? 0);

  return {
    scope, mode: 'summit', seed: spireRun.seed,
    stats: {
      dpm: Math.round(spireRun.stats.peakDpm || (lastRun ? damagePerMinute(lastRun) : 0)), clearMs,
      biggestHit: Math.round(spireRun.stats.biggestHit || lastRun?.biggestHit || 0),
      totalDamage: Math.round(spireRun.stats.totalDamage || lastRun?.totalDamage || 0),
      matches: spireRun.stats.totalSets || lastRun?.matches || 0, mistakes: totalMistakes,
      stars: victory ? 3 : 0, victory, floorsCleared: spireRun.stats.floorsCleared, act: spireRun.act, ascension: spireRun.ascension,
    },
    build: {
      fighter: spireRun.fighter, weapons, ascension: spireRun.ascension, floorsCleared: spireRun.stats.floorsCleared, act: spireRun.act,
      ...(spireRun.dailyDate ? { dailyDate: spireRun.dailyDate } : {}),
      ...(spireRun.dailyMutatorId ? { mutatorId: spireRun.dailyMutatorId } : {}),
      ...(lastFight?.level?.name ? { levelName: lastFight.level.name } : {}),
      ...(lastRun?.foeName ? { foeName: lastRun.foeName } : {}),
      ...(lastRun?.foeIcon ? { foeIcon: lastRun.foeIcon } : {}),
    },
    appearance, paceTrace: lastRun ? extractPaceTrace(lastRun) : [],
    replayBundle: buildReplayBundle(lastFight?.recording, lastFight?.saveSnapshot, appearance.wardrobe, lastFight?.level),
    clientRunId:
      params.clientRunId ??
      `sum:${scope}:${spireRun.id}:${victory ? 'win' : 'loss'}:${spireRun.fighter}:${spireRun.stats.floorsCleared}:${clearMs}:${Math.round(spireRun.stats.totalDamage || 0)}:${spireRun.stats.totalSets || 0}`,
    appVersion: APP_VERSION, balanceEra: CURRENT_BALANCE_ERA_ID,
    ...(challengedReplayId ? { challengedReplayId } : {}),
  };
}
