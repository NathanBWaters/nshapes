/**
 * Offline-First MMKV Store & Sync Queue for Item Feedback.
 * Saves/clears update local state immediately and flush to SocialHub asynchronously.
 */
import { useEffect, useState } from 'react';
import { CURRENT_BALANCE_ERA_ID } from '@/analytics/currentBalanceEra';
import { SocialProfileStorage } from '@/social/profile';
import type { SocialClientOptions } from '@/social/client';
import { subscribeAppActive } from '@/utils/appLifecycle';
import { storage } from '@/utils/storage';
import { version as APP_VERSION } from '../../package.json';
import { lookupFeedbackItem } from './catalog';
import { deleteMyFeedbackRemote, fetchMyFeedbackRemote, submitItemFeedbackRemote } from './client';
import {
  FEEDBACK_MAX_NOTE_LENGTH, feedbackItemKey, sanitizeFeedbackAuthorName,
  sanitizeFeedbackTags, sanitizeFeedbackText,
  type FeedbackFightContext, type FeedbackLedgerEntry, type FeedbackTagId,
  type FeedbackTargetType, type FeedbackVerdict, type ItemFeedbackEntry, type SubmitItemFeedbackRequest,
} from './protocol';

const KEYS = {
  entries: 'trioevo_item_feedback_entries_v1',
  pending: 'trioevo_item_feedback_pending_v1',
  authorName: 'trioevo_item_feedback_author_v1',
} as const;

type PendingMutation =
  | { kind: 'upsert'; key: string; payload: SubmitItemFeedbackRequest; queuedAt: number; seq?: number }
  | { kind: 'delete'; key: string; targetType: FeedbackTargetType; targetId: string; queuedAt: number; seq?: number };

export interface FeedbackStoreSnapshot {
  entriesByKey: Readonly<Record<string, ItemFeedbackEntry>>;
  pendingCount: number;
  authorName: string;
  syncing: boolean;
  lastSyncedAt: number | null;
}

export interface SaveLocalFeedbackInput {
  targetType: FeedbackTargetType;
  targetId: string;
  verdict: FeedbackVerdict;
  tags: readonly FeedbackTagId[];
  note: string;
  fightContext?: FeedbackFightContext;
}

const createState = () => ({
  entries: {} as Record<string, ItemFeedbackEntry>,
  pending: {} as Record<string, PendingMutation>,
  customAuthor: '',
  syncing: false,
  lastSyncedAt: null as number | null,
  loaded: false,
  cachedSnapshot: null as FeedbackStoreSnapshot | null,
  mutationSeq: 0,
  inFlightFlush: null as Promise<number> | null,
  reflushRequested: false,
  reflushOpts: undefined as SocialClientOptions | undefined,
});

let st = createState();
let lifecycleUnsub: (() => void) | null = null;
let lifecycleRefCount = 0;
const listeners = new Set<() => void>();

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  Boolean(v) && typeof v === 'object' && !Array.isArray(v);

function loadRecord<T>(storageKey: string, mapEntry: (v: Record<string, unknown>) => T | null): Record<string, T> {
  try {
    const raw = storage.getString(storageKey);
    const parsed = raw ? (JSON.parse(raw) as unknown) : null;
    if (!isPlainObject(parsed)) return {};
    const clean: Record<string, T> = {};
    for (const [k, v] of Object.entries(parsed)) {
      const mapped = isPlainObject(v) ? mapEntry(v) : null;
      if (mapped !== null) clean[k] = mapped;
    }
    return clean;
  } catch {
    return {};
  }
}

const persistVal = (key: string, val: unknown) => {
  try { storage.set(key, typeof val === 'string' ? val : JSON.stringify(val)); } catch { /* non-fatal */ }
};

function emit(): void {
  st.cachedSnapshot = null;
  listeners.forEach(fn => { try { fn(); } catch { /* resilient */ } });
}

function persistAndEmit(includePending = true): void {
  persistVal(KEYS.entries, st.entries);
  if (includePending) persistVal(KEYS.pending, st.pending);
  emit();
}

