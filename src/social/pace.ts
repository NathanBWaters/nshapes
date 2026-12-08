/**
 * Builders extracting compact Social Build Snapshots, Frozen Appearance Snapshots,
 * Enemy-HP Pace Traces, and minimal deterministic Replay Save Snapshots from
 * Adventure & Summit runs.
 */
import { version as APP_VERSION } from '../../package.json';
import { CURRENT_BALANCE_ERA_ID } from '@/analytics/balanceEras';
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
  EMPTY_FROZEN_WARDROBE,
  adventureLeaderboardScope,
  sanitizeFrozenAppearance,
  sanitizeFrozenWardrobe,
  sanitizePaceTrace,
  summitDailyLeaderboardScope,
  summitStandardLeaderboardScope,
  type FrozenAppearanceSnapshot,
  type FrozenWardrobeSnapshot,
  type FrozenWeaponSnapshot,
  type PaceTracePoint,
  type SocialBuildSnapshot,
  type SocialReplayBundle,
  type SocialRunStats,
  type SocialWeaponBuildEntry,
  type SubmitRunRequest,
} from './protocol';

/** Safely read the current equipped wardrobe loadout for a fighter without crashing in headless tests. */
function readCurrentFighterWardrobe(fighter: string): FrozenWardrobeSnapshot {
  try {
    return sanitizeFrozenWardrobe(WardrobeStorage.get(fighter));
  } catch {
    return { ...EMPTY_FROZEN_WARDROBE, swatches: {} };
  }
}

/**
 * Captures an immutable appearance snapshot (fighter, rigId, equipped cosmetics/swatches/eyes,
 * weapon names/icons/evolutions, foe visuals, and app version) at fight completion so future
 * wardrobe edits or asset updates NEVER mutate historical leaderboard entries or shared replays.
 */
export function buildFrozenAppearanceSnapshot(params: {
  fighter: string;
  weapons: readonly SocialWeaponBuildEntry[];
  wardrobe?: WardrobeLoadout | FrozenWardrobeSnapshot | null;
  foeName?: string;
  foeIcon?: string;
  appVersion?: string;
}): FrozenAppearanceSnapshot {
  const wardrobe = params.wardrobe
    ? sanitizeFrozenWardrobe(params.wardrobe)
    : readCurrentFighterWardrobe(params.fighter);
  const rigId = resolveRigCharacterId(params.fighter) ?? undefined;
  const weaponSnapshots: FrozenWeaponSnapshot[] = [];
  for (const w of params.weapons.slice(0, 12)) {
    const def = getArmoryWeapon(w.id);
    const evo = w.evolutionId ? getWeaponEvolution(w.evolutionId) : undefined;
    weaponSnapshots.push({
      id: w.id,
      name: def?.name ?? w.id,
      ...(def?.icon ? { icon: def.icon } : {}),
      level: w.level,
      ...(w.evolutionId ? { evolutionId: w.evolutionId } : {}),
      ...(evo?.name ? { evolutionName: evo.name } : {}),
    });
  }

  return (
    sanitizeFrozenAppearance(
      {
        v: 1,
        fighter: params.fighter,
        ...(rigId ? { rigId } : {}),
        wardrobe,
        ...(weaponSnapshots.length > 0 ? { weaponSnapshots } : {}),
        ...(params.foeName ? { foeName: params.foeName } : {}),
        ...(params.foeIcon ? { foeIcon: params.foeIcon } : {}),
        appVersion: params.appVersion ?? APP_VERSION,
      },
      params.fighter,
    ) ?? {
      v: 1,
      fighter: params.fighter,
      ...(rigId ? { rigId } : {}),
      wardrobe,
      appVersion: params.appVersion ?? APP_VERSION,
    }
  );
}

/** Extract compact enemy-HP% + cumulative damage trace from a completed fight. */
export function extractPaceTrace(run: RunState): PaceTracePoint[] {
  const maxHp = Math.max(1, Number.isFinite(run.foeMaxHp) ? run.foeMaxHp : 1);
  const points: PaceTracePoint[] = [{ tMs: 0, foeHpPct: 1, dmg: 0 }];
  let cumDmg = 0;
  let maxT = 0;
  for (const entry of run.log) {
    const entryDmg = Number.isFinite(entry.damage) ? Math.max(0, Math.round(entry.damage)) : 0;
    cumDmg += entryDmg;
    const entryMax = Math.max(1, Number.isFinite(entry.foeMaxHp) && entry.foeMaxHp > 0 ? entry.foeMaxHp : maxHp);
    const safeFoeHp = Number.isFinite(entry.foeHp) ? entry.foeHp : entryMax;
    const pct = Math.max(0, Math.min(1, safeFoeHp / entryMax));
    const tMs = Number.isFinite(entry.t) ? Math.max(0, Math.round(entry.t)) : maxT;
    if (tMs > maxT) maxT = tMs;
    points.push({
      tMs,
      foeHpPct: pct,
      dmg: cumDmg,
    });
  }
  const safeRunFoeHp = Number.isFinite(run.foeHp) ? run.foeHp : 0;
  const finalPct = Math.max(0, Math.min(1, safeRunFoeHp / maxHp));
  const safeElapsed = Number.isFinite(run.elapsedMs) ? Math.max(0, Math.round(run.elapsedMs)) : 0;
  const endT = Math.max(maxT, safeElapsed);
  const safeTotalDamage = Number.isFinite(run.totalDamage) ? Math.max(0, Math.round(run.totalDamage)) : 0;
  points.push({ tMs: endT, foeHpPct: finalPct, dmg: Math.max(cumDmg, safeTotalDamage) });
  return sanitizePaceTrace(points);
}

