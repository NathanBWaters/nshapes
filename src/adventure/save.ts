/** Storage wrapper for the adventure save (MMKV). Keep I/O out of progress.ts. */
import type { CharacterName } from '@/types';
import { storage } from '@/utils/storage';
import { isLegacyFighterName } from '@/utils/fighterMigration';
import { isValidWardrobeAssetKey, type WardrobeAssetKey } from '@/rig/cosmeticUnlocks';
import { isFinaleBossSlug } from '@/utils/alienRoster';
import type { AdventureSave, FinaleBossSlug } from './types';
import { FINALE_LEVEL_ID_BY_SLUG, LEVELS, MAIN_LEVELS } from './data/levels';
import { levelChallengesOf, levelMaxStars } from './data/levelChallenges';
import { getBounty, LEGACY_BOUNTY_ID_MAP } from './data/bounties';
import { LEGACY_EVOLUTION_ID_MAP, normalizeLegacyEvolutionId } from './data/evolutions';
import { UPGRADES } from './data/upgrades';
import { getWeaponEvolution, isWeaponEvolutionId } from './data/weaponEvolutions';
import { createNewSave, highestClearedMainLevelId, pathsSeenBeforeSecrets, reconcileUnlocks } from './progress';
import type { CauldronWagerTier } from './data/relief';
import { getArmoryWeapon, resolveLegacyWeapon } from './data/armory';
import { MAX_TUNING_TIER, MAX_WEAPON_LEVEL, TUNING_COSTS, weaponStatLines } from './data/weaponStats';
import { HISTORY_LIMIT, sanitizeBattleRecord, trimReplays, withBattle, withBattleFeedback, type BattleRecord } from './history';
import type { FunRating, FunTag } from '@/analytics/fightEvent';

const KEY = 'adventure_v2_save';
/** Kept apart from the save: it grows with every fight, and the save is rewritten on every change */
const HISTORY_KEY = 'adventure_v2_history';
/** A stored save that could not be loaded (or came from a newer schema version) is copied here before anything overwrites it. */
const BACKUP_KEY = 'adventure_v2_save_unreadable';
/** Snapshot of the previous save taken right before a Save Backup Code restore overwrites `KEY`. */
const IMPORT_BACKUP_KEY = 'adventure_v2_save_pre_import';

export const ADVENTURE_SAVE_KEY = KEY;
export const ADVENTURE_BACKUP_KEY = BACKUP_KEY;
export const ADVENTURE_IMPORT_BACKUP_KEY = IMPORT_BACKUP_KEY;

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * Lay a stored value over its default. Objects merge key by key, so fields
 * added after a save was written get their defaults and keys this version does
 * not know are kept. A stored value of the wrong kind (not a list where a list
 * is expected, not an object where an object is) falls back to the default.
 */
const withDefaults = (defaults: unknown, stored: unknown): unknown => {
  if (stored === undefined) return defaults;
  if (Array.isArray(defaults)) return Array.isArray(stored) ? stored : defaults;
  if (isRecord(defaults)) {
    if (!isRecord(stored)) return defaults;
    const out: Record<string, unknown> = { ...defaults, ...stored };
    for (const k of Object.keys(defaults)) out[k] = withDefaults(defaults[k], stored[k]);
    return out;
  }
  if (typeof defaults === 'number') {
    return typeof stored === 'number' && Number.isFinite(stored) ? stored : defaults;
  }
  if (typeof defaults === 'boolean') {
    return typeof stored === 'boolean' ? stored : defaults;
  }
  if (typeof defaults === 'string') {
    return typeof stored === 'string' ? stored : defaults;
  }
  return stored;
};

const normalizeEvoId = normalizeLegacyEvolutionId;

/** Obsolete synergy-UI, skill-tree, scaling-passive, or legacy draft keys stripped cleanly on save hydration. */
const LEGACY_SYNERGY_KEYS = [
  'synergyFilter',
  'activeSynergies',
  'equippedSynergies',
  'synergyHighlights',
  'synergyLoadouts',
  'skillNodes',
  'activeScalingPassives',
] as const;

const resolveWeaponId = (id: string): { id: string; tier: number } | null =>
  getArmoryWeapon(id) ? { id, tier: 0 } : resolveLegacyWeapon(id);

