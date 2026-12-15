/**
 * Quota-safe, recovery-aware migration from pre-rebrand `nshapes-storage`
 * (and direct `nshapes_*` / `nshapes:*` localStorage keys) into `trioevo-storage`.
 *
 * Why this module is intentionally defensive:
 * 1. On web, `react-native-mmkv` stores every key in `window.localStorage` under `<id>\<key>`
 *    with a ~5 MB (Chrome) / ~2.5M-char UTF-16 (Safari) per-origin quota.
 * 2. A veteran player's `adventure_v2_history` (50 replays) + `analytics_local_history` can
 *    consume 3–4.5 MB, so copying it BEFORE deleting the legacy copy throws `QuotaExceededError`.
 * 3. `v0.1.402` wrapped the whole migration loop in one `try/catch` and iterated in `Object.keys`
 *    order, aborting before reaching `adventure_v2_save` and `spotlight_guides_v1`. Players who
 *    then played Starfall Summit ended up with hollow `trioevo-storage` entries while their real
 *    saves remained intact in `nshapes-storage`.
 *
 * Therefore this migration:
 * - Migrates small, irreplaceable keys FIRST with per-key isolation.
 * - Merges/recovers legacy data over hollow post-rebrand stubs instead of skipping & deleting it.
 * - Frees disposable analytics caches (and trims replays only if needed) on `QuotaExceededError`.
 * - Moves oversized `adventure_v2_history` via in-memory buffer when two copies cannot coexist.
 * - NEVER deletes a non-disposable legacy key until the destination write succeeds and verifies.
 */

export interface MigratableMMKV {
  getAllKeys: () => string[];
  contains: (key: string) => boolean;
  getString: (key: string) => string | undefined;
  getBoolean: (key: string) => boolean | undefined;
  getNumber: (key: string) => number | undefined;
  set: (key: string, value: string | number | boolean) => void;
  remove: (key: string) => unknown;
}

export interface WebLocalStorageLike {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
}

export const LEGACY_STORAGE_ID = 'nshapes-storage';

const ADVENTURE_SAVE_KEY = 'adventure_v2_save';
const ADVENTURE_HISTORY_KEY = 'adventure_v2_history';
const LOADOUT_PRESETS_KEY = 'adventure_v2_loadout_presets';
const SPIRE_META_KEY = 'spire_v1_meta';
const SPIRE_RUN_KEY = 'spire_v1_run';
const SPIRE_RECORDED_RUNS_KEY = 'spire_v1_recorded_runs';
const SPOTLIGHT_KEY = 'spotlight_guides_v1';
const WARDROBE_KEY = 'trioevo_wardrobe_v1';
const SOCIAL_PROFILE_KEY = 'trioevo_social_profile_v1';
const SOCIAL_FRIENDS_KEY = 'trioevo_social_friends_v1';
const SOCIAL_BLOCKED_KEY = 'trioevo_social_blocked_players_v1';
const SOCIAL_PENDING_USERNAME_KEY = 'trioevo_social_pending_username_v1';

const DISPOSABLE_CACHE_KEYS: readonly string[] = [
  'analytics_local_history',
  'analytics_queue',
  'analytics_staged_event',
];
const DISPOSABLE_CACHE_SET = new Set<string>(DISPOSABLE_CACHE_KEYS);

const CRITICAL_KEY_ORDER: Readonly<Record<string, number>> = {
  [ADVENTURE_SAVE_KEY]: 0,
  [SPIRE_META_KEY]: 1,
  [SPIRE_RUN_KEY]: 2,
  [SPIRE_RECORDED_RUNS_KEY]: 3,
  [SPOTLIGHT_KEY]: 4,
  [WARDROBE_KEY]: 5,
  [LOADOUT_PRESETS_KEY]: 6,
  [SOCIAL_PROFILE_KEY]: 7,
  [SOCIAL_FRIENDS_KEY]: 8,
  [SOCIAL_BLOCKED_KEY]: 9,
  [SOCIAL_PENDING_USERNAME_KEY]: 10,
  adventure_v2_save_unreadable: 11,
  adventure_v2_save_pre_import: 12,
  spire_v1_meta_unreadable: 13,
  spire_v1_meta_pre_import: 14,
  spire_v1_run_pre_import: 15,
};

