/**
 * Starfall Summit — MMKV persistence & shared Evolution discovery sync.
 *
 * Legacy storage keys (`spire_v1_run`, `spire_v1_meta`) are intentionally kept
 * unchanged after the Starfall Spire → Starfall Summit rename so zero live
 * player saves break. Cross-mode Evolution discoveries sync transactionally
 * through `mergeDiscoveredEvolutions` in `src/adventure/save.ts`.
 */
import { storage } from '@/utils/storage';
import {
  migrateCharacterName,
  migrateFighterNumberRecord,
  migrateSkillNodeIdList,
} from '@/utils/fighterMigration';
import { mergeDiscoveredEvolutions } from '@/adventure/save';
import { diffUtcDays, isValidDateKey } from '@/adventure/dailySeed';
import { exclusiveConflictFor } from '@/adventure/data/skillTrees';
import { MAX_ASCENSION } from './data/ascensions';
import { clampSpireRunHearts } from './engine/runState';
import { computeSpireRating } from './engine/share';
import type { SpireMeta, SpireRun } from './types';

// Legacy MMKV key names preserved for backwards compatibility with existing Starfall Summit saves
const RUN_KEY = 'spire_v1_run';
const META_KEY = 'spire_v1_meta';
const RECORDED_RUNS_KEY = 'spire_v1_recorded_runs';
const META_BACKUP_KEY = 'spire_v1_meta_unreadable';
const META_IMPORT_BACKUP_KEY = 'spire_v1_meta_pre_import';
const RUN_IMPORT_BACKUP_KEY = 'spire_v1_run_pre_import';

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

export const createInitialSpireMeta = (): SpireMeta => ({
  version: 1,
  totalRuns: 0,
  victories: 0,
  highestAscensionUnlocked: 0,
  highestAscensionCleared: -1,
  bestFloor: 0,
  bestEndlessFloor: 0,
  bestBiggestHit: 0,
  bestDpm: 0,
  fighterWins: {},
  bestSummitRating: 0,
  dailyStreak: 0,
  bestDailyStreak: 0,
  lastDailyDate: null,
  completedDailyDates: [],
  dailyBestRatings: {},
});

/** Hydrate a parsed SpireMeta record (supports version 1 and best-effort future `version > 1`). */
export const hydrateSpireMeta = (parsed: unknown): SpireMeta | null => {
  if (!isRecord(parsed)) return null;
  const ver = parsed.version;
  if (typeof ver !== 'number' || !Number.isFinite(ver) || ver < 1) return null;
  const defaults = createInitialSpireMeta();
  const fighterWins = isRecord(parsed.fighterWins)
    ? migrateFighterNumberRecord<SpireMeta['fighterWins']>(
        parsed.fighterWins as Record<string, number | undefined>,
        'sum'
      )
    : defaults.fighterWins;
  const completedDailyDates = Array.isArray(parsed.completedDailyDates)
    ? parsed.completedDailyDates.filter((d): d is string => typeof d === 'string' && isValidDateKey(d))
    : [];
  const dailyBestRatings: Record<string, number> = {};
  if (isRecord(parsed.dailyBestRatings)) {
    for (const [k, v] of Object.entries(parsed.dailyBestRatings)) {
      if (isValidDateKey(k) && typeof v === 'number' && Number.isFinite(v)) {
        dailyBestRatings[k] = Math.max(0, Math.round(v));
      }
    }
  }
  return {
    ...defaults,
    ...(parsed as Partial<SpireMeta>),
    version: 1,
    fighterWins,
    bestSummitRating:
      typeof parsed.bestSummitRating === 'number' && Number.isFinite(parsed.bestSummitRating)
        ? Math.max(0, Math.round(parsed.bestSummitRating))
        : 0,
    dailyStreak:
      typeof parsed.dailyStreak === 'number' && Number.isFinite(parsed.dailyStreak)
        ? Math.max(0, Math.floor(parsed.dailyStreak))
        : 0,
    bestDailyStreak:
      typeof parsed.bestDailyStreak === 'number' && Number.isFinite(parsed.bestDailyStreak)
        ? Math.max(0, Math.floor(parsed.bestDailyStreak))
        : 0,
    lastDailyDate:
      typeof parsed.lastDailyDate === 'string' && isValidDateKey(parsed.lastDailyDate)
        ? parsed.lastDailyDate
        : null,
    completedDailyDates,
    dailyBestRatings,
  };
};