/** Some id in this list or record's keys names a weapon that was merged or removed. */
const hasLegacyWeapon = (ids: unknown): boolean => {
  const list = Array.isArray(ids) ? ids : isRecord(ids) ? Object.keys(ids) : [];
  return list.some(id => typeof id === 'string' && resolveWeaponId(id)?.id !== id);
};

/** True when a legacy list holds old pair evolution IDs (which lack the `<weaponId>:<slug>` separator). */
const hasLegacyPairEvo = (ids: unknown): boolean =>
  Array.isArray(ids) && ids.some(id => typeof id === 'string' && id.length > 0 && !id.includes(':'));

/** True when saved evolution fields hold a legacy/alias slug or an obsolete synergy key. */
const hasLegacyEvolutionOrSynergyData = (stored: Record<string, unknown>): boolean => {
  if (LEGACY_SYNERGY_KEYS.some(k => k in stored)) return true;
  if (
    Array.isArray(stored.unlockedWeaponEvolutions) &&
    stored.unlockedWeaponEvolutions.some(
      id =>
        typeof id === 'string' &&
        (Object.prototype.hasOwnProperty.call(LEGACY_EVOLUTION_ID_MAP, id) || !isWeaponEvolutionId(id))
    )
  ) {
    return true;
  }
  if (isRecord(stored.equippedEvolutions)) {
    for (const [wId, evoId] of Object.entries(stored.equippedEvolutions)) {
      if (typeof evoId !== 'string') return true;
      if (Object.prototype.hasOwnProperty.call(LEGACY_EVOLUTION_ID_MAP, evoId)) return true;
      const def = getWeaponEvolution(evoId);
      if (!def || def.weaponId !== wId) return true;
    }
  }
  return false;
};

/** Valid Workshop tuning keys for an Armory weapon (empty when weapon has no tunable stats). */
const validTuningKeysFor = (weaponId: string): Set<string> => {
  const w = getArmoryWeapon(weaponId);
  if (!w) return new Set();
  return new Set(weaponStatLines(w, { level: 1, tuning: {} }).filter(l => l.tunable).map(l => l.key));
};

/** True when `weaponTuning` contains a stat key that was removed, invalid/out-of-range tier, or unowned weapon. */
const hasRemovedWeaponTuning = (raw: unknown, rawArmory?: unknown): boolean => {
  if (!isRecord(raw)) return false;
  const ownedSet = Array.isArray(rawArmory)
    ? new Set(
        rawArmory
          .filter((id): id is string => typeof id === 'string')
          .map(id => resolveWeaponId(id)?.id ?? id)
      )
    : null;
  for (const [wId, statMap] of Object.entries(raw)) {
    if (!isRecord(statMap)) return true;
    const resolved = resolveWeaponId(wId)?.id ?? wId;
    if (ownedSet && !ownedSet.has(resolved)) return true;
    const validKeys = validTuningKeysFor(resolved);
    for (const [statKey, tier] of Object.entries(statMap)) {
      if (
        !validKeys.has(statKey) ||
        typeof tier !== 'number' ||
        !Number.isFinite(tier) ||
        tier <= 0 ||
        tier > MAX_TUNING_TIER ||
        Math.floor(tier) !== tier
      ) {
        return true;
      }
    }
  }
  return false;
};

/** True when any saved roster field still holds a retired fighter name (`Badger` / `Pelican`). */
const hasLegacyFighterData = (stored: Record<string, unknown>): boolean => {
  if (isLegacyFighterName(stored.selectedFighter)) return true;
  if (Array.isArray(stored.unlockedFighters) && stored.unlockedFighters.some(isLegacyFighterName)) return true;
  if (isRecord(stored.claimedMapKeys) && Object.values(stored.claimedMapKeys).some(isLegacyFighterName)) return true;
  if (isRecord(stored.bountyStats) && isRecord(stored.bountyStats.fighterWins)) {
    if (Object.keys(stored.bountyStats.fighterWins).some(isLegacyFighterName)) return true;
  }
  if (
    Array.isArray(stored.seenCoachMarks) &&
    stored.seenCoachMarks.some(
      k => typeof k === 'string' && k.startsWith('passives_') && isLegacyFighterName(k.slice('passives_'.length))
    )
  ) {
    return true;
  }
  return false;
};