/**
 * Strip an `AdventureSave` down to the exact build fields needed for deterministic
 * `createRun` / `replayFight`, optionally embedding the frozen cosmetic wardrobe
 * worn during the fight.
 */
export function extractReplaySaveSnapshot(
  save: AdventureSave,
  frozenWardrobe?: FrozenWardrobeSnapshot | null,
): Record<string, unknown> {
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
    ...(frozenWardrobe ? { frozenWardrobe } : {}),
  };
}

/** Extract an embedded frozen wardrobe from a parsed `saveSnapshotJson` object, if present. */
export function extractFrozenWardrobeFromSaveSnapshot(
  snapshot?: Record<string, unknown> | null,
): FrozenWardrobeSnapshot | null {
  if (!snapshot || typeof snapshot !== 'object') return null;
  const raw = (snapshot as { frozenWardrobe?: unknown }).frozenWardrobe;
  if (!raw || typeof raw !== 'object') return null;
  return sanitizeFrozenWardrobe(raw);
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
  wardrobe?: WardrobeLoadout | FrozenWardrobeSnapshot | null;
  clientRunId?: string;
}): SubmitRunRequest {
  const { level, run, save, stars, recording, challengedReplayId, wardrobe } = params;
  const dpm = Math.round(damagePerMinute(run));
  const clearMs = Math.max(100, Math.round(run.elapsedMs));
  const victory = stars > 0;
  const seed = recording?.seed ?? run.rng;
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

  const appearance = buildFrozenAppearanceSnapshot({
    fighter: run.fighter,
    weapons,
    wardrobe,
    foeName: run.foeName,
    foeIcon: run.foeIcon,
    appVersion: APP_VERSION,
  });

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
      saveSnapshotJson: JSON.stringify(extractReplaySaveSnapshot(save, appearance.wardrobe)),
    };
  }

  const clientRunId =
    params.clientRunId ??
    `adv:${level.id}:${seed}:${clearMs}:${Math.round(run.totalDamage)}:${run.matches}`;

  return {
    scope: adventureLeaderboardScope(level.id),
    mode: 'adventure',
    seed,
    stats,
    build,
    appearance,
    paceTrace: extractPaceTrace(run),
    replayBundle,
    clientRunId,
    appVersion: APP_VERSION,
    balanceEra: CURRENT_BALANCE_ERA_ID,
    ...(challengedReplayId ? { challengedReplayId } : {}),
  };
}

export function buildSummitSubmitRequest(params: {
  spireRun: SpireRun;
  victory: boolean;
  lastFight: SpireLastFightSnapshot | null;
  challengedReplayId?: string;
  wardrobe?: WardrobeLoadout | FrozenWardrobeSnapshot | null;
  clientRunId?: string;
}): SubmitRunRequest {
  const { spireRun, victory, lastFight, challengedReplayId, wardrobe } = params;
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

  const appearance = buildFrozenAppearanceSnapshot({
    fighter: spireRun.fighter,
    weapons,
    wardrobe,
    foeName: lastRunState?.foeName,
    foeIcon: lastRunState?.foeIcon,
    appVersion: APP_VERSION,
  });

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
        ? {
            saveSnapshotJson: JSON.stringify(
              extractReplaySaveSnapshot(lastFight.saveSnapshot, appearance.wardrobe),
            ),
          }
        : {}),
      ...(lastFight.level
        ? { levelSnapshotJson: JSON.stringify(lastFight.level) }
        : {}),
    };
  }

  const clientRunId =
    params.clientRunId ?? `sum:${scope}:${spireRun.id}:${victory ? 'win' : 'loss'}`;

  return {
    scope,
    mode: 'summit',
    seed: spireRun.seed,
    stats,
    build,
    appearance,
    paceTrace,
    replayBundle,
    clientRunId,
    appVersion: APP_VERSION,
    balanceEra: CURRENT_BALANCE_ERA_ID,
    ...(challengedReplayId ? { challengedReplayId } : {}),
  };
}