const STORAGE_BOOL_KEYS = new Set<string>([
  'sound_enabled',
  'music_enabled',
  'colorblind_mode',
  'screen_shake_enabled',
  'screen_flash_enabled',
  'fight_effects_enabled',
  'dopamine_max_enabled',
  'dopamine_edge_bounce_enabled',
  'haptics_enabled',
]);

const STORAGE_NUMBER_KEYS = new Set<string>([
  'finisher_slowmo_hold_ms',
  'finisher_bullet_speed',
  'finisher_vfx_damage_mult',
  'finisher_normal_lead_ms',
  'finisher_slowmo_ease_ms',
  'finisher_banner_delay_ms',
]);

const HISTORY_MAX_RECORDS = 500;
const HISTORY_MAX_REPLAYS = 50;
const HISTORY_FALLBACK_REPLAY_COUNTS = [25, 10, 5, 0] as const;
const WARDROBE_SLOTS = ['hat', 'eyewear', 'neck', 'outfit', 'cape', 'prop'] as const;

export function remapLegacyStorageKey(key: string): string {
  if (key.startsWith('nshapes_')) return `trioevo_${key.slice('nshapes_'.length)}`;
  if (key.startsWith('nshapes:')) return `trioevo:${key.slice('nshapes:'.length)}`;
  return key;
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const safeParseJson = (raw: string | undefined | null): unknown => {
  if (typeof raw !== 'string' || !raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
};

const nonNegInt = (v: unknown): number =>
  typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;

const intOrNeg1 = (v: unknown): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.floor(v) : -1;

const normalizeLegacyAssetKey = (entry: string): string =>
  entry === 'cosmetic:scepter_of_nshapes' ? 'cosmetic:scepter_of_trioevo' : entry;

const unionStrings = (a: unknown, b: unknown, mapItem?: (s: string) => string): string[] => {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const list of [a, b]) {
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      if (typeof item !== 'string' || !item) continue;
      const mapped = mapItem ? mapItem(item) : item;
      if (!seen.has(mapped)) {
        seen.add(mapped);
        out.push(mapped);
      }
    }
  }
  return out;
};

const sumPositiveRecordValues = (raw: unknown): number => {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) return raw;
  if (!isRecord(raw)) return 0;
  let sum = 0;
  for (const v of Object.values(raw)) {
    if (typeof v === 'number' && Number.isFinite(v) && v > 0) sum += v;
  }
  return sum;
};

/** Heuristic progress score so a real pre-rebrand campaign save always beats a hollow Summit stub. */
export function adventureSaveProgressScore(s: Record<string, unknown>): number {
  const cleared = Array.isArray(s.clearedLevels) ? s.clearedLevels.length : 0;
  const stars = sumPositiveRecordValues(s.stars);
  const plays = sumPositiveRecordValues(s.plays);
  const armory = Array.isArray(s.armory) ? s.armory.length : 0;
  const bounties = Array.isArray(s.completedBounties) ? s.completedBounties.length : 0;
  const fighters = Array.isArray(s.unlockedFighters) ? s.unlockedFighters.length : 0;
  const evos = Array.isArray(s.unlockedWeaponEvolutions) ? s.unlockedWeaponEvolutions.length : 0;
  const seenMech = Array.isArray(s.seenMechanics) ? s.seenMechanics.length : 0;
  const lifetimeCoins = nonNegInt(s.lifetimeCoins);
  return (
    cleared * 1000 +
    stars * 200 +
    plays * 50 +
    fighters * 50 +
    bounties * 40 +
    armory * 30 +
    evos * 25 +
    seenMech * 20 +
    Math.min(lifetimeCoins, 100_000) * 0.01
  );
}

export function mergeAdventureSaveJson(legacyRaw: string, destRaw: string): string {
  if (legacyRaw === destRaw) return destRaw;
  const legacyParsed = safeParseJson(legacyRaw);
  const destParsed = safeParseJson(destRaw);
  if (!isRecord(legacyParsed)) return destRaw;
  if (!isRecord(destParsed)) return legacyRaw;

  const legacyRicher = adventureSaveProgressScore(legacyParsed) > adventureSaveProgressScore(destParsed);
  const primary = legacyRicher ? legacyParsed : destParsed;
  const secondary = legacyRicher ? destParsed : legacyParsed;

  const merged: Record<string, unknown> = {
    ...primary,
    discoveredEvolutions: unionStrings(primary.discoveredEvolutions, secondary.discoveredEvolutions),
    seenCoachMarks: unionStrings(primary.seenCoachMarks, secondary.seenCoachMarks),
    unlockedCosmetics: unionStrings(primary.unlockedCosmetics, secondary.unlockedCosmetics, normalizeLegacyAssetKey),
  };
  return JSON.stringify(merged);
}