/** True when a pre-fork save has `defeatedFinaleBosses` entries not yet backfilled into forked node stars. */
const hasUnmigratedFinaleBosses = (stored: Record<string, unknown>): boolean => {
  if (!Array.isArray(stored.defeatedFinaleBosses) || stored.defeatedFinaleBosses.length === 0) return false;
  const stars = isRecord(stored.stars) ? stored.stars : {};
  for (const slug of stored.defeatedFinaleBosses) {
    if (typeof slug === 'string' && isFinaleBossSlug(slug)) {
      const forkId = FINALE_LEVEL_ID_BY_SLUG[slug];
      if (typeof stars[forkId] !== 'number' || (stars[forkId] as number) < 1) return true;
    }
  }
  return false;
};

/**
 * A stored save in an older shape: fighter levels, single charm, removed
 * `tarot_deck` upgrade or legacy modifier keys, merged weapon ids, Workshop
 * weapon levels or removed tuning keys, legacy `charm_belt` tiers 2-3, legacy
 * completed bounty ids, legacy fighter names (`Badger`/`Pelican`), or
 * unmigrated legacy pair/alias evolution, synergy, or pre-fork finale data.
 */
const needsMigration = (stored: Record<string, unknown>): boolean =>
  (isRecord(stored.fighterLevels) && Object.keys(stored.fighterLevels).length > 0) ||
  (stored.charm !== undefined && stored.charm !== null) ||
  'unlockedArcana' in stored ||
  'activeArcana' in stored ||
  'equippedArcana' in stored ||
  (isRecord(stored.upgrades) && typeof stored.upgrades.tarot_deck === 'number' && stored.upgrades.tarot_deck > 0) ||
  hasLegacyWeapon(stored.armory) ||
  hasLegacyWeapon(stored.charms) ||
  hasLegacyWeapon(stored.weaponTuning) ||
  (isRecord(stored.weaponUpgrades) && Object.keys(stored.weaponUpgrades).length > 0) ||
  hasRemovedWeaponTuning(stored.weaponTuning, stored.armory) ||
  (isRecord(stored.upgrades) && typeof stored.upgrades.charm_belt === 'number' && stored.upgrades.charm_belt > 1) ||
  (Array.isArray(stored.completedBounties) &&
    stored.completedBounties.some(
      id =>
        typeof id === 'string' &&
        (Object.prototype.hasOwnProperty.call(LEGACY_BOUNTY_ID_MAP, id) || !getBounty(id))
    )) ||
  hasLegacyFighterData(stored) ||
  hasLegacyEvolutionOrSynergyData(stored) ||
  hasUnmigratedFinaleBosses(stored) ||
  (!stored.legacyEvoMigrated &&
    (hasLegacyPairEvo(stored.unlockedEvolutions) || hasLegacyPairEvo(stored.discoveredEvolutions)));

const preserveRawBackup = (raw: string, why: unknown): void => {
  console.warn('Adventure save requires fallback; preserving raw backup.', why);
  try {
    if (storage.getString(BACKUP_KEY) === undefined) storage.set(BACKUP_KEY, raw);
  } catch (e) {
    console.warn('Could not back up the adventure save.', e);
  }
};

const keepUnreadable = (raw: string, why: unknown): void => {
  console.warn('Adventure save could not be loaded; starting a new one.', why);
  try {
    if (storage.getString(BACKUP_KEY) === undefined) storage.set(BACKUP_KEY, raw);
  } catch (e) {
    console.warn('Could not back up the unreadable adventure save.', e);
  }
};

const sanitizeConsecutiveLosses = (raw: unknown): Record<string, number> => {
  if (!isRecord(raw)) return {};
  const out: Record<string, number> = {};
  for (const [levelId, val] of Object.entries(raw)) {
    if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
      out[levelId] = Math.floor(val);
    }
  }
  return out;
};

const sanitizeCauldronWager = (raw: unknown): CauldronWagerTier =>
  raw === 1 || raw === 2 ? raw : 0;

const sanitizeBestFoeHpPct = (raw: unknown): Record<string, number> => {
  if (!isRecord(raw)) return {};
  const out: Record<string, number> = {};
  for (const [levelId, val] of Object.entries(raw)) {
    if (typeof val === 'number' && Number.isFinite(val) && val >= 0 && val <= 1) {
      out[levelId] = val;
    }
  }
  return out;
};

const sanitizeStringRecord = (raw: unknown, mapVal?: (v: string) => string): Record<string, string> => {
  if (!isRecord(raw)) return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (typeof k === 'string' && k.length > 0 && typeof v === 'string' && v.length > 0) {
      out[k] = mapVal ? mapVal(v) : v;
    }
  }
  return out;
};

