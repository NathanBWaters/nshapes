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
} from '@/utils/fighterMigration';
import type {
  AdventureSave,
  AppliedWeaponSwap,
  SummitBlueprint,
  SwapSlotKind,
  SynergyAttrId,
} from '@/adventure/types';
import {
  mergeDiscoveredEvolutions,
  saveSummitBlueprintToAdventure,
} from '@/adventure/save';
import { getArmoryWeapon } from '@/adventure/data/armory';
import { isSwapLensId } from '@/adventure/swaps';
import { isSynergyAttrId } from '@/adventure/data/synergyIds';
import { diffUtcDays, isValidDateKey } from '@/adventure/dailySeed';
import { MAX_ASCENSION } from './data/ascensions';
import { computeSpireRating } from './engine/share';
import type { SpireMeta, SpireRun, SpireSwapOffer, SpireSwapOfferBucket } from './types';

// Legacy MMKV key names preserved for backwards compatibility with existing Starfall Summit saves
const RUN_KEY = 'spire_v1_run';
const META_KEY = 'spire_v1_meta';
const RECORDED_RUNS_KEY = 'spire_v1_recorded_runs';
const META_BACKUP_KEY = 'spire_v1_meta_unreadable';
const META_IMPORT_BACKUP_KEY = 'spire_v1_meta_pre_import';
const RUN_IMPORT_BACKUP_KEY = 'spire_v1_run_pre_import';

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const clampInt = (v: unknown, fallback: number, min = 0, max = Number.MAX_SAFE_INTEGER): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, Math.floor(v))) : fallback;

const VALID_SPIRE_PHASES: ReadonlySet<SpireRun['phase']> = new Set([
  'map', 'preview', 'fight', 'reward', 'shop', 'campfire', 'event', 'treasure', 'act_clear', 'victory', 'defeat',
]);

const VALID_SWAP_SLOTS = new Set<string>(['base_trigger', 'evo_condition', 'trait', 'evo_rule', 'cross_weapon']);
const VALID_SWAP_SOURCES = new Set<string>(['lens', 'summit_forge', 'blueprint']);
const VALID_SWAP_BUCKETS = new Set<string>(['synergy_bridge', 'wild_pivot', 'rhythm', 'cross_weapon']);

const sanitizeSpireAppliedSwap = (
  raw: unknown,
  expectedWeaponId?: string
): AppliedWeaponSwap | null => {
  if (!isRecord(raw)) return null;
  if (typeof raw.swapId !== 'string' || !raw.swapId) return null;
  if (typeof raw.weaponId !== 'string' || !raw.weaponId || !getArmoryWeapon(raw.weaponId)) return null;
  if (expectedWeaponId && raw.weaponId !== expectedWeaponId) return null;
  if (!isRecord(raw.payload) || typeof raw.payload.slot !== 'string' || !VALID_SWAP_SLOTS.has(raw.payload.slot)) {
    return null;
  }
  const slot: SwapSlotKind =
    typeof raw.slot === 'string' && VALID_SWAP_SLOTS.has(raw.slot)
      ? (raw.slot as SwapSlotKind)
      : (raw.payload.slot as SwapSlotKind);
  const source: AppliedWeaponSwap['source'] =
    typeof raw.source === 'string' && VALID_SWAP_SOURCES.has(raw.source)
      ? (raw.source as AppliedWeaponSwap['source'])
      : 'summit_forge';
  const label = typeof raw.label === 'string' && raw.label.length > 0 ? raw.label : raw.swapId;
  const evoId = typeof raw.evoId === 'string' && raw.evoId.length > 0 ? raw.evoId : undefined;
  const partnerWeaponId =
    typeof raw.partnerWeaponId === 'string' && raw.partnerWeaponId.length > 0 ? raw.partnerWeaponId : undefined;
  const partnerEvoId =
    typeof raw.partnerEvoId === 'string' && raw.partnerEvoId.length > 0 ? raw.partnerEvoId : undefined;
  const lensId = typeof raw.lensId === 'string' && isSwapLensId(raw.lensId) ? raw.lensId : undefined;
  const powerScalePct =
    typeof raw.powerScalePct === 'number' && Number.isFinite(raw.powerScalePct) ? raw.powerScalePct : undefined;
  return {
    swapId: raw.swapId,
    weaponId: raw.weaponId,
    slot,
    payload: raw.payload as unknown as AppliedWeaponSwap['payload'],
    source,
    label,
    ...(evoId ? { evoId } : {}),
    ...(partnerWeaponId ? { partnerWeaponId } : {}),
    ...(partnerEvoId ? { partnerEvoId } : {}),
    ...(lensId ? { lensId } : {}),
    ...(powerScalePct !== undefined ? { powerScalePct } : {}),
  };
};