export function mergeSpotlightJson(legacyRaw: string, destRaw: string): string {
  if (legacyRaw === destRaw) return destRaw;
  const legacyParsed = safeParseJson(legacyRaw);
  const destParsed = safeParseJson(destRaw);
  if (!isRecord(legacyParsed)) return destRaw;
  if (!isRecord(destParsed)) return legacyRaw;

  return JSON.stringify({
    version: 1,
    seenIds: unionStrings(legacyParsed.seenIds, destParsed.seenIds),
    disabledAll: Boolean(legacyParsed.disabledAll || destParsed.disabledAll),
  });
}

export function mergeSpireMetaJson(legacyRaw: string, destRaw: string): string {
  if (legacyRaw === destRaw) return destRaw;
  const legacyParsed = safeParseJson(legacyRaw);
  const destParsed = safeParseJson(destRaw);
  if (!isRecord(legacyParsed)) return destRaw;
  if (!isRecord(destParsed)) return legacyRaw;

  const fighterWins: Record<string, number> = {};
  for (const src of [legacyParsed.fighterWins, destParsed.fighterWins]) {
    if (!isRecord(src)) continue;
    for (const [k, v] of Object.entries(src)) {
      const n = nonNegInt(v);
      if (n > 0) fighterWins[k] = (fighterWins[k] ?? 0) + n;
    }
  }

  const completedDailyDates = unionStrings(
    legacyParsed.completedDailyDates,
    destParsed.completedDailyDates,
  ).sort();

  const dailyBestRatings: Record<string, number> = {};
  for (const src of [legacyParsed.dailyBestRatings, destParsed.dailyBestRatings]) {
    if (!isRecord(src)) continue;
    for (const [k, v] of Object.entries(src)) {
      const n = nonNegInt(v);
      if (n > 0) dailyBestRatings[k] = Math.max(dailyBestRatings[k] ?? 0, n);
    }
  }

  const legacyDate = typeof legacyParsed.lastDailyDate === 'string' ? legacyParsed.lastDailyDate : null;
  const destDate = typeof destParsed.lastDailyDate === 'string' ? destParsed.lastDailyDate : null;
  const legacyStreak = nonNegInt(legacyParsed.dailyStreak);
  const destStreak = nonNegInt(destParsed.dailyStreak);
  let lastDailyDate: string | null = null;
  let dailyStreak = 0;
  if (legacyDate && destDate) {
    if (legacyDate === destDate) {
      lastDailyDate = destDate;
      dailyStreak = Math.max(legacyStreak, destStreak);
    } else if (destDate > legacyDate) {
      lastDailyDate = destDate;
      dailyStreak = destStreak;
    } else {
      lastDailyDate = legacyDate;
      dailyStreak = legacyStreak;
    }
  } else if (destDate) {
    lastDailyDate = destDate;
    dailyStreak = destStreak;
  } else if (legacyDate) {
    lastDailyDate = legacyDate;
    dailyStreak = legacyStreak;
  }

  const bestDailyStreak = Math.max(
    nonNegInt(legacyParsed.bestDailyStreak),
    nonNegInt(destParsed.bestDailyStreak),
    dailyStreak,
  );

  return JSON.stringify({
    ...legacyParsed,
    ...destParsed,
    version: 1,
    totalRuns: nonNegInt(legacyParsed.totalRuns) + nonNegInt(destParsed.totalRuns),
    victories: nonNegInt(legacyParsed.victories) + nonNegInt(destParsed.victories),
    highestAscensionUnlocked: Math.max(
      nonNegInt(legacyParsed.highestAscensionUnlocked),
      nonNegInt(destParsed.highestAscensionUnlocked),
    ),
    highestAscensionCleared: Math.max(
      intOrNeg1(legacyParsed.highestAscensionCleared),
      intOrNeg1(destParsed.highestAscensionCleared),
    ),
    bestFloor: Math.max(nonNegInt(legacyParsed.bestFloor), nonNegInt(destParsed.bestFloor)),
    bestEndlessFloor: Math.max(nonNegInt(legacyParsed.bestEndlessFloor), nonNegInt(destParsed.bestEndlessFloor)),
    bestBiggestHit: Math.max(nonNegInt(legacyParsed.bestBiggestHit), nonNegInt(destParsed.bestBiggestHit)),
    bestDpm: Math.max(nonNegInt(legacyParsed.bestDpm), nonNegInt(destParsed.bestDpm)),
    bestSummitRating: Math.max(nonNegInt(legacyParsed.bestSummitRating), nonNegInt(destParsed.bestSummitRating)),
    fighterWins,
    dailyStreak,
    bestDailyStreak,
    lastDailyDate,
    completedDailyDates,
    dailyBestRatings,
  });
}

