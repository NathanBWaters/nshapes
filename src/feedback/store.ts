/**
 * Offline-First MMKV Store & Sync Queue for Item Feedback.
 *
 * - Saving or clearing a note updates local state immediately (0ms UI latency).
 * - Unsynced mutations persist in MMKV and flush automatically to SocialHub
 *   whenever online or when the app foregrounds (via `subscribeAppActive`).
 * - Server merges bring back cross-device edits and `addressed` agent replies
 *   without clobbering locally queued offline changes.
 */
import { useEffect, useState } from 'react';
import { CURRENT_BALANCE_ERA_ID } from '@/analytics/balanceEras';
import { playerCode } from '@/analytics/posthog';
import { SocialProfileStorage } from '@/social/profile';
import type { SocialClientOptions } from '@/social/client';
import { subscribeAppActive } from '@/utils/appLifecycle';
import { storage } from '@/utils/storage';
import { version as APP_VERSION } from '../../package.json';
import { lookupFeedbackItem } from './catalog';
import {
  deleteMyFeedbackRemote,
  fetchMyFeedbackRemote,
  submitItemFeedbackRemote,
} from './client';
import {
  feedbackItemKey,
  sanitizeFeedbackAuthorName,
  sanitizeFeedbackTags,
  sanitizeFeedbackText,
  FEEDBACK_MAX_NOTE_LENGTH,
  type FeedbackFightContext,
  type FeedbackTagId,
  type FeedbackTargetType,
  type FeedbackVerdict,
  type ItemFeedbackEntry,
  type SubmitItemFeedbackRequest,
} from './protocol';

const KEYS = {
  entries: 'nshapes_item_feedback_entries_v1',
  pending: 'nshapes_item_feedback_pending_v1',
  authorName: 'nshapes_item_feedback_author_v1',
} as const;

type PendingMutation =
  | { kind: 'upsert'; key: string; payload: SubmitItemFeedbackRequest; queuedAt: number }
  | { kind: 'delete'; key: string; targetType: FeedbackTargetType; targetId: string; queuedAt: number };

export interface FeedbackStoreSnapshot {
  entriesByKey: Readonly<Record<string, ItemFeedbackEntry>>;
  pendingCount: number;
  authorName: string;
  syncing: boolean;
  lastSyncedAt: number | null;
}

type Listener = () => void;

let entriesMap: Record<string, ItemFeedbackEntry> = {};
let pendingMap: Record<string, PendingMutation> = {};
let customAuthorName = '';
let syncing = false;
let lastSyncedAt: number | null = null;
let loaded = false;
let lifecycleUnsub: (() => void) | null = null;
let cachedSnapshot: FeedbackStoreSnapshot | null = null;
const listeners = new Set<Listener>();

function emit(): void {
  cachedSnapshot = null;
  listeners.forEach(fn => {
    try {
      fn();
    } catch {
      // keep store notifications resilient
    }
  });
}

function ensureLoaded(): void {
  if (loaded) return;
  loaded = true;
  try {
    const rawEntries = storage.getString(KEYS.entries);
    if (rawEntries) {
      const parsed = JSON.parse(rawEntries) as Record<string, ItemFeedbackEntry>;
      if (parsed && typeof parsed === 'object') entriesMap = parsed;
    }
  } catch {
    entriesMap = {};
  }
  try {
    const rawPending = storage.getString(KEYS.pending);
    if (rawPending) {
      const parsed = JSON.parse(rawPending) as Record<string, PendingMutation>;
      if (parsed && typeof parsed === 'object') pendingMap = parsed;
    }
  } catch {
    pendingMap = {};
  }
  try {
    const rawAuthor = storage.getString(KEYS.authorName);
    if (typeof rawAuthor === 'string') customAuthorName = rawAuthor;
  } catch {
    customAuthorName = '';
  }
}

function persistEntries(): void {
  try {
    storage.set(KEYS.entries, JSON.stringify(entriesMap));
  } catch {
    // non-fatal
  }
}

function persistPending(): void {
  try {
    storage.set(KEYS.pending, JSON.stringify(pendingMap));
  } catch {
    // non-fatal
  }
}

export function resolveFeedbackAuthorName(): string {
  ensureLoaded();
  if (customAuthorName.trim()) return customAuthorName.trim();
  const profile = SocialProfileStorage.load();
  if (profile?.displayName?.trim()) return profile.displayName.trim();
  return playerCode();
}