const sanitizeStringList = (raw: unknown, mapItem?: (v: string) => string): string[] => {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item === 'string' && item.length > 0) {
      const normalized = mapItem ? mapItem(item) : item;
      if (!out.includes(normalized)) out.push(normalized);
    }
  }
  return out;
};

const sanitizeEquippedEvolutions = (raw: unknown): Record<string, string> => {
  const clean = sanitizeStringRecord(raw, normalizeEvoId);
  const out: Record<string, string> = {};
  for (const [weaponId, evoId] of Object.entries(clean)) {
    const def = getWeaponEvolution(evoId);
    if (def && def.weaponId === weaponId) {
      out[weaponId] = evoId;
    }
  }
  return out;
};

const sanitizeValidEvolutionList = (raw: unknown): string[] =>
  sanitizeStringList(raw, normalizeEvoId).filter(isWeaponEvolutionId);

const sanitizeValidCosmeticList = (raw: unknown): WardrobeAssetKey[] =>
  sanitizeStringList(raw).filter(isValidWardrobeAssetKey);

/**
 * Prune dead/removed Workshop tuning keys (refunding their exact coin cost) and
 * strip tuning for unowned weapons (without printing free refund coins), clamping
 * every remaining tier to an integer in `1..MAX_TUNING_TIER`.
 */
const pruneRemovedWeaponTuning = (
  raw: unknown,
  ownedArmory?: ReadonlySet<string>
): { weaponTuning: Record<string, Record<string, number>>; refundCoins: number } => {
  if (!isRecord(raw)) return { weaponTuning: {}, refundCoins: 0 };
  const weaponTuning: Record<string, Record<string, number>> = {};
  let refundCoins = 0;
  for (const [weaponId, statMap] of Object.entries(raw)) {
    if (!isRecord(statMap)) continue;
    if (ownedArmory && !ownedArmory.has(weaponId)) continue;
    const validKeys = validTuningKeysFor(weaponId);
    const kept: Record<string, number> = {};
    for (const [statKey, val] of Object.entries(statMap)) {
      if (typeof val !== 'number' || !Number.isFinite(val) || val <= 0) continue;
      const tier = Math.min(MAX_TUNING_TIER, Math.floor(val));
      if (tier <= 0) continue;
      if (validKeys.has(statKey)) {
        kept[statKey] = tier;
      } else {
        refundCoins += TUNING_COSTS.slice(0, tier).reduce((a, b) => a + b, 0);
      }
    }
    if (Object.keys(kept).length > 0) weaponTuning[weaponId] = kept;
  }
  return { weaponTuning, refundCoins };
};

const UPGRADE_MAX_TIER: Readonly<Record<string, number>> = Object.fromEntries(
  UPGRADES.map(u => [u.id, u.costs.length])
);

const sanitizeNonNegInt = (v: unknown): number =>
  typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;

const LEVEL_MAX_STARS_MAP: Readonly<Record<string, number>> = Object.fromEntries(
  LEVELS.map(l => [l.id, levelMaxStars(l)])
);

const LEVEL_CHALLENGE_IDS_MAP: Readonly<Record<string, ReadonlySet<string>>> = Object.fromEntries(
  LEVELS.map(l => [l.id, new Set(levelChallengesOf(l).map(c => c.id))])
);

const LEVEL_TOGGLE_IDS_MAP: Readonly<Record<string, ReadonlySet<string>>> = Object.fromEntries(
  LEVELS.map(l => [l.id, new Set(levelChallengesOf(l).filter(c => c.mode === 'toggle').map(c => c.id))])
);

const sanitizeStarsRecord = (raw: unknown): Record<string, number> => {
  if (!isRecord(raw)) return {};
  const out: Record<string, number> = {};
  for (const [levelId, val] of Object.entries(raw)) {
    if (typeof val === 'number' && Number.isFinite(val) && val >= 0) {
      const cap = LEVEL_MAX_STARS_MAP[levelId] ?? 25;
      const clamped = Math.min(cap, Math.floor(val));
      if (clamped > 0) out[levelId] = clamped;
    }
  }
  return out;
};