const isWardrobeLoadoutPopulated = (lo: unknown): boolean => {
  if (!isRecord(lo)) return false;
  for (const slot of WARDROBE_SLOTS) {
    if (typeof lo[slot] === 'string' && lo[slot]) return true;
  }
  if (typeof lo.eyeStyle === 'string' && lo.eyeStyle && lo.eyeStyle !== 'default') return true;
  return typeof lo.favoriteEmoteId === 'string' && lo.favoriteEmoteId.length > 0;
};

const remapWardrobeLoadout = (lo: Record<string, unknown>): Record<string, unknown> =>
  lo.prop === 'scepter_of_nshapes' ? { ...lo, prop: 'scepter_of_trioevo' } : lo;

export function mergeWardrobeJson(legacyRaw: string, destRaw: string): string {
  if (legacyRaw === destRaw) return destRaw;
  const legacyParsed = safeParseJson(legacyRaw);
  const destParsed = safeParseJson(destRaw);
  if (!isRecord(legacyParsed)) return destRaw;
  if (!isRecord(destParsed)) return legacyRaw;

  const legacyLoadouts = isRecord(legacyParsed.loadouts) ? legacyParsed.loadouts : {};
  const destLoadouts = isRecord(destParsed.loadouts) ? destParsed.loadouts : {};
  const mergedLoadouts: Record<string, unknown> = { ...destLoadouts };

  for (const [charId, lo] of Object.entries(legacyLoadouts)) {
    if (!isRecord(lo)) continue;
    if (!isWardrobeLoadoutPopulated(mergedLoadouts[charId]) && isWardrobeLoadoutPopulated(lo)) {
      mergedLoadouts[charId] = remapWardrobeLoadout(lo);
    }
  }

  const version = Math.max(
    nonNegInt(legacyParsed.version) || 3,
    nonNegInt(destParsed.version) || 3,
  );

  return JSON.stringify({
    ...legacyParsed,
    ...destParsed,
    version,
    loadouts: mergedLoadouts,
    unlockedAssets: unionStrings(
      legacyParsed.unlockedAssets,
      destParsed.unlockedAssets,
      normalizeLegacyAssetKey,
    ),
    unseenUnlockedAssets: unionStrings(
      legacyParsed.unseenUnlockedAssets,
      destParsed.unseenUnlockedAssets,
      normalizeLegacyAssetKey,
    ),
  });
}

function mergeLoadoutPresetsJson(legacyRaw: string, destRaw: string): string {
  const legacyParsed = safeParseJson(legacyRaw);
  const destParsed = safeParseJson(destRaw);
  if (!Array.isArray(legacyParsed)) return destRaw;
  if (!Array.isArray(destParsed)) return legacyRaw;
  const len = Math.max(3, legacyParsed.length, destParsed.length);
  const merged = Array.from({ length: len }, (_, i) => destParsed[i] ?? legacyParsed[i] ?? null);
  return JSON.stringify(merged);
}

function mergeSocialProfileJson(legacyRaw: string, destRaw: string): string {
  const legacyParsed = safeParseJson(legacyRaw);
  const destParsed = safeParseJson(destRaw);
  const valid = (v: unknown): v is Record<string, unknown> =>
    isRecord(v) && typeof v.playerId === 'string' && typeof v.token === 'string' && typeof v.friendCode === 'string';
  if (!valid(legacyParsed)) return destRaw;
  if (!valid(destParsed)) return legacyRaw;
  if (Boolean(legacyParsed.hasCustomName) !== Boolean(destParsed.hasCustomName)) {
    return legacyParsed.hasCustomName ? legacyRaw : destRaw;
  }
  const legacyCreated = typeof legacyParsed.createdAt === 'number' ? legacyParsed.createdAt : Number.POSITIVE_INFINITY;
  const destCreated = typeof destParsed.createdAt === 'number' ? destParsed.createdAt : Number.POSITIVE_INFINITY;
  return legacyCreated <= destCreated ? legacyRaw : destRaw;
}

