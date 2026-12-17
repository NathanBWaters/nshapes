/** Storage wrapper for the adventure save (MMKV). Keep I/O out of progress.ts. */
import type { CharacterName } from '@/types';
import { storage } from '@/utils/storage';
import { isLegacyFighterName, migrateCharacterName } from '@/utils/fighterMigration';
import { CANONICAL_FIGHTER_SET } from '@/utils/fighterRoster';
import { isValidWardrobeAssetKey, type WardrobeAssetKey } from '@/rig/cosmeticUnlocks';
import { isFinaleBossSlug } from '@/utils/alienRoster';
import type { AdventureSave, AppliedWeaponSwap, BountyStats, FinaleBossSlug, SummitBlueprint, SwapSlotKind } from './types';
import { FINALE_LEVEL_ID_BY_SLUG, LEVELS } from './data/levels';
import { levelChallengesOf, levelMaxStars } from './data/levelChallenges';
import { getBounty, LEGACY_BOUNTY_ID_MAP } from './data/bounties';
import { LEGACY_EVOLUTION_ID_MAP, normalizeLegacyEvolutionId } from './data/evolutions';
import { UPGRADES } from './data/upgrades';
import { getWeaponEvolution, isWeaponEvolutionId } from './data/weaponEvolutions';
import { createNewSave, pathsSeenBeforeSecrets, reconcileUnlocks, upsertSummitBlueprint } from './progress';
import { MAX_SUMMIT_BLUEPRINTS, isSwapLensId } from './swaps/catalog';
import { getArmoryWeapon, resolveLegacyWeapon } from './data/armory';
import { MAX_TUNING_TIER, MAX_WEAPON_LEVEL, TUNING_COSTS, weaponStatLines } from './data/weaponStats';
import { HISTORY_LIMIT, sanitizeBattleRecord, trimReplays, withBattle, withBattleFeedback, type BattleRecord } from './history';
import type { FunRating, FunTag } from '@/analytics/fightEvent';

const KEY = 'adventure_v2_save';
const HISTORY_KEY = 'adventure_v2_history';
const BACKUP_KEY = 'adventure_v2_save_unreadable';
const IMPORT_BACKUP_KEY = 'adventure_v2_save_pre_import';
const HISTORY_IMPORT_BACKUP_KEY = 'adventure_v2_history_pre_import';
export const ADVENTURE_SAVE_KEY = KEY;
export const ADVENTURE_HISTORY_KEY = HISTORY_KEY;
export const ADVENTURE_BACKUP_KEY = BACKUP_KEY;
export const ADVENTURE_IMPORT_BACKUP_KEY = IMPORT_BACKUP_KEY;
export const ADVENTURE_HISTORY_IMPORT_BACKUP_KEY = HISTORY_IMPORT_BACKUP_KEY;

let lastSaveStorageError: string | null = null;
const storageErrorListeners = new Set<(error: string | null) => void>();

const reportSaveStorageError = (context: string, err: unknown): void => {
  const detail = err instanceof Error ? err.message : String(err ?? 'storage error');
  lastSaveStorageError = `${context}: ${detail}`;
  console.warn(`[save] ${lastSaveStorageError}`, err);
  storageErrorListeners.forEach(fn => { try { fn(lastSaveStorageError); } catch { /* isolate listener */ } });
};

/** Latest storage write / quota failure recorded during save persistence (null when healthy). */
export const getLastSaveStorageError = (): string | null => lastSaveStorageError;

/** Clear the latest save storage error banner once acknowledged or after a successful write. */
export const clearLastSaveStorageError = (): void => {
  if (lastSaveStorageError === null) return;
  lastSaveStorageError = null;
  storageErrorListeners.forEach(fn => { try { fn(null); } catch { /* isolate listener */ } });
};

/** Subscribe to storage quota / write errors so Settings or HUD can surface a warning banner. */
export const subscribeSaveStorageError = (listener: (error: string | null) => void): (() => void) => {
  storageErrorListeners.add(listener);
  return () => { storageErrorListeners.delete(listener); };
};

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isPosFinite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0;
const sanitizeNonNegInt = (v: unknown): number => (isPosFinite(v) ? Math.floor(v) : 0);

const withDefaults = (defaults: unknown, stored: unknown): unknown => {
  if (stored === undefined) return defaults;
  if (Array.isArray(defaults)) return Array.isArray(stored) ? stored : defaults;
  if (isRecord(defaults)) {
    if (!isRecord(stored)) return defaults;
    const out: Record<string, unknown> = { ...defaults, ...stored };
    for (const k of Object.keys(defaults)) out[k] = withDefaults(defaults[k], stored[k]);
    return out;
  }
  if (typeof defaults === 'number') return typeof stored === 'number' && Number.isFinite(stored) ? stored : defaults;
  return typeof defaults === 'boolean' || typeof defaults === 'string'
    ? (typeof stored === typeof defaults ? stored : defaults)
    : stored;
};