const sanitizeSpireWeaponSwaps = (
  raw: unknown,
  heldWeapons: ReadonlySet<string>
): Record<string, AppliedWeaponSwap> => {
  if (!isRecord(raw)) return {};
  const out: Record<string, AppliedWeaponSwap> = {};
  for (const [wid, entry] of Object.entries(raw)) {
    if (!heldWeapons.has(wid)) continue;
    const clean = sanitizeSpireAppliedSwap(entry, wid);
    if (clean) out[wid] = clean;
  }
  return out;
};

const sanitizeSpireSwapOffers = (
  raw: unknown,
  heldWeapons: ReadonlySet<string>
): SpireSwapOffer[] => {
  if (!Array.isArray(raw)) return [];
  const out: SpireSwapOffer[] = [];
  const seenIds = new Set<string>();
  for (const item of raw) {
    if (!isRecord(item)) continue;
    if (typeof item.id !== 'string' || !item.id || seenIds.has(item.id)) continue;
    if (typeof item.bucket !== 'string' || !VALID_SWAP_BUCKETS.has(item.bucket)) continue;
    if (typeof item.weaponId !== 'string' || !heldWeapons.has(item.weaponId)) continue;
    const swap = sanitizeSpireAppliedSwap(item.swap, item.weaponId);
    if (!swap) continue;

    let partnerWeaponId: string | undefined;
    let partnerSwap: AppliedWeaponSwap | undefined;
    if (item.bucket === 'cross_weapon' || item.partnerWeaponId !== undefined || item.partnerSwap !== undefined) {
      if (
        typeof item.partnerWeaponId !== 'string' ||
        !heldWeapons.has(item.partnerWeaponId) ||
        item.partnerWeaponId === item.weaponId
      ) {
        continue;
      }
      const cleanPartner = sanitizeSpireAppliedSwap(item.partnerSwap, item.partnerWeaponId);
      if (!cleanPartner) continue;
      partnerWeaponId = item.partnerWeaponId;
      partnerSwap = cleanPartner;
    }

    const synergyOverlap = Array.isArray(item.synergyOverlap)
      ? item.synergyOverlap.filter((t): t is SynergyAttrId => typeof t === 'string' && isSynergyAttrId(t))
      : undefined;

    seenIds.add(item.id);
    out.push({
      id: item.id,
      bucket: item.bucket as SpireSwapOfferBucket,
      weaponId: item.weaponId,
      swap,
      ...(partnerWeaponId && partnerSwap ? { partnerWeaponId, partnerSwap } : {}),
      ...(synergyOverlap && synergyOverlap.length > 0 ? { synergyOverlap } : {}),
    });
  }
  return out;
};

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
    ? [...new Set(parsed.completedDailyDates.filter((d): d is string => typeof d === 'string' && isValidDateKey(d)))]
    : [];
  const dailyBestRatings: Record<string, number> = {};
  if (isRecord(parsed.dailyBestRatings)) {
    for (const [k, v] of Object.entries(parsed.dailyBestRatings)) {
      if (isValidDateKey(k) && typeof v === 'number' && Number.isFinite(v)) {
        dailyBestRatings[k] = Math.max(0, Math.round(v));
      }
    }
  }
  const dailyStreak = clampInt(parsed.dailyStreak, 0, 0);
  const bestDailyStreak = Math.max(dailyStreak, clampInt(parsed.bestDailyStreak, 0, 0));
  const highestAscensionCleared = clampInt(parsed.highestAscensionCleared, -1, -1, MAX_ASCENSION);
  const highestAscensionUnlocked = Math.max(
    Math.min(MAX_ASCENSION, highestAscensionCleared + 1),
    clampInt(parsed.highestAscensionUnlocked, 0, 0, MAX_ASCENSION),
  );
  return {
    ...defaults,
    ...(parsed as Partial<SpireMeta>),
    version: 1,
    totalRuns: clampInt(parsed.totalRuns, 0, 0),
    victories: clampInt(parsed.victories, 0, 0),
    highestAscensionUnlocked,
    highestAscensionCleared,
    bestFloor: clampInt(parsed.bestFloor, 0, 0),
    bestEndlessFloor: clampInt(parsed.bestEndlessFloor, 0, 0),
    bestBiggestHit: clampInt(parsed.bestBiggestHit, 0, 0),
    bestDpm: clampInt(parsed.bestDpm, 0, 0),
    fighterWins,
    bestSummitRating:
      typeof parsed.bestSummitRating === 'number' && Number.isFinite(parsed.bestSummitRating)
        ? Math.max(0, Math.round(parsed.bestSummitRating))
        : 0,
    dailyStreak,
    bestDailyStreak,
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
    typeof parsed.version !== 'number' ||
    !Number.isFinite(parsed.version) ||
    parsed.version < 1 ||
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
          skillOptions: _legacySkillOptions,
          skillClaimed: _legacySkillClaimed,
          passiveOptions: _legacyPassiveOptions,
          passiveClaimed: _legacyPassiveClaimed,
          ...rewardRest
        } = parsed.reward as typeof parsed.reward & {
          arcanaOptions?: unknown;
          arcanaClaimed?: unknown;
          skillOptions?: unknown;
          skillClaimed?: unknown;
          passiveOptions?: unknown;
          passiveClaimed?: unknown;
        };
        void _legacyArcanaOptions;
        void _legacyArcanaClaimed;
        void _legacySkillOptions;
        void _legacySkillClaimed;
        void _legacyPassiveOptions;
        void _legacyPassiveClaimed;
        return rewardRest;
      })()
    : null;

  const campfire = isRecord(parsed.campfire)
    ? (() => {
        const { skillOptions: _legacyCampfireSkills, ...campfireRest } = parsed.campfire as typeof parsed.campfire & {
          skillOptions?: unknown;
        };
        void _legacyCampfireSkills;
        return campfireRest;
      })()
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
          pendingSkillOptions: _legacyPendingSkillOptions,
          ...eventRest
        } = parsed.event as typeof parsed.event & {
          offeredArcana?: unknown;
          pendingArcanaOffer?: unknown;
          pendingSkillOptions?: unknown;
        };
        void _legacyOfferedArcana;
        void _legacyPendingArcanaOffer;
        void _legacyPendingSkillOptions;
        return eventRest;
      })()
    : null;

  const {
    arcana: _legacyRunArcana,
    skillNodes: _legacyRunSkillNodes,
    scalingPassive: _legacyRunScalingPassive,
    ...parsedRest
  } = parsed as Partial<SpireRun> & {
    arcana?: unknown;
    skillNodes?: unknown;
    scalingPassive?: unknown;
  };
  void _legacyRunArcana;
  void _legacyRunSkillNodes;
  void _legacyRunScalingPassive;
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
  const weapons = Array.isArray(parsed.weapons)
    ? parsed.weapons.filter((w): w is string => typeof w === 'string' && w.trim().length > 0)
    : [];
  const heldWeapons = new Set(weapons);
  const weaponSwaps = sanitizeSpireWeaponSwaps(parsed.weaponSwaps, heldWeapons);
  const savedBlueprintId =
    typeof parsed.savedBlueprintId === 'string' && parsed.savedBlueprintId.length > 0
      ? parsed.savedBlueprintId
      : null;
  const sanitizedReward = reward
    ? (() => {
        const hasSwapField = reward.swapOffers !== undefined || reward.swapForgeUnlocked !== undefined;
        const cleanSwapOffers = hasSwapField
          ? sanitizeSpireSwapOffers(reward.swapOffers, heldWeapons)
          : undefined;
        const cleanSwapRerolls =
          typeof reward.swapRerolls === 'number' && Number.isFinite(reward.swapRerolls)
            ? Math.max(0, Math.floor(reward.swapRerolls))
            : undefined;
        const cleanSwapClaimed =
          cleanSwapOffers !== undefined
            ? cleanSwapOffers.length === 0
              ? true
              : Boolean(reward.swapClaimed)
            : undefined;
        return {
          ...reward,
          ...(cleanSwapOffers !== undefined ? { swapOffers: cleanSwapOffers } : {}),
          ...(cleanSwapClaimed !== undefined ? { swapClaimed: cleanSwapClaimed } : {}),
          ...(cleanSwapRerolls !== undefined ? { swapRerolls: cleanSwapRerolls } : {}),
          ...(reward.freeSwapReroll !== undefined ? { freeSwapReroll: Boolean(reward.freeSwapReroll) } : {}),
          ...(reward.swapForgeUnlocked !== undefined
            ? { swapForgeUnlocked: Boolean(reward.swapForgeUnlocked) && !cleanSwapClaimed }
            : {}),
        };
      })()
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

  const weaponLevels: Record<string, number> = {};
  if (isRecord(parsed.weaponLevels)) {
    for (const [wId, lv] of Object.entries(parsed.weaponLevels)) {
      if (typeof lv === 'number' && Number.isFinite(lv) && lv >= 1) {
        weaponLevels[wId] = Math.floor(lv);
      }
    }
  }
  const seed = typeof parsed.seed === 'number' && Number.isFinite(parsed.seed) ? Math.floor(parsed.seed) : 1;
  const rngState = typeof parsed.rngState === 'number' && Number.isFinite(parsed.rngState) ? parsed.rngState : seed;
  const maxHearts = clampInt(parsed.maxHearts, 5, 1, 99);
  const hearts = clampInt(parsed.hearts, maxHearts, 0, maxHearts);
  const phase: SpireRun['phase'] =
    typeof parsed.phase === 'string' && VALID_SPIRE_PHASES.has(parsed.phase as SpireRun['phase'])
      ? (parsed.phase as SpireRun['phase'])
      : 'map';

  const run: SpireRun = {
    ...(parsedRest as SpireRun),
    ...(hydratedStats ? { stats: hydratedStats } : {}),
    version: 1,
    id: typeof parsed.id === 'string' && parsed.id.trim() ? parsed.id : `spire-${seed}-0`,
    seed,
    rngState,
    fighter: migrateCharacterName(parsed.fighter),
    ascension: clampInt(parsed.ascension, 0, 0, MAX_ASCENSION),
    act: clampInt(parsed.act, 1, 1),
    endless: Boolean(parsed.endless),
    floor: clampInt(parsed.floor, 0, 0),
    phase,
    hearts,
    maxHearts,
    coins: clampInt(parsed.coins, 0, 0),
    startingHints: clampInt(parsed.startingHints, 0, 0, 99),
    extraEvolutionDurationMs: clampInt(parsed.extraEvolutionDurationMs, 0, 0),
    extraEvolutionChargeBonus: clampInt(parsed.extraEvolutionChargeBonus, 0, 0),
    weapons,
    weaponLevels,
    upgrades,
    weaponSwaps,
    ...(parsed.savedBlueprintId !== undefined ? { savedBlueprintId } : {}),
    shop,
    lockedShop,
    pendingChoices,
    reward: sanitizedReward,
    campfire,
    treasure,
    event,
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
  return needsFallbackToMap ? { ...run, phase: 'map' } : run;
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

/**
 * Clear persisted run-end dedup keys for a specific run ID when explicitly starting a fresh
 * attempt (e.g. replaying today's Daily Climb or a shared custom seed, which share a deterministic
 * `run.id`). Duplicate saves of the same finished attempt remain deduplicated.
 */
export const clearRecordedSpireRunOutcomes = (runId: string): void => {
  if (!runId) return;
  try {
    const prefix = `${runId}:`;
    const prev = loadRecordedOutcomeKeys();
    const next = prev.filter(k => !k.startsWith(prefix));
    if (next.length !== prev.length) {
      storage.set(RECORDED_RUNS_KEY, JSON.stringify(next));
    }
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

/** Persist a Starfall Summit Trophy Blueprint into Adventure Armory transactionally (version > 1 safe). */
export const syncSpireBlueprintToAdventure = (blueprint: SummitBlueprint): AdventureSave | null => {
  try {
    return saveSummitBlueprintToAdventure(blueprint);
  } catch {
    return null;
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