function mergeByPlayerIdJson(legacyRaw: string, destRaw: string, limit: number): string {
  const legacyParsed = safeParseJson(legacyRaw);
  const destParsed = safeParseJson(destRaw);
  if (!Array.isArray(legacyParsed)) return destRaw;
  if (!Array.isArray(destParsed)) return legacyRaw;
  const out: unknown[] = [];
  const seen = new Set<string>();
  for (const list of [destParsed, legacyParsed]) {
    for (const item of list) {
      if (!isRecord(item) || typeof item.playerId !== 'string' || !item.playerId) continue;
      if (!seen.has(item.playerId)) {
        seen.add(item.playerId);
        out.push(item);
      }
    }
  }
  return JSON.stringify(out.slice(0, limit));
}

function mergeStringArrayJson(legacyRaw: string, destRaw: string, keepLast: number): string {
  const legacyParsed = safeParseJson(legacyRaw);
  const destParsed = safeParseJson(destRaw);
  if (!Array.isArray(legacyParsed)) return destRaw;
  if (!Array.isArray(destParsed)) return legacyRaw;
  return JSON.stringify(unionStrings(legacyParsed, destParsed).slice(-keepLast));
}

function trimHistoryReplays(records: readonly Record<string, unknown>[], keep: number): Record<string, unknown>[] {
  let kept = 0;
  const out = new Array<Record<string, unknown>>(records.length);
  for (let i = records.length - 1; i >= 0; i--) {
    const rec = records[i];
    if ('replay' in rec && rec.replay !== undefined) {
      if (kept >= keep) {
        const { replay: _drop, ...rest } = rec;
        out[i] = rest;
      } else {
        kept++;
        out[i] = rec;
      }
    } else {
      out[i] = rec;
    }
  }
  return out;
}

function parseHistoryRecords(raw: string | undefined): Record<string, unknown>[] | null {
  const parsed = safeParseJson(raw);
  if (!Array.isArray(parsed)) return null;
  return parsed.filter(isRecord);
}

function mergeHistoryRecords(
  legacyRecords: readonly Record<string, unknown>[],
  destRecords: readonly Record<string, unknown>[],
): Record<string, unknown>[] {
  const seen = new Set<string>();
  const combined: Record<string, unknown>[] = [];
  const keyOf = (r: Record<string, unknown>): string => {
    if (typeof r.fightId === 'string' && r.fightId) return `id:${r.fightId}`;
    const at = typeof r.at === 'number' ? r.at : 0;
    const lvl = typeof r.levelId === 'string' ? r.levelId : '';
    return `at:${at}:${lvl}`;
  };
  // Prefer dest record if same fight exists in both, then fill with legacy
  for (const list of [destRecords, legacyRecords]) {
    for (const rec of list) {
      const k = keyOf(rec);
      if (!seen.has(k)) {
        seen.add(k);
        combined.push(rec);
      }
    }
  }
  combined.sort((a, b) => (typeof a.at === 'number' ? a.at : 0) - (typeof b.at === 'number' ? b.at : 0));
  return trimHistoryReplays(combined.slice(-HISTORY_MAX_RECORDS), HISTORY_MAX_REPLAYS);
}

function keyPriority(destKey: string): number {
  if (Object.prototype.hasOwnProperty.call(CRITICAL_KEY_ORDER, destKey)) {
    return CRITICAL_KEY_ORDER[destKey];
  }
  if (destKey === ADVENTURE_HISTORY_KEY) return 80;
  if (DISPOSABLE_CACHE_SET.has(destKey)) return 100;
  return 50;
}