const sanitizeChallengeMap = (
  raw: unknown,
  allowedByLevel: Readonly<Record<string, ReadonlySet<string>>>
): Record<string, string[]> => {
  if (!isRecord(raw)) return {};
  const out: Record<string, string[]> = {};
  for (const [levelId, val] of Object.entries(raw)) {
    if (!Array.isArray(val)) continue;
    const allowed = allowedByLevel[levelId];
    const kept: string[] = [];
    for (const item of val) {
      if (typeof item === 'string' && item.length > 0 && (!allowed || allowed.has(item)) && !kept.includes(item)) {
        kept.push(item);
      }
    }
    if (kept.length > 0) out[levelId] = kept;
  }
  return out;
};

const sanitizeNonNegIntRecord = (raw: unknown, maxVal?: number): Record<string, number> => {
  if (!isRecord(raw)) return {};
  const out: Record<string, number> = {};
  for (const [k, val] of Object.entries(raw)) {
    if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
      const floored = Math.floor(val);
      if (floored > 0) out[k] = maxVal !== undefined ? Math.min(maxVal, floored) : floored;
    }
  }
  return out;
};

const sanitizeUpgradesRecord = (raw: unknown): Record<string, number> => {
  if (!isRecord(raw)) return {};
  const out: Record<string, number> = {};
  for (const [id, val] of Object.entries(raw)) {
    if (!Object.prototype.hasOwnProperty.call(UPGRADE_MAX_TIER, id)) continue;
    if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
      const tier = Math.min(UPGRADE_MAX_TIER[id], Math.floor(val));
      if (tier > 0) out[id] = tier;
    }
  }
  return out;
};

const sanitizeBountyProgress = (raw: unknown): Record<string, number> => {
  if (!isRecord(raw)) return {};
  const out: Record<string, number> = {};
  for (const [bId, val] of Object.entries(raw)) {
    if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
      out[bId] = val;
    }
  }
  return out;
};

/**
 * Hydrate and reconcile a parsed AdventureSave object (supports version 1 and
 * best-effort forward-compatible hydration for future `version > 1` shapes).
 * Returns `null` if the input is not a supported save record.
 */