export const loadSpireMeta = (): SpireMeta => {
  try {
    const raw = storage.getString(META_KEY);
    if (!raw) return createInitialSpireMeta();
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return createInitialSpireMeta();
    const ver = parsed.version;
    if (typeof ver === 'number' && Number.isFinite(ver) && ver > 1) {
      if (storage.getString(META_BACKUP_KEY) === undefined) storage.set(META_BACKUP_KEY, raw);
      return hydrateSpireMeta(parsed) ?? createInitialSpireMeta();
    }
    if (ver !== 1) return createInitialSpireMeta();
    return hydrateSpireMeta(parsed) ?? createInitialSpireMeta();
  } catch {
    return createInitialSpireMeta();
  }
};

export const writeSpireMeta = (meta: SpireMeta): void => {
  try {
    storage.set(META_KEY, JSON.stringify(meta));
  } catch {
    // storage unavailable
  }
};

/** Hydrate and migrate a parsed SpireRun object (returns `null` if invalid or missing core fields). */
export const hydrateSpireRun = (rawParsed: unknown): SpireRun | null => {
  if (!isRecord(rawParsed)) return null;
  const parsed = rawParsed as Partial<SpireRun> & {
    bonusDamagePerMatch?: number;
    bonusClockSeconds?: number;
    evolutionLabTier?: number;
  };
  if (
    parsed.version !== 1 ||
    !isRecord(parsed.map) ||
    !Array.isArray(parsed.map.nodes) ||
    typeof parsed.fighter !== 'string' ||
    !parsed.fighter.trim()
  ) {
    return null;
  }

  // Migrate older saved runs that stored flat upgrade counters instead of shared `upgrades`
  const upgrades: Record<string, number> = {};
  if (isRecord(parsed.upgrades)) {
    for (const [k, v] of Object.entries(parsed.upgrades)) {
      if (typeof v === 'number' && Number.isFinite(v)) upgrades[k] = v;
    }
  } else {
    if (typeof parsed.bonusDamagePerMatch === 'number' && Number.isFinite(parsed.bonusDamagePerMatch) && parsed.bonusDamagePerMatch) {
      upgrades.heavy_hitter = parsed.bonusDamagePerMatch;
    }
    if (typeof parsed.bonusClockSeconds === 'number' && Number.isFinite(parsed.bonusClockSeconds) && parsed.bonusClockSeconds) {
      upgrades.hourglass = Math.round(parsed.bonusClockSeconds / 8);
    }
    upgrades.evolution_lab =
      typeof parsed.evolutionLabTier === 'number' && Number.isFinite(parsed.evolutionLabTier)
        ? parsed.evolutionLabTier
        : 1;
  }

  // Migrate older saved shop upgrade offers (`kind` → `upgradeId`) and strip legacy Arcana fields
  const shop =
    isRecord(parsed.shop) && Array.isArray(parsed.shop.upgrades)
      ? (() => {
          const { arcana: _legacyShopArcana, ...shopRest } = parsed.shop as Record<string, unknown> & {
            arcana?: unknown;
          };
          void _legacyShopArcana;
          const migratedUpgrades = (parsed.shop.upgrades as unknown[])
            .filter(isRecord)
            .map(u => {
              const rawId =
                typeof u.upgradeId === 'string'
                  ? u.upgradeId
                  : typeof u.kind === 'string'
                    ? u.kind
                    : 'heavy_hitter';
              const price = typeof u.price === 'number' && Number.isFinite(u.price) ? u.price : 0;
              return {
                upgradeId: rawId as NonNullable<SpireRun['shop']>['upgrades'][number]['upgradeId'],
                price,
                sold: typeof u.sold === 'boolean' ? u.sold : undefined,
                ...(u.locked ? { locked: true } : {}),
              };
            });
          return {
            ...(shopRest as unknown as NonNullable<SpireRun['shop']>),
            weapons: (Array.isArray(shopRest.weapons) ? shopRest.weapons : []) as NonNullable<
              SpireRun['shop']
            >['weapons'],
            upgrades: migratedUpgrades,
          };
        })()
      : null;

  const lockedShop = isRecord(parsed.lockedShop)
    ? {
        weapons: Array.isArray(parsed.lockedShop.weapons) ? parsed.lockedShop.weapons : [],
        upgrades: Array.isArray(parsed.lockedShop.upgrades) ? parsed.lockedShop.upgrades : [],
      }
    : undefined;

  const reward = isRecord(parsed.reward)
    ? (() => {
        const {
          arcanaOptions: _legacyArcanaOptions,
          arcanaClaimed: _legacyArcanaClaimed,
          ...rewardRest
        } = parsed.reward as typeof parsed.reward & { arcanaOptions?: unknown; arcanaClaimed?: unknown };
        void _legacyArcanaOptions;
        void _legacyArcanaClaimed;
        return {
          ...rewardRest,
          skillOptions: migrateSkillNodeIdList(
            Array.isArray(rewardRest.skillOptions) ? rewardRest.skillOptions : undefined
          ),
        };
      })()
    : null;

  const campfire = isRecord(parsed.campfire)
    ? {
        ...parsed.campfire,
        skillOptions: migrateSkillNodeIdList(
          Array.isArray(parsed.campfire.skillOptions) ? parsed.campfire.skillOptions : undefined
        ),
      }
    : null;

  const treasure = isRecord(parsed.treasure)
    ? (() => {
        const { arcanaOffer: _legacyArcanaOffer, ...treasureRest } = parsed.treasure as typeof parsed.treasure & {
          arcanaOffer?: unknown;
        };
        void _legacyArcanaOffer;
        return treasureRest;
      })()
    : null;

  const event = isRecord(parsed.event)
    ? (() => {
        const {
          offeredArcana: _legacyOfferedArcana,
          pendingArcanaOffer: _legacyPendingArcanaOffer,
          ...eventRest
        } = parsed.event as typeof parsed.event & { offeredArcana?: unknown; pendingArcanaOffer?: unknown };
        void _legacyOfferedArcana;
        void _legacyPendingArcanaOffer;
        return {
          ...eventRest,
          ...(eventRest.pendingSkillOptions !== undefined
            ? {
                pendingSkillOptions: migrateSkillNodeIdList(
                  Array.isArray(eventRest.pendingSkillOptions) ? eventRest.pendingSkillOptions : undefined
                ),
              }
            : {}),
        };
      })()
    : null;

  const { arcana: _legacyRunArcana, ...parsedRest } = parsed as Partial<SpireRun> & { arcana?: unknown };
  void _legacyRunArcana;
  const seenEvents = Array.isArray(parsed.seenEvents) ? parsed.seenEvents : [];
  const seenEnemies = Array.isArray(parsed.seenEnemies) ? parsed.seenEnemies : [];
  const hydratedStats = isRecord(parsed.stats)
    ? {
        ...parsed.stats,
        forgedRecipeIds: Array.isArray(parsed.stats.forgedRecipeIds)
          ? parsed.stats.forgedRecipeIds
          : [],
      }
    : undefined;
  const rawSkillNodes = migrateSkillNodeIdList(parsed.skillNodes);
  const skillNodes: string[] = [];
  for (const id of rawSkillNodes) {
    if (!skillNodes.includes(id) && !exclusiveConflictFor(skillNodes, id)) {
      skillNodes.push(id);
    }
  }
  const filterDraftableSkills = (ids: string[]): string[] =>
    ids.filter(id => !skillNodes.includes(id) && !exclusiveConflictFor(skillNodes, id));
  const sanitizedReward = reward
    ? { ...reward, skillOptions: filterDraftableSkills(reward.skillOptions) }
    : null;
  const sanitizedCampfire = campfire
    ? { ...campfire, skillOptions: filterDraftableSkills(campfire.skillOptions) }
    : null;
  const sanitizedEvent = event
    ? {
        ...event,
        ...(event.pendingSkillOptions !== undefined
          ? { pendingSkillOptions: filterDraftableSkills(event.pendingSkillOptions) }
          : {}),
      }
    : null;
  const pendingChoices = isRecord(parsed.pendingChoices)
    ? {
        offered: Array.isArray(parsed.pendingChoices.offered)
          ? parsed.pendingChoices.offered.filter((s): s is string => typeof s === 'string')
          : [],
        picked: Array.isArray(parsed.pendingChoices.picked)
          ? parsed.pendingChoices.picked.filter((s): s is string => typeof s === 'string')
          : [],
        bought: Array.isArray(parsed.pendingChoices.bought)
          ? parsed.pendingChoices.bought.filter((s): s is string => typeof s === 'string')
          : [],
        rerolls:
          typeof parsed.pendingChoices.rerolls === 'number' && Number.isFinite(parsed.pendingChoices.rerolls)
            ? Math.max(0, Math.floor(parsed.pendingChoices.rerolls))
            : 0,
      }
    : undefined;

  const run: SpireRun = {
    ...(parsedRest as SpireRun),
    ...(hydratedStats ? { stats: hydratedStats } : {}),
    fighter: migrateCharacterName(parsed.fighter),
    skillNodes,
    upgrades,
    shop,
    lockedShop,
    pendingChoices,
    reward: sanitizedReward,
    campfire: sanitizedCampfire,
    treasure,
    event: sanitizedEvent,
    seenEvents,
    seenEnemies,
  };
  // Defensive guard: if a saved phase references missing room state, land cleanly on the Act map
  const needsFallbackToMap =
    ((run.phase === 'preview' || run.phase === 'fight') && !run.activeEncounter) ||
    (run.phase === 'reward' && !run.reward) ||
    (run.phase === 'shop' && !run.shop) ||
    (run.phase === 'campfire' && !run.campfire) ||
    (run.phase === 'event' && !run.event) ||
    (run.phase === 'treasure' && !run.treasure);
  const clampedRun = clampSpireRunHearts(run);
  return needsFallbackToMap ? { ...clampedRun, phase: 'map' } : clampedRun;
};