function readLegacyTypedValue(
  legacy: MigratableMMKV,
  key: string,
  destKey: string,
): string | number | boolean | undefined {
  // Read known boolean/number keys with typed getters FIRST so native MMKV doesn't
  // decode raw `false` (0x00) as empty string `""`, while still handling web string storage.
  if (STORAGE_BOOL_KEYS.has(destKey)) {
    const b = legacy.getBoolean(key);
    if (typeof b === 'boolean') return b;
    const s = legacy.getString(key);
    if (s === 'true' || s === 'false') return s === 'true';
    return undefined;
  }
  if (STORAGE_NUMBER_KEYS.has(destKey)) {
    const n = legacy.getNumber(key);
    if (typeof n === 'number' && Number.isFinite(n)) return n;
    const s = legacy.getString(key);
    if (typeof s === 'string' && s.length > 0) {
      const parsed = Number(s);
      if (Number.isFinite(parsed)) return parsed;
    }
    return undefined;
  }
  const strVal = legacy.getString(key);
  if (typeof strVal === 'string') return strVal;
  const boolVal = legacy.getBoolean(key);
  if (typeof boolVal === 'boolean') return boolVal;
  const numVal = legacy.getNumber(key);
  if (typeof numVal === 'number' && Number.isFinite(numVal)) return numVal;
  return undefined;
}

function writeAndVerify(
  store: MigratableMMKV,
  key: string,
  value: string | number | boolean,
): boolean {
  store.set(key, value);
  if (typeof value === 'string') return store.getString(key) === value;
  if (typeof value === 'boolean') return store.getBoolean(key) === value;
  const readNum = store.getNumber(key);
  return typeof readNum === 'number' && (readNum === value || Math.abs(readNum - value) < 1e-9);
}

function mergeExistingStringValue(destKey: string, legacyRaw: string, destRaw: string): string | null {
  switch (destKey) {
    case ADVENTURE_SAVE_KEY:
      return mergeAdventureSaveJson(legacyRaw, destRaw);
    case SPOTLIGHT_KEY:
      return mergeSpotlightJson(legacyRaw, destRaw);
    case SPIRE_META_KEY:
      return mergeSpireMetaJson(legacyRaw, destRaw);
    case SPIRE_RECORDED_RUNS_KEY:
      return mergeStringArrayJson(legacyRaw, destRaw, 64);
    case WARDROBE_KEY:
      return mergeWardrobeJson(legacyRaw, destRaw);
    case LOADOUT_PRESETS_KEY:
      return mergeLoadoutPresetsJson(legacyRaw, destRaw);
    case SOCIAL_PROFILE_KEY:
      return mergeSocialProfileJson(legacyRaw, destRaw);
    case SOCIAL_FRIENDS_KEY:
    case SOCIAL_BLOCKED_KEY:
      return mergeByPlayerIdJson(legacyRaw, destRaw, 200);
    default:
      return null;
  }
}

interface QuotaRescueContext {
  disposableCleared: boolean;
  historyShrunk: boolean;
  cachedLegacyHistoryRaw: string | undefined;
}

function clearDisposableCaches(legacy: MigratableMMKV, dest: MigratableMMKV, ctx: QuotaRescueContext): void {
  if (ctx.disposableCleared) return;
  ctx.disposableCleared = true;
  for (const k of DISPOSABLE_CACHE_KEYS) {
    try { legacy.remove(k); } catch { /* ignore */ }
    try { dest.remove(k); } catch { /* ignore */ }
  }
}

function shrinkLegacyHistoryInPlace(legacy: MigratableMMKV, ctx: QuotaRescueContext): void {
  if (ctx.historyShrunk) return;
  ctx.historyShrunk = true;
  try {
    const raw = legacy.getString(ADVENTURE_HISTORY_KEY);
    if (typeof raw !== 'string' || !raw) return;
    ctx.cachedLegacyHistoryRaw = raw;
    const records = parseHistoryRecords(raw);
    if (!records) {
      legacy.remove(ADVENTURE_HISTORY_KEY);
      return;
    }
    const summariesOnly = JSON.stringify(trimHistoryReplays(records, 0));
    if (summariesOnly.length < raw.length) {
      try {
        legacy.set(ADVENTURE_HISTORY_KEY, summariesOnly);
      } catch {
        legacy.remove(ADVENTURE_HISTORY_KEY);
      }
    }
  } catch {
    // Non-fatal
  }
}

function writeWithQuotaRescue(
  legacy: MigratableMMKV,
  dest: MigratableMMKV,
  destKey: string,
  value: string | number | boolean,
  ctx: QuotaRescueContext,
  allowHistoryShrink: boolean,
): boolean {
  try {
    if (writeAndVerify(dest, destKey, value)) return true;
  } catch {
    // Likely QuotaExceededError — fall through to rescue stages
  }

  clearDisposableCaches(legacy, dest, ctx);
  try {
    if (writeAndVerify(dest, destKey, value)) return true;
  } catch {
    // Still under quota pressure
  }

  if (allowHistoryShrink) {
    shrinkLegacyHistoryInPlace(legacy, ctx);
    try {
      if (writeAndVerify(dest, destKey, value)) return true;
    } catch {
      // Storage genuinely full or read-only
    }
  }

  return false;
}

