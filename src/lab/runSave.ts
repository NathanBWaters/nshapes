/**
 * The climb you are in the middle of, kept on this device so you can pause or quit at any moment and come back.
 *
 * Saves the exact live state — mid-fight (board, foe HP, remaining clock, traps, deck, streak, hints), in a Treasure
 * Chest, in the Shop, or on a retryable Defeat screen. One climb at a time, solo only (a co-op room keeps its own).
 *
 * Hardened with total-function hydration (`sanitizeLabRun`), prototype-safe record cloning, unreadable-save quarantine
 * (`LAB_RUN_UNREADABLE_KEY`), quota-safe cache eviction + payload compaction for deep Endless runs, and storage error
 * surfacing (`subscribeLabStorageError`).
 */
import type { AttributeName, BoardConnection, Color, Shading, Shape } from '@/types';
import { storage } from '@/utils/storage';
import { safeStorageRemove } from '@/utils/storageHelpers';
import { evictDisposableStorageCaches } from '@/utils/storageQuota';
import {
  getLabEnemySquad,
  LAB_BIG_BRAIN_CHALLENGES,
  LAB_CRIMSON_DARE_MAP,
  LAB_FIGHTER_PASSIVES,
  LAB_RELIC_MAP,
  LAB_SHOP_CRAFT_MAP,
  LAB_WEAPON_MAP,
} from './catalog';
import { LAB_DIFFICULTIES } from './difficulty';
import { computeSquadMaxHps, syncSquadHpFromTotal } from './enemyEngine';
import { LAB_MAX_SHIELDS } from './engine';
import type {
  BigBrainChallengeId,
  BoardSlotStamp,
  CardMaterial,
  CardStamp,
  CrimsonDareId,
  LabCard,
  LabDeckCard,
  LabDifficultyId,
  LabFightState,
  LabPendingTreasureChest,
  LabRunAttributes,
  LabRunState,
  LabShopOffer,
  LabShopOfferKind,
  LabTreasureChestChoice,
  LabWeaponSlot,
  WildTraitMask,
} from './types';

export const LAB_RUN_KEY = 'lab_run';
export const LAB_RUN_UNREADABLE_KEY = 'trioevo_lab_run_v1_unreadable';
export const COMPACT_SAVE_THRESHOLD_BYTES = 140_000;
const VERSION = 1;

export interface SavedLabRun { run: LabRunState; fight: LabFightState | null; }

export interface SaveLabRunOptions {
  /** Bypass stale-writer protection (used for explicit New Climb starts or backup restores). */
  force?: boolean;
}

interface StoredLabRunEnvelopeMeta {
  runId: string;
  rev: number;
  savedAt: number;
  writerId: string | null;
}