const normalizeEvoId = normalizeLegacyEvolutionId;
const LEGACY_SYNERGY_KEYS = [
  'synergyFilter', 'activeSynergies', 'equippedSynergies', 'synergyHighlights',
  'synergyLoadouts', 'skillNodes', 'activeScalingPassives',
] as const;
const LEGACY_RETIRED_KEYS = ['cauldronWager'] as const;

const resolveWeaponId = (id: string) => (getArmoryWeapon(id) ? { id, tier: 0 } : resolveLegacyWeapon(id));
const hasLegacyWeapon = (ids: unknown): boolean =>
  (Array.isArray(ids) ? ids : isRecord(ids) ? Object.keys(ids) : []).some(
    id => typeof id === 'string' && resolveWeaponId(id)?.id !== id
  );
const hasLegacyPairEvo = (ids: unknown): boolean =>
  Array.isArray(ids) && ids.some(id => typeof id === 'string' && id.length > 0 && !id.includes(':'));

const hasLegacyEvolutionOrSynergyData = (stored: Record<string, unknown>): boolean => {
  if (LEGACY_SYNERGY_KEYS.some(k => k in stored)) return true;
  if (
    Array.isArray(stored.unlockedWeaponEvolutions) &&
    stored.unlockedWeaponEvolutions.some(
      id => typeof id === 'string' && (Object.prototype.hasOwnProperty.call(LEGACY_EVOLUTION_ID_MAP, id) || !isWeaponEvolutionId(id))
    )
  ) return true;
  if (isRecord(stored.equippedEvolutions)) {
    for (const [wId, evoId] of Object.entries(stored.equippedEvolutions)) {
      if (typeof evoId !== 'string' || Object.prototype.hasOwnProperty.call(LEGACY_EVOLUTION_ID_MAP, evoId)) return true;
      const def = getWeaponEvolution(evoId);
      if (!def || def.weaponId !== wId) return true;
    }
  }
  return false;
};

const validTuningKeysFor = (weaponId: string): Set<string> => {
  const w = getArmoryWeapon(weaponId);
  return w ? new Set(weaponStatLines(w, { level: 1, tuning: {} }).filter(l => l.tunable).map(l => l.key)) : new Set();
};

const hasRemovedWeaponTuning = (raw: unknown, rawArmory?: unknown): boolean => {
  if (!isRecord(raw)) return false;
  const ownedSet = Array.isArray(rawArmory)
    ? new Set(rawArmory.filter((id): id is string => typeof id === 'string').map(id => resolveWeaponId(id)?.id ?? id))
    : null;
  for (const [wId, statMap] of Object.entries(raw)) {
    if (!isRecord(statMap)) return true;
    const resolved = resolveWeaponId(wId)?.id ?? wId;
    if (ownedSet && !ownedSet.has(resolved)) return true;
    const validKeys = validTuningKeysFor(resolved);
    for (const [statKey, tier] of Object.entries(statMap)) {
      if (!validKeys.has(statKey) || !isPosFinite(tier) || tier > MAX_TUNING_TIER || Math.floor(tier) !== tier) return true;
    }
  }
  return false;
};

const hasLegacyFighterData = (stored: Record<string, unknown>): boolean =>
  isLegacyFighterName(stored.selectedFighter) ||
  (Array.isArray(stored.unlockedFighters) && stored.unlockedFighters.some(isLegacyFighterName)) ||
  (isRecord(stored.claimedMapKeys) && Object.values(stored.claimedMapKeys).some(isLegacyFighterName)) ||
  (isRecord(stored.bountyStats) && isRecord(stored.bountyStats.fighterWins) && Object.keys(stored.bountyStats.fighterWins).some(isLegacyFighterName)) ||
  (Array.isArray(stored.seenCoachMarks) && stored.seenCoachMarks.some(
    k => typeof k === 'string' && k.startsWith('passives_') && isLegacyFighterName(k.slice('passives_'.length))
  ));

const hasUnmigratedFinaleBosses = (stored: Record<string, unknown>): boolean => {
  if (!Array.isArray(stored.defeatedFinaleBosses) || stored.defeatedFinaleBosses.length === 0) return false;
  const stars = isRecord(stored.stars) ? stored.stars : {};
  const cleared = Array.isArray(stored.clearedLevels) ? stored.clearedLevels : [];
  return stored.defeatedFinaleBosses.some(slug => {
    if (typeof slug !== 'string' || !isFinaleBossSlug(slug)) return false;
    const forkId = FINALE_LEVEL_ID_BY_SLUG[slug];
    const val = stars[forkId];
    return (typeof val !== 'number' || val < 1) && !cleared.includes(forkId);
  });
};