export const hydrateAdventureSave = (parsed: unknown): AdventureSave | null => {
  if (!isRecord(parsed)) return null;
  const ver = parsed.version;
  if (typeof ver !== 'number' || !Number.isFinite(ver) || ver < 1) return null;
  const normalized: Record<string, unknown> = ver === 1 ? { ...parsed } : { ...parsed, version: 1 };
  // Drop obsolete legacy synergy UI/draft keys before hydration
  for (const key of LEGACY_SYNERGY_KEYS) delete normalized[key];
  // For forward-compatible `version > 1` saves, a future schema may unlock fighters via new fields
  // unknown to v1: preserve a valid canonical `selectedFighter` in-memory during downgrade hydration.
  if (ver > 1 && typeof normalized.selectedFighter === 'string' && normalized.selectedFighter.length > 0) {
    const baseUnlocked = Array.isArray(normalized.unlockedFighters)
      ? normalized.unlockedFighters.filter((x): x is string => typeof x === 'string' && x.length > 0)
      : [...createNewSave().unlockedFighters];
    if (!baseUnlocked.includes(normalized.selectedFighter)) {
      normalized.unlockedFighters = [...baseUnlocked, normalized.selectedFighter];
    }
  }
  // Pre-sanitize core numeric & list fields so corrupted entries never poison reconcileUnlocks
  if ('stars' in normalized) normalized.stars = sanitizeStarsRecord(normalized.stars);
  if ('clearedLevels' in normalized) normalized.clearedLevels = sanitizeStringList(normalized.clearedLevels);
  if ('completedChallenges' in normalized) {
    normalized.completedChallenges = sanitizeChallengeMap(normalized.completedChallenges, LEVEL_CHALLENGE_IDS_MAP);
  }
  if ('activeChallengeToggles' in normalized) {
    normalized.activeChallengeToggles = sanitizeChallengeMap(normalized.activeChallengeToggles, LEVEL_TOGGLE_IDS_MAP);
  }
  if ('plays' in normalized) normalized.plays = sanitizeNonNegIntRecord(normalized.plays);
  if ('coins' in normalized) normalized.coins = sanitizeNonNegInt(normalized.coins);
  if ('lifetimeCoins' in normalized) normalized.lifetimeCoins = sanitizeNonNegInt(normalized.lifetimeCoins);
  if ('legacyWeaponTiers' in normalized) {
    normalized.legacyWeaponTiers = sanitizeNonNegIntRecord(normalized.legacyWeaponTiers, MAX_WEAPON_LEVEL - 1);
  }
  if ('armory' in normalized) normalized.armory = sanitizeStringList(normalized.armory);
  if ('charms' in normalized) normalized.charms = sanitizeStringList(normalized.charms);
  if ('seenMechanics' in normalized) normalized.seenMechanics = sanitizeStringList(normalized.seenMechanics);
  if ('seenCoachMarks' in normalized) normalized.seenCoachMarks = sanitizeStringList(normalized.seenCoachMarks);
  if ('revealedPaths' in normalized) normalized.revealedPaths = sanitizeStringList(normalized.revealedPaths);
  if ('equippedEvolutions' in normalized) {
    normalized.equippedEvolutions = sanitizeStringRecord(normalized.equippedEvolutions, normalizeEvoId);
  }
  if ('unlockedWeaponEvolutions' in normalized) {
    normalized.unlockedWeaponEvolutions = sanitizeStringList(normalized.unlockedWeaponEvolutions, normalizeEvoId);
  }
  if ('unlockedCosmetics' in normalized) {
    normalized.unlockedCosmetics = sanitizeStringList(normalized.unlockedCosmetics);
  }
  if ('unlockedEvolutions' in normalized) {
    normalized.unlockedEvolutions = sanitizeStringList(normalized.unlockedEvolutions);
  }
  if ('discoveredEvolutions' in normalized) {
    normalized.discoveredEvolutions = sanitizeStringList(normalized.discoveredEvolutions, normalizeEvoId);
  }
  if ('completedBounties' in normalized) {
    normalized.completedBounties = sanitizeStringList(normalized.completedBounties);
  }
  // reconcileUnlocks also migrates older shapes (fighter levels, removed tarot_deck,
  // & charm_belt refunded, single charm into slots, merged weapon ids, veteran evolution goodwill credit)
  let save = reconcileUnlocks(withDefaults(createNewSave(), normalized) as AdventureSave);
  if (!Array.isArray(parsed.revealedPaths)) save = { ...save, revealedPaths: pathsSeenBeforeSecrets(save) };
  // Legacy saves without `lastSeenMapLevelId` treat already-cleared stages as seen so they don't replay past history
  const hasExplicitSeenWatermark = Object.prototype.hasOwnProperty.call(parsed, 'lastSeenMapLevelId');
  const rawSeenId = hasExplicitSeenWatermark ? parsed.lastSeenMapLevelId : undefined;
  const resolvedLastSeenMapLevelId: string | null = !hasExplicitSeenWatermark
    ? highestClearedMainLevelId(save)
    : typeof rawSeenId === 'string' && MAIN_LEVELS.some(l => l.id === rawSeenId)
      ? rawSeenId
      : null;
  // Prune any Workshop tuning keys removed in weapon reworks (and unowned weapons) and refund removed-key coins
  const { weaponTuning, refundCoins } = pruneRemovedWeaponTuning(save.weaponTuning, new Set(save.armory));
  // Sanitize persisted numeric, evolution, bounty, and relief/wager fields defensively
  const rawStats = save.bountyStats;
  const cleanFighterWins: Partial<Record<CharacterName, number>> = {};
  for (const [f, wins] of Object.entries(rawStats?.fighterWins ?? {})) {
    const cleanWins = sanitizeNonNegInt(wins);
    if (cleanWins > 0) cleanFighterWins[f as CharacterName] = cleanWins;
  }
  save = {
    ...save,
    coins: sanitizeNonNegInt(save.coins) + refundCoins,
    lifetimeCoins: sanitizeNonNegInt(save.lifetimeCoins),
    stars: sanitizeStarsRecord(save.stars),
    clearedLevels: sanitizeStringList(save.clearedLevels),
    completedChallenges: sanitizeChallengeMap(save.completedChallenges, LEVEL_CHALLENGE_IDS_MAP),
    activeChallengeToggles: sanitizeChallengeMap(save.activeChallengeToggles, LEVEL_TOGGLE_IDS_MAP),
    plays: sanitizeNonNegIntRecord(save.plays),
    upgrades: sanitizeUpgradesRecord(save.upgrades),
    legacyWeaponTiers: sanitizeNonNegIntRecord(save.legacyWeaponTiers, MAX_WEAPON_LEVEL - 1),
    weaponTuning,
    equippedEvolutions: sanitizeEquippedEvolutions(save.equippedEvolutions),
    unlockedWeaponEvolutions: sanitizeValidEvolutionList(save.unlockedWeaponEvolutions),
    unlockedCosmetics: sanitizeValidCosmeticList(save.unlockedCosmetics),
    discoveredEvolutions: sanitizeValidEvolutionList(save.discoveredEvolutions),
    bountyProgress: sanitizeBountyProgress(save.bountyProgress),
    bountyStats: {
      totalSets: sanitizeNonNegInt(rawStats?.totalSets),
      rainbowSets: sanitizeNonNegInt(rawStats?.rainbowSets),
      purityChains: sanitizeNonNegInt(rawStats?.purityChains),
      threeStepPurities: sanitizeNonNegInt(rawStats?.threeStepPurities),
      flawlessTimedWins: sanitizeNonNegInt(rawStats?.flawlessTimedWins),
      maxOverkill: sanitizeNonNegInt(rawStats?.maxOverkill),
      evolutionsForged: sanitizeNonNegInt(rawStats?.evolutionsForged),
      destructiveFights: sanitizeNonNegInt(rawStats?.destructiveFights),
      trapsDefused: sanitizeNonNegInt(rawStats?.trapsDefused),
      biggestHit: sanitizeNonNegInt(rawStats?.biggestHit),
      parriesLanded: sanitizeNonNegInt(rawStats?.parriesLanded),
      fighterWins: cleanFighterWins,
    },
    legacyEvoMigrated: Boolean(save.legacyEvoMigrated),
    consecutiveLosses: sanitizeConsecutiveLosses(save.consecutiveLosses),
    hiddenPurse: sanitizeNonNegInt(save.hiddenPurse),
    cauldronWager: sanitizeCauldronWager(save.cauldronWager),
    tailwindActive: Boolean(save.tailwindActive),
    bestFoeHpPct: sanitizeBestFoeHpPct(save.bestFoeHpPct),
    endingSeen: Boolean(save.endingSeen),
    lastSeenMapLevelId: resolvedLastSeenMapLevelId,
    defeatedFinaleBosses: Array.isArray(save.defeatedFinaleBosses)
      ? [...new Set(save.defeatedFinaleBosses.filter((x): x is FinaleBossSlug => typeof x === 'string' && isFinaleBossSlug(x)))]
      : [],
  };
  return save;
};