let currentWriterId = `tab-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
const knownRunMetaByWriter = new Map<string, { runId: string; rev: number; savedAt: number }>();

const getKnownRunMeta = () => knownRunMetaByWriter.get(currentWriterId) ?? null;
const setKnownRunMeta = (meta: { runId: string; rev: number; savedAt: number } | null) => {
  if (meta) knownRunMetaByWriter.set(currentWriterId, meta);
  else knownRunMetaByWriter.delete(currentWriterId);
};

/** Test helper to simulate distinct browser tabs / windows writing to shared storage. */
export const setLabSaveWriterIdForTests = (writerId: string, resetKnown = false): void => {
  currentWriterId = writerId;
  if (resetKnown) knownRunMetaByWriter.delete(writerId);
};

/** Inspect the active writer ID (useful in tests & diagnostics). */
export const getLabSaveWriterId = (): string => currentWriterId;

const runChangeListeners = new Set<() => void>();

/** Notify listeners (MainMenu, Setup) whenever `lab_run` is updated, cleared, or restored. */
export const notifyLabRunChanged = (): void => {
  runChangeListeners.forEach(fn => {
    try { fn(); } catch { /* isolate listener */ }
  });
};

/** Subscribe to solo climb save/clear transitions so MainMenu Resume never stays stale. */
export const subscribeLabRunChange = (listener: () => void): (() => void) => {
  runChangeListeners.add(listener);
  return () => { runChangeListeners.delete(listener); };
};

// ─── Storage Error Bus (ported from Adventure save.ts) ───────────────────────

let lastLabStorageError: string | null = null;
const storageErrorListeners = new Set<(error: string | null) => void>();

/** Record a storage quota / write failure and notify any subscribed UI banners. */
export const reportLabStorageError = (context: string, err: unknown): void => {
  const detail = err instanceof Error ? err.message : String(err ?? 'storage error');
  lastLabStorageError = `${context}: ${detail}`;
  storageErrorListeners.forEach(fn => {
    try { fn(lastLabStorageError); } catch { /* isolate listener */ }
  });
};

/** Latest storage write / quota failure recorded during Summit Peak persistence (`null` when healthy). */
export const getLastLabStorageError = (): string | null => lastLabStorageError;

/** Clear the latest storage error banner once acknowledged or after a healthy write. */
export const clearLastLabStorageError = (): void => {
  if (lastLabStorageError === null) return;
  lastLabStorageError = null;
  storageErrorListeners.forEach(fn => {
    try { fn(null); } catch { /* isolate listener */ }
  });
};

/** Subscribe to storage quota / write failures so Settings or HUD can surface a warning banner. */
export const subscribeLabStorageError = (listener: (error: string | null) => void): (() => void) => {
  storageErrorListeners.add(listener);
  return () => { storageErrorListeners.delete(listener); };
};

// ─── Prototype-Safe Total-Function Sanitization Helpers ──────────────────────

const BLOCKED_KEYS: ReadonlySet<string> = new Set(['__proto__', 'constructor', 'prototype']);
const hasOwn = (obj: object, key: string): boolean => Object.prototype.hasOwnProperty.call(obj, key);
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

const VALID_FIGHTERS: ReadonlySet<string> = new Set(LAB_FIGHTER_PASSIVES.map(f => f.fighter));
const VALID_PHASES: ReadonlySet<LabRunState['phase']> = new Set(['setup', 'fight', 'shop', 'victory', 'defeat']);
const VALID_DIFFICULTIES: ReadonlySet<LabDifficultyId> = new Set(LAB_DIFFICULTIES.map(d => d.id));
const VALID_SHAPES: ReadonlySet<Shape> = new Set(['oval', 'diamond', 'squiggle']);
const VALID_COLORS: ReadonlySet<Color> = new Set(['red', 'green', 'purple']);
const VALID_SHADINGS: ReadonlySet<Shading> = new Set(['solid', 'striped', 'open']);
const VALID_ATTRS: ReadonlySet<AttributeName> = new Set(['shape', 'color', 'number', 'shading', 'background']);
const VALID_MATERIALS: ReadonlySet<CardMaterial> = new Set(['paper', 'glass', 'gold', 'steel']);
const VALID_STAMPS: ReadonlySet<CardStamp> = new Set(['oil', 'powder', 'prism', 'mirror', 'time_crystal', 'sticky', 'retrigger']);
const VALID_SLOT_STAMPS: ReadonlySet<BoardSlotStamp> = new Set(['none', 'echo_well', 'cairn']);
const VALID_OFFER_KINDS: ReadonlySet<LabShopOfferKind> = new Set(['weapon', 'relic', 'craft', 'dare']);
const VALID_FIGHT_STATUSES: ReadonlySet<LabFightState['status']> = new Set(['playing', 'won', 'lost']);
const VALID_CHALLENGES: ReadonlySet<string> = new Set(LAB_BIG_BRAIN_CHALLENGES.map(c => c.id));
const VALID_WILD_TRAITS: ReadonlySet<string> = new Set(['color', 'shape', 'number', 'shading']);

const clampInt = (v: unknown, fallback: number, min = 0, max = Number.MAX_SAFE_INTEGER): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, Math.floor(v))) : fallback;

const clampFinite = (v: unknown, fallback: number, min = 0, max = Number.MAX_SAFE_INTEGER): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : fallback;

/** Deeply strips prototype-polluting keys (`__proto__`, `constructor`, `prototype`) from plain JSON trees. */
const stripProtoKeys = <T>(val: T, depth = 0): T => {
  if (depth > 16 || val === null || typeof val !== 'object') return val;
  if (Array.isArray(val)) return val.map(item => stripProtoKeys(item, depth + 1)) as unknown as T;
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(val as Record<string, unknown>)) {
    if (BLOCKED_KEYS.has(key) || !hasOwn(val as object, key)) continue;
    out[key] = stripProtoKeys((val as Record<string, unknown>)[key], depth + 1);
  }
  return out as T;
};

const sanitizeNumberRecord = (
  raw: unknown,
  opts?: { allowKey?: (k: string) => boolean; integer?: boolean; min?: number; max?: number }
): Record<string, number> => {
  const out: Record<string, number> = {};
  if (!isObject(raw)) return out;
  const min = opts?.min ?? 0;
  const max = opts?.max ?? Number.MAX_SAFE_INTEGER;
  for (const key of Object.keys(raw)) {
    if (BLOCKED_KEYS.has(key) || !hasOwn(raw, key)) continue;
    if (opts?.allowKey && !opts.allowKey(key)) continue;
    const v = raw[key];
    if (typeof v !== 'number' || !Number.isFinite(v)) continue;
    const clamped = opts?.integer ? clampInt(v, min, min, max) : clampFinite(v, min, min, max);
    out[key] = clamped === 0 ? 0 : clamped;
  }
  return out;
};

const sanitizeWildMask = (raw: unknown): WildTraitMask | undefined => {
  if (!isObject(raw)) return undefined;
  const out: WildTraitMask = {};
  let hasAny = false;
  for (const key of Object.keys(raw)) {
    if (BLOCKED_KEYS.has(key) || !hasOwn(raw, key)) continue;
    if (VALID_WILD_TRAITS.has(key) && raw[key] === true) {
      out[key as keyof WildTraitMask] = true;
      hasAny = true;
    }
  }
  return hasAny ? out : undefined;
};

const sanitizeDeckCard = (raw: unknown): LabDeckCard | null => {
  if (!isObject(raw)) return null;
  if (typeof raw.id !== 'string' || raw.id.length === 0) return null;
  if (!VALID_SHAPES.has(raw.shape as Shape)) return null;
  if (!VALID_COLORS.has(raw.color as Color)) return null;
  if (raw.number !== 1 && raw.number !== 2 && raw.number !== 3) return null;
  if (!VALID_SHADINGS.has(raw.shading as Shading)) return null;

  const clean = stripProtoKeys(raw) as unknown as LabDeckCard;
  if (raw.material !== undefined && !VALID_MATERIALS.has(raw.material as CardMaterial)) {
    delete clean.material;
  }
  if (raw.stamps !== undefined) {
    if (!Array.isArray(raw.stamps)) return null;
    clean.stamps = raw.stamps.filter((s): s is CardStamp => typeof s === 'string' && VALID_STAMPS.has(s as CardStamp));
  }
  if (raw.wildMask !== undefined) {
    const mask = sanitizeWildMask(raw.wildMask);
    if (mask) clean.wildMask = mask;
    else delete clean.wildMask;
  }
  if (raw.retriggerCount !== undefined) clean.retriggerCount = clampInt(raw.retriggerCount, 0, 0, 10);
  if (raw.stickyCharges !== undefined) clean.stickyCharges = clampInt(raw.stickyCharges, 0, 0, 10);
  if (raw.bonusPoints !== undefined) clean.bonusPoints = clampFinite(raw.bonusPoints, 0, 0, 1_000_000);
  if (raw.bonusMoney !== undefined) clean.bonusMoney = clampFinite(raw.bonusMoney, 0, 0, 1_000_000);
  if (raw.isChrysalis !== undefined) clean.isChrysalis = Boolean(raw.isChrysalis);
  if (raw.isMirrorSplitter !== undefined) clean.isMirrorSplitter = Boolean(raw.isMirrorSplitter);
  return clean;
};

const sanitizeBoardCard = (raw: unknown): LabCard | null => {
  if (!isObject(raw)) return null;
  if (typeof raw.id !== 'string' || raw.id.length === 0) return null;
  if (!VALID_SHAPES.has(raw.shape as Shape)) return null;
  if (!VALID_COLORS.has(raw.color as Color)) return null;
  if (raw.number !== 1 && raw.number !== 2 && raw.number !== 3) return null;
  if (!VALID_SHADINGS.has(raw.shading as Shading)) return null;

  const clean = stripProtoKeys(raw) as unknown as LabCard;
  clean.selected = Boolean(raw.selected);
  if (raw.material !== undefined && !VALID_MATERIALS.has(raw.material as CardMaterial)) {
    delete clean.material;
  }
  if (raw.stamps !== undefined) {
    if (!Array.isArray(raw.stamps)) return null;
    clean.stamps = raw.stamps.filter((s): s is CardStamp => typeof s === 'string' && VALID_STAMPS.has(s as CardStamp));
  }
  if (raw.wildMask !== undefined) {
    const mask = sanitizeWildMask(raw.wildMask);
    if (mask) clean.wildMask = mask;
    else delete clean.wildMask;
  }
  if (raw.retriggerCount !== undefined) clean.retriggerCount = clampInt(raw.retriggerCount, 0, 0, 10);
  if (raw.stickyCharges !== undefined) clean.stickyCharges = clampInt(raw.stickyCharges, 0, 0, 10);
  if (raw.bonusPoints !== undefined) clean.bonusPoints = clampFinite(raw.bonusPoints, 0, 0, 1_000_000);
  if (raw.bonusMoney !== undefined) clean.bonusMoney = clampFinite(raw.bonusMoney, 0, 0, 1_000_000);
  return clean;
};

const sanitizeWeaponSlot = (raw: unknown): LabWeaponSlot | null => {
  if (!isObject(raw)) return null;
  if (typeof raw.uid !== 'string' || raw.uid.length === 0) return null;
  if (typeof raw.id !== 'string' || !LAB_WEAPON_MAP.has(raw.id)) return null;
  if (raw.evolvedBranch !== undefined && raw.evolvedBranch !== null && raw.evolvedBranch !== 'A' && raw.evolvedBranch !== 'B') return null;
  const lv = typeof raw.level === 'number' && Number.isFinite(raw.level)
    ? clampInt(raw.level, 1, 1, 5)
    : 1;
  const clean: LabWeaponSlot = {
    uid: raw.uid,
    id: raw.id,
    level: lv as 1 | 2 | 3 | 4 | 5,
    ...(raw.evolvedBranch === 'A' || raw.evolvedBranch === 'B' ? { evolvedBranch: raw.evolvedBranch } : {}),
  };
  return clean;
};

const sanitizePendingTreasure = (raw: unknown): LabPendingTreasureChest | null => {
  if (!isObject(raw)) return null;
  if (typeof raw.id !== 'string' || raw.id.length === 0) return null;
  if (!Array.isArray(raw.choices)) return null;
  const choices: LabTreasureChestChoice[] = [];
  for (const item of raw.choices) {
    if (!isObject(item)) continue;
    if (typeof item.id !== 'string' || item.id.length === 0) continue;
    if (typeof item.kind !== 'string' || !VALID_OFFER_KINDS.has(item.kind as LabShopOfferKind)) continue;
    if (typeof item.itemId !== 'string') continue;
    if (item.kind === 'weapon' && !LAB_WEAPON_MAP.has(item.itemId)) continue;
    if (item.kind === 'relic' && !LAB_RELIC_MAP.has(item.itemId)) continue;
    if (item.kind === 'craft' && !LAB_SHOP_CRAFT_MAP.has(item.itemId)) continue;
    if (item.kind === 'dare' && !LAB_CRIMSON_DARE_MAP.has(item.itemId)) continue;
    const cleanChoice = stripProtoKeys(item) as unknown as LabTreasureChestChoice;
    if (cleanChoice.rarity !== 1 && cleanChoice.rarity !== 2 && cleanChoice.rarity !== 3 && cleanChoice.rarity !== 4) {
      cleanChoice.rarity = 1;
    }
    choices.push(cleanChoice);
  }
  if (choices.length === 0) return null;
  const peakRarity = raw.peakRarity === 1 || raw.peakRarity === 2 || raw.peakRarity === 3 || raw.peakRarity === 4
    ? raw.peakRarity
    : choices.reduce<1 | 2 | 3 | 4>((acc, c) => (c.rarity > acc ? c.rarity : acc), 1);
  const mapBonusCoins =
    typeof raw.mapBonusCoins === 'number' && Number.isFinite(raw.mapBonusCoins) && raw.mapBonusCoins > 0
      ? clampInt(raw.mapBonusCoins, 0, 0, 100_000)
      : undefined;
  return {
    id: raw.id,
    floor: clampInt(raw.floor, 1, 1, 9999),
    slotIndex: clampInt(raw.slotIndex, 0, 0, 17),
    peakRarity,
    choices,
    skipCoins: clampInt(raw.skipCoins, 15, 0, 100_000),
    ...(mapBonusCoins !== undefined ? { mapBonusCoins } : null),
  };
};

const sanitizeShopOffer = (raw: unknown): LabShopOffer | null => {
  if (!isObject(raw)) return null;
  if (typeof raw.id !== 'string' || raw.id.length === 0) return null;
  if (typeof raw.kind !== 'string' || !VALID_OFFER_KINDS.has(raw.kind as LabShopOfferKind)) return null;
  if (typeof raw.itemId !== 'string') return null;
  if (raw.kind === 'weapon' && !LAB_WEAPON_MAP.has(raw.itemId)) return null;
  if (raw.kind === 'relic' && !LAB_RELIC_MAP.has(raw.itemId)) return null;
  if (raw.kind === 'craft' && !LAB_SHOP_CRAFT_MAP.has(raw.itemId)) return null;
  if (raw.kind === 'dare' && !LAB_CRIMSON_DARE_MAP.has(raw.itemId)) return null;
  if (typeof raw.price !== 'number' || !Number.isFinite(raw.price) || raw.price < 0) return null;

  const clean = stripProtoKeys(raw) as unknown as LabShopOffer;
  clean.price = clampInt(raw.price, 0, 0, 100_000);
  clean.sold = Boolean(raw.sold);
  if (raw.preLockPrice !== undefined) {
    clean.preLockPrice = clampInt(raw.preLockPrice, clean.price, 0, 100_000);
  }
  if (raw.lockedFromPrevShop !== undefined) {
    clean.lockedFromPrevShop = Boolean(raw.lockedFromPrevShop);
  }
  if (raw.rarity !== 1 && raw.rarity !== 2 && raw.rarity !== 3 && raw.rarity !== 4) {
    clean.rarity = 1;
  }
  return clean;
};

const sanitizeRunAttrs = (raw: Record<string, unknown>): LabRunAttributes => {
  const clean = stripProtoKeys(raw) as Record<string, unknown>;
  for (const key of Object.keys(clean)) {
    const v = clean[key];
    if (typeof v === 'number') {
      if (key === 'boardSizeDelta') {
        clean[key] = clampInt(v, 0, -12, 12);
      } else {
        clean[key] = clampFinite(v, 0, 0, Number.MAX_SAFE_INTEGER);
      }
    }
  }
  return clean as unknown as LabRunAttributes;
};

const sanitizeRunStats = (raw: Record<string, unknown>): LabRunState['stats'] => {
  const clean = stripProtoKeys(raw) as Record<string, unknown>;
  for (const key of Object.keys(clean)) {
    const v = clean[key];
    if (typeof v === 'number') {
      clean[key] = clampFinite(v, 0, 0, Number.MAX_SAFE_INTEGER);
    }
  }
  return clean as unknown as LabRunState['stats'];
};

const sanitizeFight = (raw: unknown): LabFightState | null => {
  if (!isObject(raw)) return null;
  if (!isObject(raw.enemy) || !isObject(raw.enemy.enemy) || typeof raw.enemy.name !== 'string') return null;
  if (!Array.isArray(raw.board) || raw.board.length === 0 || raw.board.length > 18) return null;
  if (!VALID_FIGHT_STATUSES.has(raw.status as LabFightState['status'])) return null;
  if (typeof raw.foeMaxHp !== 'number' || !Number.isFinite(raw.foeMaxHp) || raw.foeMaxHp < 1) return null;
  if (typeof raw.foeHp !== 'number' || !Number.isFinite(raw.foeHp)) return null;
  if (typeof raw.floor !== 'number' || !Number.isFinite(raw.floor) || raw.floor < 1) return null;
  if (!Array.isArray(raw.activeAttributes) || raw.activeAttributes.length === 0) return null;
  if (!Array.isArray(raw.slotPower)) return null;

  if (raw.deckState !== undefined && raw.deckState !== null && !isObject(raw.deckState)) return null;
  if (raw.enemyRuntime !== undefined && raw.enemyRuntime !== null && !isObject(raw.enemyRuntime)) return null;
  if (raw.dareRuntime !== undefined && raw.dareRuntime !== null && !isObject(raw.dareRuntime)) return null;

  const board: LabCard[] = [];
  const seenIds = new Set<string>();
  for (const item of raw.board) {
    const card = sanitizeBoardCard(item);
    if (!card || seenIds.has(card.id)) return null;
    seenIds.add(card.id);
    board.push(card);
  }

  const activeAttrs = raw.activeAttributes.filter((a): a is AttributeName => typeof a === 'string' && VALID_ATTRS.has(a as AttributeName));
  if (activeAttrs.length === 0) return null;

  const clean = stripProtoKeys(raw) as unknown as LabFightState;
  const cleanRec = clean as unknown as Record<string, unknown>;
  if (raw.deckState === null) delete cleanRec.deckState;
  if (raw.enemyRuntime === null) delete cleanRec.enemyRuntime;
  if (raw.dareRuntime === null) delete cleanRec.dareRuntime;
  clean.board = board;
  clean.activeAttributes = activeAttrs;
  if (Array.isArray(raw.baseAttributes)) {
    const baseAttrs = raw.baseAttributes.filter((a): a is AttributeName => typeof a === 'string' && VALID_ATTRS.has(a as AttributeName));
    if (baseAttrs.length > 0) clean.baseAttributes = baseAttrs;
  }
  clean.floor = clampInt(raw.floor, 1, 1, 9999);
  clean.foeMaxHp = clampFinite(raw.foeMaxHp, 1, 1, Number.MAX_SAFE_INTEGER);
  clean.foeHp = clampFinite(raw.foeHp, clean.foeMaxHp, 0, clean.foeMaxHp);
  const enemySquad = clean.enemy ? getLabEnemySquad(clean.enemy) : [];
  if (enemySquad.length > 1) {
    const rawMaxHps = Array.isArray(raw.squadMaxHps) && raw.squadMaxHps.length === enemySquad.length
      ? raw.squadMaxHps.map(v => clampFinite(v, 1, 1, Number.MAX_SAFE_INTEGER))
      : null;
    const maxMatchesTotal = rawMaxHps !== null && Math.round(rawMaxHps.reduce((a, b) => a + b, 0)) === Math.round(clean.foeMaxHp);
    const maxHps = maxMatchesTotal ? rawMaxHps : computeSquadMaxHps(enemySquad, clean.foeMaxHp);
    const rawHps = Array.isArray(raw.squadHps) && raw.squadHps.length === maxHps.length
      ? raw.squadHps.map((v, i) => clampFinite(v, maxHps[i], 0, maxHps[i]))
      : null;
    const hpMatchesTotal = rawHps !== null && Math.round(rawHps.reduce((a, b) => a + b, 0)) === Math.round(clean.foeHp);
    if (maxMatchesTotal && hpMatchesTotal) {
      clean.squadMaxHps = maxHps;
      clean.squadHps = rawHps;
      clean.squadIndex = clampInt(raw.squadIndex, 0, 0, maxHps.length - 1);
    } else {
      clean.squadMaxHps = maxHps;
      const synced = syncSquadHpFromTotal({ ...clean, squadMaxHps: maxHps }, clean.foeHp);
      clean.squadHps = synced.fight.squadHps;
      clean.squadIndex = synced.fight.squadIndex;
    }
  } else {
    delete clean.squadMaxHps;
    delete clean.squadHps;
    delete clean.squadIndex;
  }
  clean.timerTotalMs = clampFinite(raw.timerTotalMs, 60_000, 0, 3_600_000);
  clean.timeLeftMs = clampFinite(raw.timeLeftMs, clean.timerTotalMs, 0, Math.max(clean.timerTotalMs, 3_600_000));
  clean.shields = clampInt(raw.shields, 0, 0, LAB_MAX_SHIELDS);
  clean.streak = clampInt(raw.streak, 0, 0, 10_000);
  clean.matches = clampInt(raw.matches, 0, 0, 100_000);
  clean.mistakes = clampInt(raw.mistakes, 0, 0, 100_000);
  clean.hintsUsed = clampInt(raw.hintsUsed, 0, 0, 100_000);
  clean.elapsedMs = clampFinite(raw.elapsedMs, 0, 0, 86_400_000);
  if (raw.lastMatchAtMs !== undefined) {
    clean.lastMatchAtMs = clampFinite(raw.lastMatchAtMs, 0, 0, 86_400_000);
  }
  clean.damageDealt = clampFinite(raw.damageDealt, 0, 0, Number.MAX_SAFE_INTEGER);
  clean.biggestChainDamage = clampFinite(raw.biggestChainDamage, 0, 0, Number.MAX_SAFE_INTEGER);
  clean.longestChainSteps = clampInt(raw.longestChainSteps, 0, 0, 10_000);
  clean.coinsEarnedThisFight = clampFinite(raw.coinsEarnedThisFight, 0, 0, Number.MAX_SAFE_INTEGER);
  clean.cardSeq = clampInt(raw.cardSeq, board.length, 0, 1_000_000_000);
  if (raw.activeHintCardIds !== undefined) {
    if (Array.isArray(raw.activeHintCardIds)) {
      const hintIds = raw.activeHintCardIds.filter((id): id is string => typeof id === 'string' && seenIds.has(id));
      if (hintIds.length > 0) clean.activeHintCardIds = hintIds;
      else delete clean.activeHintCardIds;
    } else {
      delete clean.activeHintCardIds;
    }
  }
  clean.slotPower = raw.slotPower.map(v => clampFinite(v, 0, 0, 1_000_000));
  if (Array.isArray(raw.openingSlotPower)) {
    clean.openingSlotPower = raw.openingSlotPower.map(v => clampFinite(v, 0, 0, 1_000_000));
  }
  if (Array.isArray(raw.boardSlotStamps)) {
    clean.boardSlotStamps = raw.boardSlotStamps.map(s => (VALID_SLOT_STAMPS.has(s as BoardSlotStamp) ? (s as BoardSlotStamp) : 'none'));
  }
  if (Array.isArray(raw.connections)) {
    clean.connections = raw.connections.filter((c): c is BoardConnection =>
      isObject(c) &&
      typeof c.id === 'string' &&
      Number.isInteger(c.positionA) &&
      Number.isInteger(c.positionB) &&
      (c.positionA as number) >= 0 &&
      (c.positionA as number) < board.length &&
      (c.positionB as number) >= 0 &&
      (c.positionB as number) < board.length &&
      c.positionA !== c.positionB
    );
  } else {
    clean.connections = [];
  }
  clean.sourceDamage = sanitizeNumberRecord(raw.sourceDamage);
  clean.sourceCoins = sanitizeNumberRecord(raw.sourceCoins);
  clean.sourceTriggers = sanitizeNumberRecord(raw.sourceTriggers, { integer: true });
  if (raw.horizonStickyCleared !== undefined) {
    clean.horizonStickyCleared = clampInt(raw.horizonStickyCleared, 0, 0, 1_000_000);
  }
  if (raw.horizonStickyDmgPct !== undefined) {
    clean.horizonStickyDmgPct = clampFinite(raw.horizonStickyDmgPct, 0, 0, 1_000_000);
  }
  clean.lastChain = Array.isArray(raw.lastChain) ? clean.lastChain : [];
  clean.matchHistory = Array.isArray(raw.matchHistory) ? clean.matchHistory : [];
  clean.findTimesMs = Array.isArray(raw.findTimesMs)
    ? raw.findTimesMs.filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0)
    : [];
  clean.lastMatchedSlots = Array.isArray(raw.lastMatchedSlots)
    ? raw.lastMatchedSlots.filter((v): v is number => Number.isInteger(v) && v >= 0 && v < board.length)
    : [];
  return clean;
};

/**
 * Total-function validator & sanitizer for a saved Summit Peak run envelope (`{ v: 1, run, fight }`).
 *
 * Rejects structurally broken/unplayable saves with `null` (never throws), strips all
 * `Object.prototype` pollution keys (`__proto__`, `constructor`, `prototype`), validates every
 * weapon/relic/weaponSlot/deck card against live catalogs, migrates legacy duplicate weapon
 * slots into Lv 1..5 levels, and clamps numeric ranges (`hearts <= maxHearts`, `foeHp <= foeMaxHp`,
 * finite non-negative counters).
 */
export function sanitizeLabRun(raw: unknown): SavedLabRun | null {
  if (!isObject(raw) || raw.v !== VERSION || !isObject(raw.run)) return null;
  const r = raw.run;

  if (typeof r.runId !== 'string' || r.runId.length === 0) return null;
  if (typeof r.fighter !== 'string' || !VALID_FIGHTERS.has(r.fighter)) return null;
  if (typeof r.phase !== 'string' || !VALID_PHASES.has(r.phase as LabRunState['phase'])) return null;
  if (typeof r.floor !== 'number' || !Number.isFinite(r.floor) || r.floor < 1) return null;
  if (typeof r.seed !== 'number' || !Number.isFinite(r.seed)) return null;
  if (typeof r.rngState !== 'number' || !Number.isFinite(r.rngState)) return null;
  if (typeof r.maxHearts !== 'number' || !Number.isFinite(r.maxHearts) || r.maxHearts < 1) return null;
  if (typeof r.hearts !== 'number' || !Number.isFinite(r.hearts)) return null;
  if (typeof r.coins !== 'number' || !Number.isFinite(r.coins)) return null;
  if (typeof r.hints !== 'number' || !Number.isFinite(r.hints)) return null;
  if (!Array.isArray(r.weapons) || !r.weapons.every(id => typeof id === 'string' && LAB_WEAPON_MAP.has(id))) return null;
  if (!Array.isArray(r.relics) || !r.relics.every(id => typeof id === 'string' && LAB_RELIC_MAP.has(id))) return null;
  if (!Array.isArray(r.slotPower) || !isObject(r.attrs) || !isObject(r.stats)) return null;

  let cleanWeaponSlots: LabWeaponSlot[] | undefined;
  if (r.weaponSlots !== undefined) {
    if (!Array.isArray(r.weaponSlots)) return null;
    cleanWeaponSlots = [];
    for (const s of r.weaponSlots) {
      const slot = sanitizeWeaponSlot(s);
      if (!slot) return null;
      cleanWeaponSlots.push(slot);
    }
  }

  let cleanDeck: LabDeckCard[] | undefined;
  if (r.deck !== undefined) {
    if (!Array.isArray(r.deck)) return null;
    cleanDeck = [];
    for (const c of r.deck) {
      const card = sanitizeDeckCard(c);
      if (!card) return null;
      cleanDeck.push(card);
    }
  }

  if (
    r.cairnSlot !== undefined &&
    r.cairnSlot !== null &&
    (typeof r.cairnSlot !== 'number' || !Number.isFinite(r.cairnSlot) || r.cairnSlot < 0 || r.cairnSlot >= 18)
  ) {
    return null;
  }
  if (r.dareRuntime !== undefined && r.dareRuntime !== null && !isObject(r.dareRuntime)) return null;

  const cleanRun = stripProtoKeys(r) as unknown as LabRunState;
  const cleanRunRec = cleanRun as unknown as Record<string, unknown>;
  if (r.cairnSlot === null) delete cleanRun.cairnSlot;
  if (r.dareRuntime === null) delete cleanRunRec.dareRuntime;
  cleanRun.floor = clampInt(r.floor, 1, 1, 9999);
  cleanRun.maxHearts = clampInt(r.maxHearts, 8, 1, 99);
  cleanRun.hearts = clampInt(r.hearts, 0, 0, cleanRun.maxHearts);
  cleanRun.coins = clampInt(r.coins, 0, 0, Number.MAX_SAFE_INTEGER);
  cleanRun.hints = clampInt(r.hints, 0, 0, 99);
  cleanRun.retriesLeft = clampInt(r.retriesLeft, 0, 0, 20);
  cleanRun.freeEvoTokens = clampInt(r.freeEvoTokens, 0, 0, 99);
  if (r.difficulty !== undefined && !VALID_DIFFICULTIES.has(r.difficulty as LabDifficultyId)) {
    cleanRun.difficulty = 'standard';
  }
  cleanRun.slotPower = r.slotPower.map(v => clampFinite(v, 0, 0, 1_000_000));
  if (Array.isArray(r.boardSlotStamps)) {
    cleanRun.boardSlotStamps = r.boardSlotStamps.map(s => (VALID_SLOT_STAMPS.has(s as BoardSlotStamp) ? (s as BoardSlotStamp) : 'none'));
  }
  if (typeof r.cairnSlot === 'number') {
    cleanRun.cairnSlot = clampInt(r.cairnSlot, 4, 0, 17);
  }
  // Deduplicate legacy duplicate weaponSlots/weapons into Lv 1..5 levels cleanly!
  const rawLevels: Record<string, 1 | 2 | 3 | 4 | 5> = {};
  if (isObject(r.weaponLevels)) {
    for (const k of Object.keys(r.weaponLevels)) {
      if (BLOCKED_KEYS.has(k) || !hasOwn(r.weaponLevels, k) || !LAB_WEAPON_MAP.has(k)) continue;
      const v = r.weaponLevels[k];
      if (typeof v === 'number' && Number.isFinite(v)) {
        rawLevels[k] = clampInt(v, 1, 1, 5) as 1 | 2 | 3 | 4 | 5;
      }
    }
  }
  const dedupedSlots: LabWeaponSlot[] = [];
  const slotIdxById = new Map<string, number>();
  const sourceSlots: LabWeaponSlot[] =
    cleanWeaponSlots && cleanWeaponSlots.length > 0
      ? cleanWeaponSlots
      : cleanRun.weapons.map((id, i) => ({ uid: `ws-${i}-${id}`, id, level: rawLevels[id] ?? 1 }));
  for (const s of sourceSlots) {
    const existingIdx = slotIdxById.get(s.id);
    if (existingIdx !== undefined) {
      const prev = dedupedSlots[existingIdx];
      const nextLv = clampInt((prev.level ?? 1) + (s.level ?? 1), 1, 1, 5) as 1 | 2 | 3 | 4 | 5;
      dedupedSlots[existingIdx] = {
        ...prev,
        level: nextLv,
        ...(prev.evolvedBranch || s.evolvedBranch ? { evolvedBranch: prev.evolvedBranch ?? s.evolvedBranch } : {}),
      };
    } else {
      slotIdxById.set(s.id, dedupedSlots.length);
      const lv = clampInt(Math.max(s.level ?? 1, rawLevels[s.id] ?? 1), 1, 1, 5) as 1 | 2 | 3 | 4 | 5;
      dedupedSlots.push({ ...s, level: lv });
    }
  }
  cleanRun.weapons = dedupedSlots.map(s => s.id);
  cleanRun.weaponSlots = dedupedSlots;
  cleanRun.weaponLevels = Object.fromEntries(dedupedSlots.map(s => [s.id, (s.level ?? 1) as 1 | 2 | 3 | 4 | 5]));
  if (cleanDeck !== undefined) cleanRun.deck = cleanDeck;

  const heldWeaponSet = new Set<string>(cleanRun.weapons);
  if (Array.isArray(r.evolvedWeapons)) {
    cleanRun.evolvedWeapons = [...new Set(r.evolvedWeapons.filter((id): id is string => typeof id === 'string' && heldWeaponSet.has(id)))];
  } else {
    cleanRun.evolvedWeapons = [];
  }
  if (isObject(r.evolvedBranches)) {
    const branches: Record<string, 'A' | 'B'> = {};
    for (const k of Object.keys(r.evolvedBranches)) {
      if (BLOCKED_KEYS.has(k) || !hasOwn(r.evolvedBranches, k)) continue;
      const b = r.evolvedBranches[k];
      if (LAB_WEAPON_MAP.has(k) && (b === 'A' || b === 'B')) branches[k] = b;
    }
    cleanRun.evolvedBranches = branches;
  }
  if (isObject(r.weaponMastery)) {
    cleanRun.weaponMastery = sanitizeNumberRecord(r.weaponMastery, { allowKey: k => LAB_WEAPON_MAP.has(k), integer: true });
  }
  if (Array.isArray(r.activeDares)) {
    cleanRun.activeDares = [...new Set(r.activeDares.filter((id): id is CrimsonDareId => typeof id === 'string' && LAB_CRIMSON_DARE_MAP.has(id)))];
  }
  if (r.prismVeilNextFloor !== undefined) {
    cleanRun.prismVeilNextFloor = clampInt(r.prismVeilNextFloor, -1, -1, 9999);
  }
  if (isObject(r.challengeProgress)) {
    cleanRun.challengeProgress = sanitizeNumberRecord(r.challengeProgress, {
      allowKey: k => VALID_CHALLENGES.has(k),
      integer: true,
    }) as Partial<Record<BigBrainChallengeId, number>>;
  }

  cleanRun.attrs = sanitizeRunAttrs(r.attrs);
  cleanRun.stats = sanitizeRunStats(r.stats);
  if (r.horizonStickyCleared !== undefined) {
    cleanRun.horizonStickyCleared = clampInt(r.horizonStickyCleared, 0, 0, 1_000_000);
  }
  if (r.horizonStickyDmgPct !== undefined) {
    cleanRun.horizonStickyDmgPct = clampFinite(r.horizonStickyDmgPct, 0, 0, 1_000_000);
  }
  if (isObject(cleanRun.floorEntrySnapshot)) {
    const rawSnap = cleanRun.floorEntrySnapshot as unknown as Record<string, unknown>;
    if (rawSnap.horizonStickyCleared !== undefined) {
      cleanRun.floorEntrySnapshot.horizonStickyCleared = clampInt(rawSnap.horizonStickyCleared, 0, 0, 1_000_000);
    }
    if (rawSnap.horizonStickyDmgPct !== undefined) {
      cleanRun.floorEntrySnapshot.horizonStickyDmgPct = clampFinite(rawSnap.horizonStickyDmgPct, 0, 0, 1_000_000);
    }
  }
  if (isObject(r.lastFloorSourceDamage)) cleanRun.lastFloorSourceDamage = sanitizeNumberRecord(r.lastFloorSourceDamage);
  if (isObject(r.lastFloorSourceCoins)) cleanRun.lastFloorSourceCoins = sanitizeNumberRecord(r.lastFloorSourceCoins);
  if (isObject(r.lastFloorSourceTriggers)) cleanRun.lastFloorSourceTriggers = sanitizeNumberRecord(r.lastFloorSourceTriggers, { integer: true });

  if (r.pendingTreasure !== undefined && r.pendingTreasure !== null) {
    cleanRun.pendingTreasure = sanitizePendingTreasure(r.pendingTreasure);
  }
  if (r.shop !== null && r.shop !== undefined) {
    if (!isObject(r.shop) || !Array.isArray(r.shop.offers)) {
      cleanRun.shop = null;
    } else {
      const offers: LabShopOffer[] = [];
      for (const o of r.shop.offers) {
        const cleanOffer = sanitizeShopOffer(o);
        if (cleanOffer) offers.push(cleanOffer);
      }
      const rawOdds = Array.isArray(r.shop.rarityOdds) && r.shop.rarityOdds.length === 4
        ? r.shop.rarityOdds.map(v => clampInt(v, 0, 0, 100))
        : null;
      const rarityOdds: readonly [number, number, number, number] =
        rawOdds && rawOdds.reduce((a, b) => a + b, 0) > 0
          ? [rawOdds[0], rawOdds[1], rawOdds[2], rawOdds[3]]
          : [70, 22, 7, 1];
      cleanRun.shop = {
        ...stripProtoKeys(r.shop),
        offers,
        rarityOdds,
        rerollCost: clampInt(r.shop.rerollCost, 5, 0, 10_000),
        rerolls: clampInt(r.shop.rerolls, 0, 0, 10_000),
        freeRerollsLeft: clampInt(r.shop.freeRerollsLeft, 0, 0, 99),
        ...(r.shop.baseFreeRerolls !== undefined
          ? { baseFreeRerolls: clampInt(r.shop.baseFreeRerolls, 0, 0, 99) }
          : null),
        slotForgeCount: clampInt(r.shop.slotForgeCount, 0, 0, 10_000),
        linkForgeCount: clampInt(r.shop.linkForgeCount, 0, 0, 10_000),
      } as LabRunState['shop'];
    }
  }
  if (Array.isArray(r.lockedShopOffers)) {
    cleanRun.lockedShopOffers = r.lockedShopOffers.map(sanitizeShopOffer).filter((o): o is LabShopOffer => o !== null);
  } else {
    cleanRun.lockedShopOffers = [];
  }

  const cleanFight = raw.fight !== undefined && raw.fight !== null ? sanitizeFight(raw.fight) : null;
  if (raw.fight !== undefined && raw.fight !== null && cleanFight === null) return null;

  if (cleanRun.phase === 'fight') {
    return cleanFight && cleanFight.status === 'playing' ? { run: cleanRun, fight: cleanFight } : null;
  }
  // With a chest to open, the Shop is not stocked yet.
  if (cleanRun.phase === 'shop') {
    return cleanRun.shop || cleanRun.pendingTreasure ? { run: cleanRun, fight: null } : null;
  }
  return cleanRun.phase === 'victory' || cleanRun.phase === 'defeat' ? { run: cleanRun, fight: cleanFight } : null;
}

/** Can this climb go on? A lost one with no tries left cannot. */
export const labRunGoesOn = (run: LabRunState): boolean =>
  run.phase === 'fight' || run.phase === 'shop' || run.phase === 'victory' || (run.phase === 'defeat' && (run.retriesLeft ?? 0) > 0);

const quarantineUnreadableRun = (rawText: string): void => {
  try {
    storage.set(LAB_RUN_UNREADABLE_KEY, rawText);
  } catch (err) {
    reportLabStorageError('quarantineLabRun', err);
  }
};

const normalizeFightForSave = (fight: LabFightState | null, phase: LabRunState['phase']): LabFightState | null => {
  if (phase === 'shop' || !fight) return null;
  if (!fight.board.some(c => c.selected)) return fight;
  return {
    ...fight,
    board: fight.board.map(c => (c.selected ? { ...c, selected: false } : c)),
  };
};

/**
 * Strips ONLY non-gameplay verbose chain-step history bloat so deep Endless runs (Floors 6–50+ with
 * 100+ chain steps per floor) stay compact (~40–60 KB) without losing a single bit of combat, board,
 * deck, shop, relic, weapon, damage-story, or retry state.
 */
export function compactSavedLabRun(
  run: LabRunState,
  fight: LabFightState | null,
  level: 'soft' | 'aggressive' = 'soft'
): { v: number; run: LabRunState; fight: LabFightState | null } {
  const cleanFight = normalizeFightForSave(fight, run.phase);
  const compactEntrySnapshot = run.floorEntrySnapshot
    ? {
        ...run.floorEntrySnapshot,
        stats: run.floorEntrySnapshot.stats
          ? {
              ...run.floorEntrySnapshot.stats,
              activeShopLog: null,
              lastShopLog: null,
            }
          : run.floorEntrySnapshot.stats,
      }
    : run.floorEntrySnapshot;

  const compactRun: LabRunState = {
    ...run,
    floorEntrySnapshot: compactEntrySnapshot,
    lastFloorHistory:
      level === 'aggressive'
        ? []
        : (run.lastFloorHistory ?? []).map(rec => (rec.steps.length > 0 ? { ...rec, steps: [] } : rec)),
    ...(level === 'aggressive'
      ? {
          stats: {
            ...run.stats,
            lastShopLog: null,
          },
        }
      : null),
  };

  let compactFight: LabFightState | null = cleanFight;
  if (cleanFight) {
    compactFight = {
      ...cleanFight,
      lastChain: [],
      matchHistory:
        level === 'aggressive'
          ? []
          : cleanFight.matchHistory.map((rec, idx) =>
              idx === cleanFight.matchHistory.length - 1
                ? rec.steps.length > 24
                  ? { ...rec, steps: rec.steps.slice(0, 24) }
                  : rec
                : rec.steps.length > 0
                  ? { ...rec, steps: [] }
                  : rec
            ),
    };
  }

  return { v: VERSION, run: compactRun, fight: compactFight };
}

const readStoredEnvelopeMeta = (): StoredLabRunEnvelopeMeta | null => {
  try {
    const raw = storage.getString(LAB_RUN_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as {
      run?: { runId?: unknown };
      rev?: unknown;
      savedAt?: unknown;
      writerId?: unknown;
    } | null;
    if (!parsed || typeof parsed !== 'object' || !parsed.run || typeof parsed.run.runId !== 'string') {
      return null;
    }
    return {
      runId: parsed.run.runId,
      rev: typeof parsed.rev === 'number' && Number.isFinite(parsed.rev) ? Math.max(0, Math.floor(parsed.rev)) : 0,
      savedAt: typeof parsed.savedAt === 'number' && Number.isFinite(parsed.savedAt) ? parsed.savedAt : 0,
      writerId: typeof parsed.writerId === 'string' && parsed.writerId.length > 0 ? parsed.writerId : null,
    };
  } catch {
    return null;
  }
};

export function saveLabRun(run: LabRunState, fight: LabFightState | null, opts?: SaveLabRunOptions): boolean {
  if (!labRunGoesOn(run)) { clearLabRun(); return true; }

  const existing = readStoredEnvelopeMeta();
  const knownRunMeta = getKnownRunMeta();
  // Multi-tab / iPad Split-View stale-write guard: never let a background/older tab clobber
  // a strictly newer revision of the same climb or a newer climb started in another tab.
  if (!opts?.force && existing && existing.writerId && existing.writerId !== currentWriterId) {
    const knownForSameRun = knownRunMeta?.runId === run.runId ? knownRunMeta.rev : 0;
    if (existing.runId === run.runId && existing.rev > knownForSameRun) {
      return false;
    }
    if (existing.runId !== run.runId && knownRunMeta && existing.savedAt > knownRunMeta.savedAt) {
      return false;
    }
  }

  const nextRev =
    existing && existing.runId === run.runId
      ? Math.max(existing.rev, knownRunMeta?.runId === run.runId ? knownRunMeta.rev : 0) + 1
      : (knownRunMeta?.runId === run.runId ? knownRunMeta.rev : 0) + 1;
  const savedAt = Math.max(Date.now(), (existing?.savedAt ?? 0) + 1);
  const envelopeMeta = { savedAt, rev: nextRev, writerId: currentWriterId };

  const normalizedFight = normalizeFightForSave(fight, run.phase);
  const fullPayload = JSON.stringify({ v: VERSION, ...envelopeMeta, run, fight: normalizedFight });
  const makeCompact = (level: 'soft' | 'aggressive'): string => {
    const compact = compactSavedLabRun(run, normalizedFight, level);
    return JSON.stringify({ ...compact, ...envelopeMeta });
  };
  const initialPayload =
    fullPayload.length > COMPACT_SAVE_THRESHOLD_BYTES ? makeCompact('soft') : fullPayload;

  let lastErr: unknown = null;
  const tryWrite = (payload: string): boolean => {
    try {
      storage.set(LAB_RUN_KEY, payload);
      setKnownRunMeta({ runId: run.runId, rev: nextRev, savedAt });
      clearLastLabStorageError();
      notifyLabRunChanged();
      return true;
    } catch (err) {
      lastErr = err;
      return false;
    }
  };

  // Attempt 1: direct write (already soft-compacted if deep Endless history exceeded 140 KB).
  if (tryWrite(initialPayload)) return true;

  // Attempt 2 (Quota Rescue): evict disposable analytics, retired history & expired Co-Op snapshots, then retry.
  evictDisposableStorageCaches(storage, { aggressive: false, excludeKey: LAB_RUN_KEY });
  if (tryWrite(initialPayload)) return true;

  // Attempt 3: soft-compact payload if Attempt 1/2 tried the full uncompacted payload.
  const softPayload = initialPayload === fullPayload ? makeCompact('soft') : initialPayload;
  if (softPayload !== initialPayload && tryWrite(softPayload)) return true;

  // Attempt 4 (Last-Resort Quota Rescue): evict queued analytics, stale Co-Op snapshots & aggressively compact history.
  evictDisposableStorageCaches(storage, { aggressive: true, excludeKey: LAB_RUN_KEY });
  const aggressivePayload = makeCompact('aggressive');
  if (tryWrite(aggressivePayload)) return true;

  reportLabStorageError('saveLabRun', lastErr);
  return false;
}

export function loadLabRun(): SavedLabRun | null {
  let rawText: string | undefined;
  try {
    rawText = storage.getString(LAB_RUN_KEY);
  } catch (err) {
    reportLabStorageError('loadLabRun', err);
    return null;
  }
  if (!rawText) {
    setKnownRunMeta(null);
    return null;
  }
  const trimmed = rawText.trim();
  if (!trimmed || trimmed === 'null') {
    setKnownRunMeta(null);
    return null;
  }

  try {
    const parsed: unknown = JSON.parse(rawText);
    const sanitized = sanitizeLabRun(parsed);
    if (!sanitized) {
      quarantineUnreadableRun(rawText);
      return null;
    }
    if (isObject(parsed)) {
      const rev = typeof parsed.rev === 'number' && Number.isFinite(parsed.rev) ? Math.max(0, Math.floor(parsed.rev)) : 0;
      const savedAt = typeof parsed.savedAt === 'number' && Number.isFinite(parsed.savedAt) ? parsed.savedAt : 0;
      setKnownRunMeta({ runId: sanitized.run.runId, rev, savedAt });
    }
    return sanitized;
  } catch {
    quarantineUnreadableRun(rawText);
    return null;
  }
}

export function clearLabRun(): void {
  setKnownRunMeta(null);
  safeStorageRemove(storage, LAB_RUN_KEY);
  notifyLabRunChanged();
}