const needsMigration = (stored: Record<string, unknown>): boolean =>
  (isRecord(stored.fighterLevels) && Object.keys(stored.fighterLevels).length > 0) ||
  (stored.charm !== undefined && stored.charm !== null) ||
  'unlockedArcana' in stored || 'activeArcana' in stored || 'equippedArcana' in stored ||
  LEGACY_RETIRED_KEYS.some(k => k in stored) ||
  (isRecord(stored.upgrades) && typeof stored.upgrades.tarot_deck === 'number' && stored.upgrades.tarot_deck > 0) ||
  (isRecord(stored.upgrades) && typeof stored.upgrades.second_wind === 'number' && stored.upgrades.second_wind > 0) ||
  hasLegacyWeapon(stored.armory) || hasLegacyWeapon(stored.charms) || hasLegacyWeapon(stored.weaponTuning) ||
  (isRecord(stored.weaponUpgrades) && Object.keys(stored.weaponUpgrades).length > 0) ||
  hasRemovedWeaponTuning(stored.weaponTuning, stored.armory) ||
  (isRecord(stored.upgrades) && typeof stored.upgrades.charm_belt === 'number' && stored.upgrades.charm_belt > 1) ||
  (Array.isArray(stored.completedBounties) && stored.completedBounties.some(
    id => typeof id === 'string' && (Object.prototype.hasOwnProperty.call(LEGACY_BOUNTY_ID_MAP, id) || !getBounty(id))
  )) ||
  hasLegacyFighterData(stored) || hasLegacyEvolutionOrSynergyData(stored) || hasUnmigratedFinaleBosses(stored) ||
  (!stored.legacyEvoMigrated && (hasLegacyPairEvo(stored.unlockedEvolutions) || hasLegacyPairEvo(stored.discoveredEvolutions)));

const writeBackupIfEmpty = (raw: string, warnMsg: string, backupFailMsg: string, why: unknown): void => {
  console.warn(warnMsg, why);
  try { if (storage.getString(BACKUP_KEY) === undefined) storage.set(BACKUP_KEY, raw); }
  catch (e) { console.warn(backupFailMsg, e); }
};
const preserveRawBackup = (raw: string, why: unknown) =>
  writeBackupIfEmpty(raw, 'Adventure save requires fallback; preserving raw backup.', 'Could not back up the adventure save.', why);
const keepUnreadable = (raw: string, why: unknown) =>
  writeBackupIfEmpty(raw, 'Adventure save could not be loaded; starting a new one.', 'Could not back up the unreadable adventure save.', why);

const filterRecord = <T>(raw: unknown, keep: (k: string, v: unknown) => T | undefined): Record<string, T> => {
  if (!isRecord(raw)) return {};
  const out: Record<string, T> = {};
  for (const [k, v] of Object.entries(raw)) {
    const mapped = keep(k, v);
    if (mapped !== undefined) out[k] = mapped;
  }
  return out;
};

const sanitizeStringRecord = (raw: unknown, mapVal?: (v: string) => string): Record<string, string> =>
  filterRecord(raw, (k, v) => (k && typeof v === 'string' && v ? (mapVal ? mapVal(v) : v) : undefined));

const sanitizeStringList = (raw: unknown, mapItem?: (v: string) => string): string[] => {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item === 'string' && item) {
      const normalized = mapItem ? mapItem(item) : item;
      if (!out.includes(normalized)) out.push(normalized);
    }
  }
  return out;
};

const sanitizeEquippedEvolutions = (raw: unknown): Record<string, string> =>
  filterRecord(sanitizeStringRecord(raw, normalizeEvoId), (weaponId, evoId) => {
    const def = typeof evoId === 'string' ? getWeaponEvolution(evoId) : undefined;
    return def && def.weaponId === weaponId ? (evoId as string) : undefined;
  });

const sanitizeValidEvolutionList = (raw: unknown): string[] => sanitizeStringList(raw, normalizeEvoId).filter(isWeaponEvolutionId);
const sanitizeValidCosmeticList = (raw: unknown): WardrobeAssetKey[] => sanitizeStringList(raw).filter(isValidWardrobeAssetKey);

const pruneRemovedWeaponTuning = (
  raw: unknown, ownedArmory?: ReadonlySet<string>
): { weaponTuning: Record<string, Record<string, number>>; refundCoins: number } => {
  if (!isRecord(raw)) return { weaponTuning: {}, refundCoins: 0 };
  const weaponTuning: Record<string, Record<string, number>> = {};
  let refundCoins = 0;
  for (const [weaponId, statMap] of Object.entries(raw)) {
    if (!isRecord(statMap) || (ownedArmory && !ownedArmory.has(weaponId))) continue;
    const validKeys = validTuningKeysFor(weaponId);
    const kept: Record<string, number> = {};
    for (const [statKey, val] of Object.entries(statMap)) {
      const tier = Math.min(MAX_TUNING_TIER, sanitizeNonNegInt(val));
      if (tier <= 0) continue;
      if (validKeys.has(statKey)) kept[statKey] = tier;
      else refundCoins += TUNING_COSTS.slice(0, tier).reduce((a, b) => a + b, 0);
    }
    if (Object.keys(kept).length > 0) weaponTuning[weaponId] = kept;
  }
  return { weaponTuning, refundCoins };
};