function migrateHistoryKey(
  legacy: MigratableMMKV,
  dest: MigratableMMKV,
  ctx: QuotaRescueContext,
): void {
  let legacyRaw: string | undefined;
  try {
    legacyRaw = ctx.cachedLegacyHistoryRaw ?? legacy.getString(ADVENTURE_HISTORY_KEY);
  } catch {
    return;
  }
  if (typeof legacyRaw !== 'string' || !legacyRaw) {
    try { legacy.remove(ADVENTURE_HISTORY_KEY); } catch { /* ignore */ }
    return;
  }

  let destRaw: string | undefined;
  try { destRaw = dest.getString(ADVENTURE_HISTORY_KEY); } catch { destRaw = undefined; }

  let fullPayload = legacyRaw;
  let mergedRecords: Record<string, unknown>[] | null = null;
  if (typeof destRaw === 'string' && destRaw) {
    const legacyRecords = parseHistoryRecords(legacyRaw);
    const destRecords = parseHistoryRecords(destRaw);
    if (legacyRecords && destRecords) {
      mergedRecords = mergeHistoryRecords(legacyRecords, destRecords);
      fullPayload = JSON.stringify(mergedRecords);
    } else if (destRecords) {
      // Dest is already valid and legacy is corrupt — safe to drop legacy
      try { legacy.remove(ADVENTURE_HISTORY_KEY); } catch { /* ignore */ }
      return;
    }
  }

  // Attempt 1: direct copy before removing legacy (and retry after clearing disposable caches)
  if (writeWithQuotaRescue(legacy, dest, ADVENTURE_HISTORY_KEY, fullPayload, ctx, false)) {
    try { legacy.remove(ADVENTURE_HISTORY_KEY); } catch { /* ignore */ }
    return;
  }

  // Attempt 2: in-memory move — remove legacy copy to free its 2–4.5 MB, then write full payload
  try { legacy.remove(ADVENTURE_HISTORY_KEY); } catch { /* ignore */ }
  try {
    if (writeAndVerify(dest, ADVENTURE_HISTORY_KEY, fullPayload)) return;
  } catch {
    // Still exceeds quota (e.g. Safari 2.5M-char cap) — progressively trim replay logs
  }

  const records = mergedRecords ?? parseHistoryRecords(fullPayload) ?? parseHistoryRecords(legacyRaw);
  if (records) {
    for (const keep of HISTORY_FALLBACK_REPLAY_COUNTS) {
      const trimmed = JSON.stringify(trimHistoryReplays(records, keep));
      try {
        if (writeAndVerify(dest, ADVENTURE_HISTORY_KEY, trimmed)) return;
      } catch {
        // Try smaller replay count
      }
    }
  }

  // Last resort: restore legacy copy if destination completely rejected all writes
  if (!dest.contains(ADVENTURE_HISTORY_KEY)) {
    try { legacy.set(ADVENTURE_HISTORY_KEY, legacyRaw); } catch { /* ignore */ }
  }
}

/**
 * Run quota-safe, recovery-aware migration from `legacy` (`nshapes-storage`) to `dest` (`trioevo-storage`),
 * plus direct `window.localStorage` pre-rebrand keys.
 */