export const loadAdventureSave = (): AdventureSave => {
  let raw: string | undefined;
  try {
    raw = storage.getString(KEY);
  } catch (e) {
    console.warn('Adventure save storage is unavailable; progress will not persist.', e);
    return createNewSave();
  }
  if (!raw) return createNewSave();
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) throw new Error(`unsupported save payload ${typeof parsed}`);
    const ver = parsed.version;
    if (typeof ver === 'number' && Number.isFinite(ver) && ver > 1) {
      // Forward-compatible downgrade guard: keep the untouched newer save in BACKUP_KEY
      // and hydrate best-effort in memory WITHOUT overwriting KEY automatically.
      preserveRawBackup(raw, `newer save version ${ver}`);
      const hydrated = hydrateAdventureSave(parsed);
      if (hydrated) return hydrated;
      throw new Error(`could not hydrate future save version ${ver}`);
    }
    if (ver !== 1) throw new Error(`unsupported save version ${String(ver)}`);
    const save = hydrateAdventureSave(parsed);
    if (!save) throw new Error('could not hydrate adventure save');
    // Store a migrated save right away so a refund or veteran credit can never fire twice
    if (needsMigration(parsed)) writeAdventureSave(save);
    return save;
  } catch (e) {
    keepUnreadable(raw, e);
    return createNewSave();
  }
};

export const writeAdventureSave = (save: AdventureSave): void => {
  try {
    storage.set(KEY, JSON.stringify(save));
  } catch {
    // storage unavailable (private mode etc.) — progress lives in memory only
  }
};

/** Snapshot the existing raw Adventure save before a Save Backup Code import overwrites it. */
export const backupAdventureSaveBeforeOverwrite = (): void => {
  try {
    const raw = storage.getString(KEY);
    if (raw) storage.set(IMPORT_BACKUP_KEY, raw);
  } catch {
    // non-fatal
  }
};

/**
 * Transactional cross-mode helper for merging newly triggered Per-Weapon
 * Evolution IDs (e.g. ignited during Starfall Summit climbs) into Adventure's
 * `discoveredEvolutions` Field Guide set without clobbering concurrent
 * Adventure fields or downgrading a future `version > 1` save.
 */