const UPGRADE_MAX_TIER: Readonly<Record<string, number>> = Object.fromEntries(UPGRADES.map(u => [u.id, u.costs.length]));
const LEVEL_MAX_STARS_MAP: Readonly<Record<string, number>> = Object.fromEntries(LEVELS.map(l => [l.id, levelMaxStars(l)]));
const LEVEL_CHALLENGE_IDS_MAP: Readonly<Record<string, ReadonlySet<string>>> = Object.fromEntries(
  LEVELS.map(l => [l.id, new Set(levelChallengesOf(l).map(c => c.id))])
);
const LEVEL_TOGGLE_IDS_MAP: Readonly<Record<string, ReadonlySet<string>>> = Object.fromEntries(
  LEVELS.map(l => [l.id, new Set(levelChallengesOf(l).filter(c => c.mode === 'toggle').map(c => c.id))])
);

const sanitizeStarsRecord = (raw: unknown): Record<string, number> =>
  filterRecord(raw, (id, v) => {
    if (!Object.prototype.hasOwnProperty.call(LEVEL_MAX_STARS_MAP, id)) return undefined;
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) return undefined;
    const clamped = Math.min(LEVEL_MAX_STARS_MAP[id], Math.floor(v));
    return clamped > 0 ? clamped : undefined;
  });

const sanitizeClearedLevels = (raw: unknown): string[] =>
  sanitizeStringList(raw).filter(id => Object.prototype.hasOwnProperty.call(LEVEL_MAX_STARS_MAP, id));

const sanitizeChallengeMap = (raw: unknown, allowedByLevel: Readonly<Record<string, ReadonlySet<string>>>): Record<string, string[]> =>
  filterRecord(raw, (id, v) => {
    if (!Array.isArray(v)) return undefined;
    if (!Object.prototype.hasOwnProperty.call(allowedByLevel, id)) return undefined;
    const allowed = allowedByLevel[id];
    const kept = sanitizeStringList(v).filter(item => allowed.has(item));
    return kept.length > 0 ? kept : undefined;
  });

const sanitizeNonNegIntRecord = (raw: unknown, maxVal?: number): Record<string, number> =>
  filterRecord(raw, (_k, v) => {
    const floored = sanitizeNonNegInt(v);
    return floored > 0 ? (maxVal !== undefined ? Math.min(maxVal, floored) : floored) : undefined;
  });

const sanitizeUpgradesRecord = (raw: unknown): Record<string, number> =>
  filterRecord(raw, (id, v) => {
    if (!Object.prototype.hasOwnProperty.call(UPGRADE_MAX_TIER, id)) return undefined;
    const tier = Math.min(UPGRADE_MAX_TIER[id], sanitizeNonNegInt(v));
    return tier > 0 ? tier : undefined;
  });

const PLAIN_LIST_FIELDS = [
  'clearedLevels', 'armory', 'charms', 'seenMechanics', 'seenCoachMarks',
  'revealedPaths', 'unlockedCosmetics', 'unlockedEvolutions', 'completedBounties',
] as const;
const EVO_LIST_FIELDS = ['unlockedWeaponEvolutions', 'discoveredEvolutions'] as const;
const BOUNTY_STAT_NUM_KEYS = [
  'totalSets', 'rainbowSets', 'purityChains', 'threeStepPurities', 'flawlessTimedWins',
  'maxOverkill', 'evolutionsForged', 'destructiveFights', 'trapsDefused', 'biggestHit', 'parriesLanded',
] as const;

const sanitizeCoreFields = (src: Record<string, unknown>, onlyPresent: boolean) => {
  const has = (k: string) => !onlyPresent || k in src;
  const cleanLegacyTiers = has('legacyWeaponTiers')
    ? sanitizeNonNegIntRecord(src.legacyWeaponTiers, MAX_WEAPON_LEVEL - 1)
    : {};
  return {
    ...(has('coins') ? { coins: sanitizeNonNegInt(src.coins) } : {}),
    ...(has('lifetimeCoins') ? { lifetimeCoins: sanitizeNonNegInt(src.lifetimeCoins) } : {}),
    ...(has('stars') ? { stars: sanitizeStarsRecord(src.stars) } : {}),
    ...(has('clearedLevels') ? { clearedLevels: sanitizeClearedLevels(src.clearedLevels) } : {}),
    ...(has('completedChallenges') ? { completedChallenges: sanitizeChallengeMap(src.completedChallenges, LEVEL_CHALLENGE_IDS_MAP) } : {}),
    ...(has('activeChallengeToggles') ? { activeChallengeToggles: sanitizeChallengeMap(src.activeChallengeToggles, LEVEL_TOGGLE_IDS_MAP) } : {}),
    ...(has('plays') ? { plays: sanitizeNonNegIntRecord(src.plays) } : {}),
    ...(Object.keys(cleanLegacyTiers).length > 0 ? { legacyWeaponTiers: cleanLegacyTiers } : {}),
  };
};