function ensureLoaded(): void {
  if (st.loaded) return;
  st.loaded = true;
  st.entries = loadRecord<ItemFeedbackEntry>(KEYS.entries, v => {
    if (typeof v.targetType !== 'string' || typeof v.targetId !== 'string' || typeof v.verdict !== 'string' || typeof v.status !== 'string') {
      return null;
    }
    const e = v as unknown as ItemFeedbackEntry;
    return { ...e, tags: Array.isArray(e.tags) ? e.tags : [], note: typeof e.note === 'string' ? e.note : '' };
  });
  st.pending = loadRecord<PendingMutation>(KEYS.pending, v =>
    (v.kind === 'upsert' || v.kind === 'delete') && typeof v.key === 'string' && typeof v.queuedAt === 'number' && Number.isFinite(v.queuedAt)
      ? (v as unknown as PendingMutation)
      : null,
  );
  try {
    const raw = storage.getString(KEYS.authorName);
    st.customAuthor = typeof raw === 'string' ? raw : '';
  } catch {
    st.customAuthor = '';
  }
}

export function buildFallbackLedgerEntry(entry: ItemFeedbackEntry, id: string): FeedbackLedgerEntry {
  return {
    id, round: 1, verdict: entry.verdict, tags: entry.tags, note: entry.note,
    copySnapshot: entry.copySnapshot, appVersion: entry.appVersion, balanceEra: entry.balanceEra,
    submittedAt: entry.updatedAt, agentReply: entry.agentReply ?? '',
    resolvedInVersion: entry.resolvedInVersion ?? '', resolvedAt: entry.updatedAt,
  };
}

export function resolveFeedbackAuthorName(): string {
  ensureLoaded();
  if (st.customAuthor.trim()) return st.customAuthor.trim();
  const profile = SocialProfileStorage.load();
  return profile?.displayName?.trim() || 'Player';
}

export function setFeedbackAuthorName(name: string): string {
  ensureLoaded();
  st.customAuthor = sanitizeFeedbackAuthorName(name, '');
  persistVal(KEYS.authorName, st.customAuthor);
  emit();
  return resolveFeedbackAuthorName();
}

export function getFeedbackSnapshot(): FeedbackStoreSnapshot {
  ensureLoaded();
  st.cachedSnapshot ??= {
    entriesByKey: { ...st.entries },
    pendingCount: Object.keys(st.pending).length,
    authorName: resolveFeedbackAuthorName(),
    syncing: st.syncing,
    lastSyncedAt: st.lastSyncedAt,
  };
  return st.cachedSnapshot;
}

export const getFeedbackForItem = (targetType: FeedbackTargetType, targetId: string): ItemFeedbackEntry | undefined => {
  ensureLoaded();
  return st.entries[feedbackItemKey(targetType, targetId)];
};