export function setFeedbackAuthorName(name: string): string {
  ensureLoaded();
  const cleaned = sanitizeFeedbackAuthorName(name, '');
  customAuthorName = cleaned;
  try {
    storage.set(KEYS.authorName, cleaned);
  } catch {
    // non-fatal
  }
  emit();
  return resolveFeedbackAuthorName();
}

export function getFeedbackSnapshot(): FeedbackStoreSnapshot {
  ensureLoaded();
  if (!cachedSnapshot) {
    cachedSnapshot = {
      entriesByKey: { ...entriesMap },
      pendingCount: Object.keys(pendingMap).length,
      authorName: resolveFeedbackAuthorName(),
      syncing,
      lastSyncedAt,
    };
  }
  return cachedSnapshot;
}

export function getFeedbackForItem(
  targetType: FeedbackTargetType,
  targetId: string,
): ItemFeedbackEntry | undefined {
  ensureLoaded();
  return entriesMap[feedbackItemKey(targetType, targetId)];
}

export function subscribeFeedbackStore(listener: Listener): () => void {
  ensureLoaded();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function startFeedbackSyncLifecycle(opts?: SocialClientOptions): () => void {
  ensureLoaded();
  if (!lifecycleUnsub) {
    lifecycleUnsub = subscribeAppActive(active => {
      if (active && Object.keys(pendingMap).length > 0) {
        void flushPendingFeedback(opts);
      }
    });
  }
  return () => {
    lifecycleUnsub?.();
    lifecycleUnsub = null;
  };
}

export interface SaveLocalFeedbackInput {
  targetType: FeedbackTargetType;
  targetId: string;
  verdict: FeedbackVerdict;
  tags: readonly FeedbackTagId[];
  note: string;
  fightContext?: FeedbackFightContext;
}

export function saveItemFeedback(
  input: SaveLocalFeedbackInput,
  opts?: SocialClientOptions,
): ItemFeedbackEntry {
  ensureLoaded();
  const key = feedbackItemKey(input.targetType, input.targetId);
  const existing = entriesMap[key];
  const catalogItem = lookupFeedbackItem(input.targetType, input.targetId);
  const now = Date.now();
  const code = playerCode();
  const authorName = resolveFeedbackAuthorName();
  const cleanTags = sanitizeFeedbackTags(input.tags);
  const cleanNote = sanitizeFeedbackText(input.note, FEEDBACK_MAX_NOTE_LENGTH);
  const copySnapshot = catalogItem?.copySnapshot ?? existing?.copySnapshot ?? '';

  const payload: SubmitItemFeedbackRequest = {
    targetType: input.targetType,
    targetId: input.targetId,
    targetName: catalogItem?.name ?? existing?.targetName ?? input.targetId,
    ...(catalogItem?.parentId ? { parentId: catalogItem.parentId } : {}),
    playerCode: code,
    authorName,
    verdict: input.verdict,
    tags: cleanTags,
    note: cleanNote,
    copySnapshot,
    appVersion: APP_VERSION,
    balanceEra: CURRENT_BALANCE_ERA_ID,
    ...(input.fightContext ? { fightContext: input.fightContext } : {}),
  };

  // Carry forward the Change Ledger permanently when submitting follow-up feedback on an addressed item
  let carriedHistory = existing?.history ? [...existing.history] : [];
  if (existing?.status === 'addressed' && carriedHistory.length === 0) {
    carriedHistory = [
      {
        id: `local-hist:${existing.id}:1`,
        round: 1,
        verdict: existing.verdict,
        tags: existing.tags,
        note: existing.note,
        copySnapshot: existing.copySnapshot,
        appVersion: existing.appVersion,
        balanceEra: existing.balanceEra,
        submittedAt: existing.updatedAt,
        agentReply: existing.agentReply ?? '',
        resolvedInVersion: existing.resolvedInVersion ?? '',
        resolvedAt: existing.updatedAt,
      },
    ];
  }

  const localEntry: ItemFeedbackEntry = {
    id: existing?.id ?? `local:${key}`,
    targetType: input.targetType,
    targetId: input.targetId,
    targetName: payload.targetName ?? input.targetId,
    ...(payload.parentId ? { parentId: payload.parentId } : {}),
    playerId: existing?.playerId ?? `code:${code}`,
    playerCode: code,
    authorName,
    verdict: input.verdict,
    tags: cleanTags,
    note: cleanNote,
    copySnapshot,
    appVersion: APP_VERSION,
    balanceEra: CURRENT_BALANCE_ERA_ID,
    ...(input.fightContext ? { fightContext: input.fightContext } : existing?.fightContext ? { fightContext: existing.fightContext } : {}),
    status: 'open',
    ...(carriedHistory.length > 0 ? { history: carriedHistory } : {}),
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };

  entriesMap = { ...entriesMap, [key]: localEntry };
  pendingMap = { ...pendingMap, [key]: { kind: 'upsert', key, payload, queuedAt: now } };
  persistEntries();
  persistPending();
  emit();

  void flushPendingFeedback(opts);
  return localEntry;
}

export function clearItemFeedback(
  targetType: FeedbackTargetType,
  targetId: string,
  opts?: SocialClientOptions,
): void {
  ensureLoaded();
  const key = feedbackItemKey(targetType, targetId);
  const nextEntries = { ...entriesMap };
  delete nextEntries[key];
  entriesMap = nextEntries;
  pendingMap = {
    ...pendingMap,
    [key]: { kind: 'delete', key, targetType, targetId, queuedAt: Date.now() },
  };
  persistEntries();
  persistPending();
  emit();

  void flushPendingFeedback(opts);
}

export async function flushPendingFeedback(opts?: SocialClientOptions): Promise<number> {
  ensureLoaded();
  const items = Object.values(pendingMap);
  if (items.length === 0) return 0;

  let flushed = 0;
  for (const mut of items) {
    // Skip if overwritten by a newer local mutation while in flight
    const currentQueuedAt = pendingMap[mut.key]?.queuedAt;
    if (currentQueuedAt !== mut.queuedAt) continue;

    if (mut.kind === 'upsert') {
      const res = await submitItemFeedbackRemote(mut.payload, opts);
      if (res?.entry) {
        flushed += 1;
        if (pendingMap[mut.key]?.queuedAt === mut.queuedAt) {
          const nextPending = { ...pendingMap };
          delete nextPending[mut.key];
          pendingMap = nextPending;
          entriesMap = { ...entriesMap, [mut.key]: res.entry };
        }
      }
    } else {
      const ok = await deleteMyFeedbackRemote(mut.targetType, mut.targetId, opts);
      if (ok) {
        flushed += 1;
        if (pendingMap[mut.key]?.queuedAt === mut.queuedAt) {
          const nextPending = { ...pendingMap };
          delete nextPending[mut.key];
          pendingMap = nextPending;
        }
      }
    }
  }

  if (flushed > 0) {
    lastSyncedAt = Date.now();
    persistEntries();
    persistPending();
    emit();
  }
  return flushed;
}

export async function syncMyFeedbackFromServer(opts?: SocialClientOptions): Promise<boolean> {
  ensureLoaded();
  if (syncing) return false;
  syncing = true;
  emit();

  try {
    await flushPendingFeedback(opts);
    const remote = await fetchMyFeedbackRemote(opts);
    if (!remote) return false;

    const merged: Record<string, ItemFeedbackEntry> = { ...entriesMap };
    const remoteKeys = new Set<string>();
    for (const entry of remote.entries) {
      const key = feedbackItemKey(entry.targetType, entry.targetId);
      remoteKeys.add(key);
      // Never clobber an unsynced local mutation
      if (pendingMap[key]) continue;
      merged[key] = entry;
    }

    // Remove stale local-only synced entries that were deleted remotely on another device
    for (const [key, entry] of Object.entries(merged)) {
      if (!pendingMap[key] && !entry.id.startsWith('local:') && !remoteKeys.has(key)) {
        delete merged[key];
      }
    }

    entriesMap = merged;
    lastSyncedAt = Date.now();
    persistEntries();
    return true;
  } finally {
    syncing = false;
    emit();
  }
}

export function useFeedbackStore(): FeedbackStoreSnapshot {
  const [snap, setSnap] = useState<FeedbackStoreSnapshot>(() => getFeedbackSnapshot());
  useEffect(() => {
    setSnap(getFeedbackSnapshot());
    return subscribeFeedbackStore(() => setSnap(getFeedbackSnapshot()));
  }, []);
  return snap;
}

/** Test-only helper to reset in-memory store state between Jest cases. */
export function __resetFeedbackStoreForTests(): void {
  entriesMap = {};
  pendingMap = {};
  customAuthorName = '';
  syncing = false;
  lastSyncedAt = null;
  loaded = false;
  cachedSnapshot = null;
}