const VALID_SWAP_SLOTS = new Set<string>(['base_trigger', 'evo_condition', 'trait', 'evo_rule', 'cross_weapon']);
const VALID_SWAP_SOURCES = new Set<string>(['lens', 'summit_forge', 'blueprint']);

const sanitizeEquippedSwapLenses = (
  raw: unknown
): Record<string, { weaponId: string; evoId?: string }> => {
  if (!isRecord(raw)) return {};
  const out: Record<string, { weaponId: string; evoId?: string }> = {};
  for (const [lensId, binding] of Object.entries(raw)) {
    if (!isSwapLensId(lensId) || !isRecord(binding)) continue;
    if (typeof binding.weaponId !== 'string' || !binding.weaponId) continue;
    const evoId = typeof binding.evoId === 'string' && binding.evoId.length > 0 ? normalizeEvoId(binding.evoId) : undefined;
    out[lensId] = { weaponId: binding.weaponId, ...(evoId ? { evoId } : {}) };
  }
  return out;
};

const sanitizeAppliedWeaponSwap = (raw: unknown, expectedWeaponId?: string): AppliedWeaponSwap | null => {
  if (!isRecord(raw)) return null;
  if (typeof raw.swapId !== 'string' || !raw.swapId) return null;
  if (typeof raw.weaponId !== 'string' || !raw.weaponId) return null;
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
      : 'blueprint';
  const label = typeof raw.label === 'string' && raw.label.length > 0 ? raw.label : raw.swapId;
  const evoId = typeof raw.evoId === 'string' && raw.evoId.length > 0 ? normalizeEvoId(raw.evoId) : undefined;
  const partnerWeaponId =
    typeof raw.partnerWeaponId === 'string' && raw.partnerWeaponId.length > 0 ? raw.partnerWeaponId : undefined;
  const partnerEvoId =
    typeof raw.partnerEvoId === 'string' && raw.partnerEvoId.length > 0 ? normalizeEvoId(raw.partnerEvoId) : undefined;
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

const sanitizeSummitBlueprint = (raw: unknown): SummitBlueprint | null => {
  if (!isRecord(raw)) return null;
  if (typeof raw.id !== 'string' || !raw.id) return null;
  if (typeof raw.weaponId !== 'string' || !getArmoryWeapon(raw.weaponId)) return null;
  if (typeof raw.name !== 'string' || !raw.name) return null;
  if (!Array.isArray(raw.swaps)) return null;
  const swaps = raw.swaps
    .map(s => sanitizeAppliedWeaponSwap(s, raw.weaponId as string))
    .filter((s): s is AppliedWeaponSwap => s !== null);
  if (swaps.length === 0) return null;
  const prov = isRecord(raw.provenance) ? raw.provenance : {};
  const fighter = migrateCharacterName(typeof prov.fighter === 'string' ? prov.fighter : 'Orange Tabby');
  const evoId = typeof raw.evoId === 'string' && raw.evoId.length > 0 ? normalizeEvoId(raw.evoId) : undefined;
  return {
    id: raw.id,
    weaponId: raw.weaponId,
    name: raw.name,
    swaps,
    ...(evoId && isWeaponEvolutionId(evoId) ? { evoId } : {}),
    provenance: {
      fighter,
      ascension: sanitizeNonNegInt(prov.ascension),
      actCleared: Math.max(1, sanitizeNonNegInt(prov.actCleared) || 1),
      wonClimb: Boolean(prov.wonClimb),
      seed: typeof prov.seed === 'number' && Number.isFinite(prov.seed) ? Math.floor(prov.seed) : 0,
      savedAt: sanitizeNonNegInt(prov.savedAt),
    },
  };
};

const sanitizeSummitBlueprints = (raw: unknown): SummitBlueprint[] => {
  if (!Array.isArray(raw)) return [];
  const out: SummitBlueprint[] = [];
  const seenWeapon = new Set<string>();
  for (const item of raw) {
    const bp = sanitizeSummitBlueprint(item);
    if (!bp || seenWeapon.has(bp.weaponId)) continue;
    seenWeapon.add(bp.weaponId);
    out.push(bp);
    if (out.length >= MAX_SUMMIT_BLUEPRINTS) break;
  }
  return out;
};

const sanitizeActiveBlueprintId = (raw: unknown, blueprints: readonly SummitBlueprint[]): string | null => {
  if (typeof raw !== 'string' || raw.length === 0) return null;
  return blueprints.some(b => b.id === raw) ? raw : null;
};
export const hydrateAdventureSave = (parsed: unknown): AdventureSave | null => {
  if (!isRecord(parsed)) return null;
  const ver = parsed.version;
  if (typeof ver !== 'number' || !Number.isFinite(ver) || ver < 1) return null;
  const normalized: Record<string, unknown> = ver === 1 ? { ...parsed } : { ...parsed, version: 1 };
  for (const key of LEGACY_SYNERGY_KEYS) delete normalized[key];
  for (const key of LEGACY_RETIRED_KEYS) delete normalized[key];
  if (ver > 1 && typeof normalized.selectedFighter === 'string' && normalized.selectedFighter) {
    const baseUnlocked = Array.isArray(normalized.unlockedFighters)
      ? normalized.unlockedFighters.filter((x): x is string => typeof x === 'string' && x.length > 0)
      : [...createNewSave().unlockedFighters];
    if (!baseUnlocked.includes(normalized.selectedFighter)) normalized.unlockedFighters = [...baseUnlocked, normalized.selectedFighter];
  }
  Object.assign(normalized, sanitizeCoreFields(normalized, true));
  if ('upgrades' in normalized) normalized.upgrades = sanitizeNonNegIntRecord(normalized.upgrades);
  if ('equippedEvolutions' in normalized) normalized.equippedEvolutions = sanitizeStringRecord(normalized.equippedEvolutions, normalizeEvoId);
  for (const k of PLAIN_LIST_FIELDS) if (k in normalized) normalized[k] = k === 'clearedLevels' ? sanitizeClearedLevels(normalized[k]) : sanitizeStringList(normalized[k]);
  for (const k of EVO_LIST_FIELDS) if (k in normalized) normalized[k] = sanitizeStringList(normalized[k], normalizeEvoId);
  if ('unlockedSwapLenses' in normalized) {
    normalized.unlockedSwapLenses = sanitizeStringList(normalized.unlockedSwapLenses).filter(isSwapLensId);
  }
  if ('equippedSwapLenses' in normalized) {
    normalized.equippedSwapLenses = sanitizeEquippedSwapLenses(normalized.equippedSwapLenses);
  }
  if ('summitBlueprints' in normalized) {
    normalized.summitBlueprints = sanitizeSummitBlueprints(normalized.summitBlueprints);
  }
  if ('activeBlueprintId' in normalized) {
    normalized.activeBlueprintId =
      typeof normalized.activeBlueprintId === 'string' && normalized.activeBlueprintId.length > 0
        ? normalized.activeBlueprintId
        : null;
  }
  let save = reconcileUnlocks(withDefaults(createNewSave(), normalized) as AdventureSave);
  if (!Array.isArray(parsed.revealedPaths)) save = { ...save, revealedPaths: pathsSeenBeforeSecrets(save) };
  // Prune any Workshop tuning keys removed in weapon reworks (and unowned weapons) and refund removed-key coins
  const { weaponTuning, refundCoins } = pruneRemovedWeaponTuning(save.weaponTuning, new Set(save.armory));
  const rawStats = save.bountyStats;
  const bountyStats = {
    ...Object.fromEntries(BOUNTY_STAT_NUM_KEYS.map(k => [k, sanitizeNonNegInt(rawStats?.[k])])),
    fighterWins: filterRecord(rawStats?.fighterWins, (k, v) => {
      if (!CANONICAL_FIGHTER_SET.has(k)) return undefined;
      const n = sanitizeNonNegInt(v);
      return n > 0 ? n : undefined;
    }) as Partial<Record<CharacterName, number>>,
  } as BountyStats;
  const cleanBlueprints = sanitizeSummitBlueprints(save.summitBlueprints);

  return {
    ...save,
    ...sanitizeCoreFields(save as unknown as Record<string, unknown>, false),
    coins: sanitizeNonNegInt(save.coins) + refundCoins,
    upgrades: sanitizeUpgradesRecord(save.upgrades),
    weaponTuning,
    equippedEvolutions: sanitizeEquippedEvolutions(save.equippedEvolutions),
    unlockedWeaponEvolutions: sanitizeValidEvolutionList(save.unlockedWeaponEvolutions),
    unlockedCosmetics: sanitizeValidCosmeticList(save.unlockedCosmetics),
    discoveredEvolutions: sanitizeValidEvolutionList(save.discoveredEvolutions),
    bountyProgress: filterRecord(save.bountyProgress, (_k, v) => (isPosFinite(v) ? v : undefined)),
    bountyStats,
    legacyEvoMigrated: Boolean(save.legacyEvoMigrated),
    consecutiveLosses: sanitizeNonNegIntRecord(save.consecutiveLosses),
    hiddenPurse: sanitizeNonNegInt(save.hiddenPurse),
    tailwindActive: Boolean(save.tailwindActive),
    bestFoeHpPct: filterRecord(save.bestFoeHpPct, (_k, v) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1 ? v : undefined)),
    endingSeen: Boolean(save.endingSeen),
    defeatedFinaleBosses: Array.isArray(save.defeatedFinaleBosses)
      ? [...new Set(save.defeatedFinaleBosses.filter((x): x is FinaleBossSlug => typeof x === 'string' && isFinaleBossSlug(x)))]
      : [],
    swapsUnlocked: Boolean(save.swapsUnlocked),
    unlockedSwapLenses: sanitizeStringList(save.unlockedSwapLenses).filter(isSwapLensId),
    equippedSwapLenses: sanitizeEquippedSwapLenses(save.equippedSwapLenses),
    summitBlueprints: cleanBlueprints,
    activeBlueprintId: sanitizeActiveBlueprintId(save.activeBlueprintId, cleanBlueprints),
  };
};