export const mergeDiscoveredEvolutions = (ids: readonly string[]): AdventureSave | null => {
  const unique = [...new Set(ids.filter((id): id is string => typeof id === 'string' && id.length > 0))];
  if (unique.length === 0) return null;
  try {
    const raw = storage.getString(KEY);
    if (raw) {
      let parsed: unknown;
      try {
        parsed = JSON.parse(raw);
      } catch {
        // Never overwrite an unreadable save from a cross-mode sync
        preserveRawBackup(raw, 'unparseable save during evolution sync');
        return null;
      }
      if (!isRecord(parsed)) return null;
      const ver = parsed.version;
      if (typeof ver === 'number' && Number.isFinite(ver) && ver > 1) {
        // Preserve untouched raw backup and merge ONLY `discoveredEvolutions` in-place
        // so future schema fields and `version` are never downgraded or lost.
        preserveRawBackup(raw, `future save version ${ver} during evolution sync`);
        const existing = Array.isArray(parsed.discoveredEvolutions)
          ? parsed.discoveredEvolutions.filter((x): x is string => typeof x === 'string')
          : [];
        const validUnique = [...new Set(unique.map(normalizeEvoId).filter(isWeaponEvolutionId))];
        const added = validUnique.filter(id => !existing.includes(id));
        if (added.length > 0) {
          storage.set(KEY, JSON.stringify({ ...parsed, discoveredEvolutions: [...existing, ...added] }));
        }
        return hydrateAdventureSave({ ...parsed, discoveredEvolutions: [...existing, ...added] });
      }
    }
    const adv = loadAdventureSave();
    const validUnique = [...new Set(unique.map(normalizeEvoId).filter(isWeaponEvolutionId))];
    const added = validUnique.filter(id => !adv.discoveredEvolutions.includes(id));
    if (added.length === 0) return adv;
    const next: AdventureSave = {
      ...adv,
      discoveredEvolutions: [...adv.discoveredEvolutions, ...added],
    };
    writeAdventureSave(next);
    return next;
  } catch {
    return null;
  }
};

/** Every battle fought, oldest first (the most recent HISTORY_LIMIT). Entries that cannot be read are dropped. */
export const loadBattleHistory = (): BattleRecord[] => {
  try {
    const raw = storage.getString(HISTORY_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.map(sanitizeBattleRecord).filter((b): b is BattleRecord => b !== null).slice(-HISTORY_LIMIT)
      : [];
  } catch (e) {
    console.warn('Battle history could not be loaded; starting a new one.', e);
    return [];
  }
};

const writeHistoryList = (next: BattleRecord[]): BattleRecord[] => {
  try {
    storage.set(HISTORY_KEY, JSON.stringify(next));
  } catch {
    // Tight storage quota (e.g. web localStorage): shed older full logs before dropping entries
    for (const keep of [10, 0]) {
      try {
        const trimmed = trimReplays(next, keep);
        storage.set(HISTORY_KEY, JSON.stringify(trimmed));
        return trimmed;
      } catch {
        // try keeping even fewer replays
      }
    }
  }
  return next;
};

/** Add a battle to the stored history; returns the new list. */
export const recordBattle = (history: readonly BattleRecord[], record: BattleRecord): BattleRecord[] =>
  writeHistoryList(withBattle(history, record));

const removeStoredKey = (key: string): boolean => {
  try {
    const s = storage as { remove?: (k: string) => unknown; delete?: (k: string) => unknown };
    if (typeof s.remove === 'function') {
      s.remove(key);
      return true;
    }
    if (typeof s.delete === 'function') {
      s.delete(key);
      return true;
    }
  } catch {
    // ignore storage errors
  }
  return false;
};

/** Wipe all Adventure Mode progress & battle history so the player starts completely fresh. */
export const resetAdventureSave = (): AdventureSave => {
  const fresh = createNewSave();
  if (!removeStoredKey(KEY)) writeAdventureSave(fresh);
  if (!removeStoredKey(HISTORY_KEY)) writeHistoryList([]);
  removeStoredKey(BACKUP_KEY);
  return fresh;
};

/** Persist updates to a battle's fun rating & tags inside the stored history list. */
export const saveBattleFeedback = (
  history: readonly BattleRecord[],
  match: { fightId?: string; at: number; levelId: string },
  feedback: { funRating: FunRating | null; funTags: FunTag[] }
): BattleRecord[] => writeHistoryList(withBattleFeedback(history, match, feedback));