export function subscribeFeedbackStore(listener: () => void): () => void {
  ensureLoaded();
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function startFeedbackSyncLifecycle(opts?: SocialClientOptions): () => void {
  ensureLoaded();
  lifecycleRefCount += 1;
  lifecycleUnsub ??= subscribeAppActive(active => {
    if (active && Object.keys(st.pending).length > 0) void flushPendingFeedback(opts);
  });
  let released = false;
  return () => {
    if (released) return;
    released = true;
    lifecycleRefCount = Math.max(0, lifecycleRefCount - 1);
    if (lifecycleRefCount === 0) {
      lifecycleUnsub?.();
      lifecycleUnsub = null;
    }
  };
}

export function saveItemFeedback(input: SaveLocalFeedbackInput, opts?: SocialClientOptions): ItemFeedbackEntry {
  ensureLoaded();
  const key = feedbackItemKey(input.targetType, input.targetId);
  const existing = st.entries[key];
  const catalogItem = lookupFeedbackItem(input.targetType, input.targetId);
  const now = Date.now();
  const profile = SocialProfileStorage.load();
  const code = profile?.friendCode ?? '';
  const shared = {
    targetType: input.targetType,
    targetId: input.targetId,
    targetName: catalogItem?.name ?? existing?.targetName ?? input.targetId,
    ...(catalogItem?.parentId ? { parentId: catalogItem.parentId } : {}),
    playerCode: code,
    authorName: resolveFeedbackAuthorName(),
    verdict: input.verdict,
    tags: sanitizeFeedbackTags(input.tags),
    note: sanitizeFeedbackText(input.note, FEEDBACK_MAX_NOTE_LENGTH),
    copySnapshot: catalogItem?.copySnapshot ?? existing?.copySnapshot ?? '',
    appVersion: APP_VERSION,
    balanceEra: CURRENT_BALANCE_ERA_ID,
  };
  const payload: SubmitItemFeedbackRequest = { ...shared, ...(input.fightContext ? { fightContext: input.fightContext } : {}) };
  const carriedHistory = existing?.history?.length
    ? [...existing.history]
    : existing?.status === 'addressed' ? [buildFallbackLedgerEntry(existing, `local-hist:${existing.id}:1`)] : [];
  const fightContext = input.fightContext ?? existing?.fightContext;

  const localEntry: ItemFeedbackEntry = {
    ...shared,
    id: existing?.id ?? `local:${key}`,
    playerId: existing?.playerId ?? profile?.playerId ?? 'local',
    ...(fightContext ? { fightContext } : {}),
    status: 'open',
    ...(carriedHistory.length > 0 ? { history: carriedHistory } : {}),
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };

  st.entries = { ...st.entries, [key]: localEntry };
  st.pending = { ...st.pending, [key]: { kind: 'upsert', key, payload, queuedAt: now, seq: ++st.mutationSeq } };
  persistAndEmit();
  void flushPendingFeedback(opts);
  return localEntry;
}

export function clearItemFeedback(targetType: FeedbackTargetType, targetId: string, opts?: SocialClientOptions): void {
  ensureLoaded();
  const key = feedbackItemKey(targetType, targetId);
  const nextEntries = { ...st.entries };
  delete nextEntries[key];
  st.entries = nextEntries;
  st.pending = { ...st.pending, [key]: { kind: 'delete', key, targetType, targetId, queuedAt: Date.now(), seq: ++st.mutationSeq } };
  persistAndEmit();
  void flushPendingFeedback(opts);
}

const isSameMut = (cur: PendingMutation | undefined, target: PendingMutation): boolean =>
  Boolean(cur && cur.kind === target.kind && cur.queuedAt === target.queuedAt && cur.seq === target.seq);

function settlePending(mut: PendingMutation, serverEntry?: ItemFeedbackEntry): void {
  if (!isSameMut(st.pending[mut.key], mut)) return;
  const nextPending = { ...st.pending };
  delete nextPending[mut.key];
  st.pending = nextPending;
  if (serverEntry) st.entries = { ...st.entries, [mut.key]: serverEntry };
}

async function runFlushPass(opts?: SocialClientOptions): Promise<number> {
  const items = Object.values(st.pending);
  if (items.length === 0) return 0;
  let flushed = 0;
  for (const mut of items) {
    if (!isSameMut(st.pending[mut.key], mut)) continue;
    if (mut.kind === 'upsert') {
      const res = await submitItemFeedbackRemote(mut.payload, opts);
      if (res?.entry) { flushed += 1; settlePending(mut, res.entry); }
    } else if (await deleteMyFeedbackRemote(mut.targetType, mut.targetId, opts)) {
      flushed += 1;
      settlePending(mut);
    }
  }
  if (flushed > 0) {
    st.lastSyncedAt = Date.now();
    persistAndEmit();
  }
  return flushed;
}

export async function flushPendingFeedback(opts?: SocialClientOptions): Promise<number> {
  ensureLoaded();
  if (st.inFlightFlush) {
    st.reflushRequested = true;
    if (opts) st.reflushOpts = opts;
    return st.inFlightFlush;
  }
  const run = (async () => {
    let total = 0;
    let currentOpts = opts;
    try {
      while (true) {
        st.reflushRequested = false;
        total += await runFlushPass(currentOpts);
        if (!st.reflushRequested) break;
        currentOpts = st.reflushOpts ?? currentOpts;
        st.reflushOpts = undefined;
      }
      return total;
    } finally {
      st.inFlightFlush = null;
      st.reflushRequested = false;
      st.reflushOpts = undefined;
    }
  })();
  st.inFlightFlush = run;
  return run;
}

export async function syncMyFeedbackFromServer(opts?: SocialClientOptions): Promise<boolean> {
  ensureLoaded();
  if (st.syncing) return false;
  st.syncing = true;
  emit();
  try {
    await flushPendingFeedback(opts);
    const remote = await fetchMyFeedbackRemote(opts);
    if (!remote) return false;
    const merged = { ...st.entries };
    const remoteKeys = new Set<string>();
    for (const entry of remote.entries) {
      const key = feedbackItemKey(entry.targetType, entry.targetId);
      remoteKeys.add(key);
      if (!st.pending[key]) merged[key] = entry;
    }
    for (const [key, entry] of Object.entries(merged)) {
      if (!st.pending[key] && !entry.id.startsWith('local:') && !remoteKeys.has(key)) delete merged[key];
    }
    st.entries = merged;
    st.lastSyncedAt = Date.now();
    persistVal(KEYS.entries, st.entries);
    return true;
  } finally {
    st.syncing = false;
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
  lifecycleUnsub?.();
  lifecycleUnsub = null;
  lifecycleRefCount = 0;
  st = createState();
}