export const loadAdventureSave = (): AdventureSave => {
  let raw: string | undefined;
  try { raw = storage.getString(KEY); }
  catch (e) { console.warn('Adventure save storage is unavailable; progress will not persist.', e); return createNewSave(); }
  if (!raw) return createNewSave();
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) throw new Error(`unsupported save payload ${typeof parsed}`);
    const ver = parsed.version;
    if (typeof ver === 'number' && Number.isFinite(ver) && ver > 1) {
      preserveRawBackup(raw, `newer save version ${ver}`);
      const hydrated = hydrateAdventureSave(parsed);
      if (hydrated) return hydrated;
      throw new Error(`could not hydrate future save version ${ver}`);
    }
    if (ver !== 1) throw new Error(`unsupported save version ${String(ver)}`);
    const save = hydrateAdventureSave(parsed);
    if (!save) throw new Error('could not hydrate adventure save');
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
    clearLastSaveStorageError();
  } catch (e) {
    reportSaveStorageError('Could not save Adventure progress (storage full or unavailable)', e);
  }
};

export const backupAdventureSaveBeforeOverwrite = (): void => {
  try {
    const raw = storage.getString(KEY);
    if (raw) storage.set(IMPORT_BACKUP_KEY, raw);
    const rawHistory = storage.getString(HISTORY_KEY);
    if (rawHistory) storage.set(HISTORY_IMPORT_BACKUP_KEY, rawHistory);
  } catch (e) {
    reportSaveStorageError('Could not snapshot pre-import Adventure backup', e);
  }
};