export const loadSpireRun = (): SpireRun | null => {
  try {
    const raw = storage.getString(RUN_KEY);
    if (!raw) return null;
    return hydrateSpireRun(JSON.parse(raw));
  } catch {
    return null;
  }
};

export const writeSpireRun = (run: SpireRun | null): void => {
  try {
    if (!run) storage.remove(RUN_KEY);
    else storage.set(RUN_KEY, JSON.stringify(run));
  } catch {
    // storage unavailable
  }
};

/** Snapshot current Starfall Summit storage before a Save Backup Code restore overwrites it. */
export const backupSpireStorageBeforeOverwrite = (): void => {
  try {
    const rawMeta = storage.getString(META_KEY);
    if (rawMeta) storage.set(META_IMPORT_BACKUP_KEY, rawMeta);
    const rawRun = storage.getString(RUN_KEY);
    if (rawRun) storage.set(RUN_IMPORT_BACKUP_KEY, rawRun);
  } catch {
    // non-fatal
  }
};

const loadRecordedOutcomeKeys = (): string[] => {
  try {
    const raw = storage.getString(RECORDED_RUNS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
};

const saveRecordedOutcomeKey = (key: string): void => {
  try {
    const prev = loadRecordedOutcomeKeys();
    if (prev.includes(key)) return;
    const next = [...prev.slice(-63), key];
    storage.set(RECORDED_RUNS_KEY, JSON.stringify(next));
  } catch {
    // non-fatal
  }
};

export const recordSpireRunEnd = (run: SpireRun, victory: boolean): SpireMeta => {
  const prev = loadSpireMeta();
  const outcomeKey = `${run.id}:${victory ? 'win' : run.endless ? 'endless_loss' : 'loss'}`;
  if (run.id && loadRecordedOutcomeKeys().includes(outcomeKey)) {
    return prev;
  }
  const nextWins = { ...prev.fighterWins };
  if (victory) nextWins[run.fighter] = (nextWins[run.fighter] ?? 0) + 1;

  const runRating = computeSpireRating(run, victory).rating;
  const bestSummitRating = Math.max(prev.bestSummitRating ?? 0, runRating);

  let dailyStreak = prev.dailyStreak ?? 0;
  let bestDailyStreak = prev.bestDailyStreak ?? 0;
  let lastDailyDate = prev.lastDailyDate ?? null;
  const completedDailyDates = [...(prev.completedDailyDates ?? [])];
  const dailyBestRatings = { ...(prev.dailyBestRatings ?? {}) };

  if (run.isDaily && run.dailyDate && isValidDateKey(run.dailyDate)) {
    const dayKey = run.dailyDate;
    dailyBestRatings[dayKey] = Math.max(dailyBestRatings[dayKey] ?? 0, runRating);
    if (victory) {
      if (!completedDailyDates.includes(dayKey)) {
        completedDailyDates.push(dayKey);
      }
      if (!lastDailyDate) {
        dailyStreak = 1;
        lastDailyDate = dayKey;
      } else if (lastDailyDate !== dayKey) {
        const delta = diffUtcDays(lastDailyDate, dayKey);
        if (delta === 1) {
          dailyStreak += 1;
          lastDailyDate = dayKey;
        } else if (delta > 1) {
          dailyStreak = 1;
          lastDailyDate = dayKey;
        }
      }
      bestDailyStreak = Math.max(bestDailyStreak, dailyStreak);
    }
  }

  const next: SpireMeta = {
    ...prev,
    totalRuns: prev.totalRuns + (run.endless && !victory ? 0 : 1),
    victories: prev.victories + (victory ? 1 : 0),
    highestAscensionCleared: victory ? Math.max(prev.highestAscensionCleared, run.ascension) : prev.highestAscensionCleared,
    highestAscensionUnlocked: victory
      ? Math.min(MAX_ASCENSION, Math.max(prev.highestAscensionUnlocked, run.ascension + 1))
      : prev.highestAscensionUnlocked,
    bestFloor: Math.max(prev.bestFloor, run.floor),
    bestEndlessFloor: run.endless ? Math.max(prev.bestEndlessFloor, run.floor) : prev.bestEndlessFloor,
    bestBiggestHit: Math.max(prev.bestBiggestHit, run.stats.biggestHit),
    bestDpm: Math.max(prev.bestDpm, run.stats.peakDpm),
    fighterWins: nextWins,
    bestSummitRating,
    dailyStreak,
    bestDailyStreak,
    lastDailyDate,
    completedDailyDates,
    dailyBestRatings,
  };
  writeSpireMeta(next);
  if (run.id) saveRecordedOutcomeKey(outcomeKey);
  return next;
};

/** Share newly discovered Evolution recipes from Starfall Summit back to Adventure's Recipe Guide transactionally! */
export const syncSpireDiscoveriesToAdventure = (forgedRecipes: readonly string[]): void => {
  if (!forgedRecipes.length) return;
  try {
    mergeDiscoveredEvolutions(forgedRecipes);
  } catch {
    // non-fatal
  }
};

export const resetSpireStorage = (): void => {
  try {
    storage.remove(RUN_KEY);
    storage.remove(META_KEY);
    storage.remove(RECORDED_RUNS_KEY);
  } catch {
    // storage unavailable
  }
};