export function runLegacyStorageMigration(
  legacy: MigratableMMKV,
  dest: MigratableMMKV,
  webLocalStorage?: WebLocalStorageLike | null,
): void {
  const ctx: QuotaRescueContext = {
    disposableCleared: false,
    historyShrunk: false,
    cachedLegacyHistoryRaw: undefined,
  };

  let keys: string[] = [];
  try {
    keys = legacy.getAllKeys();
  } catch {
    keys = [];
  }

  if (keys.length > 0) {
    const ordered = [...keys].sort(
      (a, b) => keyPriority(remapLegacyStorageKey(a)) - keyPriority(remapLegacyStorageKey(b)),
    );

    for (const key of ordered) {
      const destKey = remapLegacyStorageKey(key);

      if (destKey === ADVENTURE_HISTORY_KEY) {
        try {
          migrateHistoryKey(legacy, dest, ctx);
        } catch {
          // Never abort remaining keys
        }
        continue;
      }

      if (DISPOSABLE_CACHE_SET.has(destKey)) {
        if (ctx.disposableCleared) {
          try { legacy.remove(key); } catch { /* ignore */ }
          continue;
        }
        try {
          if (!dest.contains(destKey)) {
            const val = readLegacyTypedValue(legacy, key, destKey);
            if (val !== undefined) writeAndVerify(dest, destKey, val);
          }
        } catch {
          // Disposable analytics cache — drop safely if quota tight
        }
        try { legacy.remove(key); } catch { /* ignore */ }
        continue;
      }

      try {
        const destExists = dest.contains(destKey);
        if (!destExists) {
          const val = readLegacyTypedValue(legacy, key, destKey);
          if (val === undefined) {
            legacy.remove(key);
            continue;
          }
          const ok = writeWithQuotaRescue(legacy, dest, destKey, val, ctx, true);
          if (ok) legacy.remove(key);
        } else {
          // Destination already exists (e.g. hollow Summit-created stub after v0.1.402 quota abort).
          // Merge known structured progress keys before retiring the legacy copy!
          const legacyStr = legacy.getString(key);
          const destStr = dest.getString(destKey);
          if (typeof legacyStr === 'string') {
            if (typeof destStr !== 'string') {
              const ok = writeWithQuotaRescue(legacy, dest, destKey, legacyStr, ctx, true);
              if (ok) legacy.remove(key);
              continue;
            }
            const merged = mergeExistingStringValue(destKey, legacyStr, destStr);
            if (merged !== null) {
              if (merged === destStr) {
                legacy.remove(key);
              } else {
                const ok = writeWithQuotaRescue(legacy, dest, destKey, merged, ctx, true);
                if (ok) legacy.remove(key);
              }
              continue;
            }
          }
          // Non-merged preference/flag already present in destination — safe to retire legacy key
          legacy.remove(key);
        }
      } catch {
        // Isolate per-key errors and preserve legacy key if unverified
      }
    }
  }

  // Migrate direct (unprefixed) web localStorage keys per-pair with wardrobe recovery merge
  if (webLocalStorage) {
    const directPairs: readonly [string, string][] = [
      ['nshapes_wardrobe_v1', WARDROBE_KEY],
      ['nshapes:first_sub3_retry_nudge_seen', 'trioevo:first_sub3_retry_nudge_seen'],
      ['nshapes:hud_inspect_tip_seen', 'trioevo:hud_inspect_tip_seen'],
    ];
    for (const [oldKey, newKey] of directPairs) {
      try {
        const oldVal = webLocalStorage.getItem(oldKey);
        if (oldVal === null) continue;
        const existingNew = webLocalStorage.getItem(newKey);
        let targetVal = oldVal;
        let shouldWrite = existingNew === null;

        if (newKey === WARDROBE_KEY && existingNew !== null) {
          targetVal = mergeWardrobeJson(oldVal, existingNew);
          shouldWrite = targetVal !== existingNew;
        }

        let writeOk = true;
        if (shouldWrite) {
          try {
            webLocalStorage.setItem(newKey, targetVal);
            writeOk = webLocalStorage.getItem(newKey) === targetVal;
          } catch {
            clearDisposableCaches(legacy, dest, ctx);
            try {
              webLocalStorage.setItem(newKey, targetVal);
              writeOk = webLocalStorage.getItem(newKey) === targetVal;
            } catch {
              writeOk = false;
            }
          }
        }

        // Also mirror recovered direct wardrobe into MMKV `trioevo_wardrobe_v1` since WardrobeStorage reads MMKV first
        if (newKey === WARDROBE_KEY) {
          try {
            const mmkvVal = dest.getString(WARDROBE_KEY);
            const mergedMmkv = mmkvVal ? mergeWardrobeJson(targetVal, mmkvVal) : targetVal;
            if (mergedMmkv !== mmkvVal) {
              writeWithQuotaRescue(legacy, dest, WARDROBE_KEY, mergedMmkv, ctx, true);
            }
          } catch {
            // Non-fatal
          }
        }

        if (writeOk) webLocalStorage.removeItem(oldKey);
      } catch {
        // Isolate per-pair errors
      }
    }
  }
}