export const hasAdventurePreImportBackup = (): boolean => {
  try {
    const raw = storage.getString(IMPORT_BACKUP_KEY);
    return typeof raw === 'string' && raw.length > 0;
  } catch {
    return false;
  }
};

export const restoreAdventurePreImportBackup = (): AdventureSave | null => {
  try {
    const raw = storage.getString(IMPORT_BACKUP_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    const hydrated = hydrateAdventureSave(parsed);
    if (!hydrated) return null;
    writeAdventureSave(hydrated);
    const rawHistory = storage.getString(HISTORY_IMPORT_BACKUP_KEY);
    if (rawHistory) {
      try {
        const parsedHistory: unknown = JSON.parse(rawHistory);
        if (Array.isArray(parsedHistory)) restoreBattleHistory(parsedHistory);
      } catch (histErr) {
        console.warn('Could not restore pre-import battle history backup.', histErr);
      }
    }
    return hydrated;
  } catch (e) {
    reportSaveStorageError('Could not restore pre-import Adventure backup', e);
    return null;
  }
};

export const mergeDiscoveredEvolutions = (ids: readonly string[]): AdventureSave | null => {
  if (ids.every(id => typeof id !== 'string' || !id)) return null;
  const validUnique = [...new Set(ids.filter((id): id is string => typeof id === 'string' && id.length > 0).map(normalizeEvoId).filter(isWeaponEvolutionId))];
  try {
    const raw = storage.getString(KEY);
    if (raw) {
      let parsed: unknown;
      try { parsed = JSON.parse(raw); } catch { preserveRawBackup(raw, 'unparseable save during evolution sync'); return null; }
      if (!isRecord(parsed)) return null;
      const ver = parsed.version;
      if (typeof ver === 'number' && Number.isFinite(ver) && ver > 1) {
        preserveRawBackup(raw, `future save version ${ver} during evolution sync`);
        const existing = Array.isArray(parsed.discoveredEvolutions) ? parsed.discoveredEvolutions.filter((x): x is string => typeof x === 'string') : [];
        const added = validUnique.filter(id => !existing.includes(id));
        const merged = { ...parsed, discoveredEvolutions: [...existing, ...added] };
        if (added.length > 0) storage.set(KEY, JSON.stringify(merged));
        return hydrateAdventureSave(merged);
      }
      if (ver !== 1) {
        preserveRawBackup(raw, `unsupported save version ${String(ver)} during evolution sync`);
        return null;
      }
    }
    const adv = loadAdventureSave();
    const added = validUnique.filter(id => !adv.discoveredEvolutions.includes(id));
    if (added.length === 0) return adv;
    const next: AdventureSave = { ...adv, discoveredEvolutions: [...adv.discoveredEvolutions, ...added] };
    writeAdventureSave(next);
    return next;
  } catch (e) {
    reportSaveStorageError('Could not sync discovered evolutions', e);
    return null;
  }
};

/**
 * Transactional cross-mode helper for saving a Starfall Summit Trophy Blueprint
 * into Adventure Armory without clobbering concurrent Adventure fields or
 * downgrading a future `version > 1` save (mirrors `mergeDiscoveredEvolutions`).
 */
export const saveSummitBlueprintToAdventure = (
  blueprint: SummitBlueprint
): AdventureSave | null => {
  const cleanBp = sanitizeSummitBlueprint(blueprint);
  if (!cleanBp) return null;
  try {
    const raw = storage.getString(KEY);
    if (raw) {
      let parsed: unknown;
      try {
        parsed = JSON.parse(raw);
      } catch {
        preserveRawBackup(raw, 'unparseable save during blueprint sync');
        return null;
      }
      if (!isRecord(parsed)) return null;
      const ver = parsed.version;
      if (typeof ver === 'number' && Number.isFinite(ver) && ver > 1) {
        preserveRawBackup(raw, `future save version ${ver} during blueprint sync`);
        const existing = sanitizeSummitBlueprints(parsed.summitBlueprints);
        const merged = [
          cleanBp,
          ...existing.filter(b => b.weaponId !== cleanBp.weaponId && b.id !== cleanBp.id),
        ].slice(0, MAX_SUMMIT_BLUEPRINTS);
        const updated = { ...parsed, summitBlueprints: merged };
        storage.set(KEY, JSON.stringify(updated));
        return hydrateAdventureSave(updated);
      }
    }
    const adv = loadAdventureSave();
    const next = upsertSummitBlueprint(adv, cleanBp);
    writeAdventureSave(next);
    return next;
  } catch {
    return null;
  }
};
export const loadBattleHistory = (): BattleRecord[] => {
  try {
    const raw = storage.getString(HISTORY_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(sanitizeBattleRecord).filter((b): b is BattleRecord => b !== null).slice(-HISTORY_LIMIT) : [];
  } catch (e) { console.warn('Battle history could not be loaded; starting a new one.', e); return []; }
};

const writeHistoryList = (next: BattleRecord[]): BattleRecord[] => {
  try {
    storage.set(HISTORY_KEY, JSON.stringify(next));
    return next;
  } catch (firstErr) {
    let lastErr: unknown = firstErr;
    for (const keep of [10, 0]) {
      try {
        const trimmed = trimReplays(next, keep);
        storage.set(HISTORY_KEY, JSON.stringify(trimmed));
        return trimmed;
      } catch (e) {
        lastErr = e;
      }
    }
    reportSaveStorageError('Could not save battle history (storage full or unavailable)', lastErr);
  }
  return next;
};

export const restoreBattleHistory = (records: readonly unknown[]): BattleRecord[] => {
  const sanitized = records
    .map(sanitizeBattleRecord)
    .filter((b): b is BattleRecord => b !== null)
    .slice(-HISTORY_LIMIT);
  return writeHistoryList(sanitized);
};

export const recordBattle = (history: readonly BattleRecord[], record: BattleRecord): BattleRecord[] =>
  writeHistoryList(withBattle(history, record));

const removeStoredKey = (key: string): boolean => {
  try {
    const s = storage as { remove?: (k: string) => unknown; delete?: (k: string) => unknown };
    if (typeof s.remove === 'function') { s.remove(key); return true; }
    if (typeof s.delete === 'function') { s.delete(key); return true; }
  } catch (e) {
    console.warn(`Could not remove storage key ${key}.`, e);
  }
  return false;
};

export const resetAdventureSave = (): AdventureSave => {
  const fresh = createNewSave();
  if (!removeStoredKey(KEY)) writeAdventureSave(fresh);
  if (!removeStoredKey(HISTORY_KEY)) writeHistoryList([]);
  removeStoredKey(BACKUP_KEY);
  return fresh;
};

export const saveBattleFeedback = (
  history: readonly BattleRecord[],
  match: { fightId?: string; at: number; levelId: string },
  feedback: { funRating: FunRating | null; funTags: FunTag[] }
): BattleRecord[] => writeHistoryList(withBattleFeedback(history, match, feedback));
