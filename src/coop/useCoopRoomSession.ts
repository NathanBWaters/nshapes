/**
 * Shared Co-Op Room Session Hook & Pure Helpers (used by `useCoopLab`).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { CharacterName } from '@/types';
import { decodeCoopVfxLabel } from '@/fx/coopAllyVolley';
import type { WardrobeLoadout } from '@/rig/types';
import { hasCustomWardrobeStyle, WardrobeStorage } from '@/rig/wardrobeStore';
import { migrateCharacterName } from '@/utils/fighterMigration';
import { toFriendlyError } from '@/utils/friendlyError';
import { storage } from '@/utils/storage';
import { safeStorageSetWithRescue } from '@/utils/storageQuota';
import { getCrazyGamesUsername } from '@/platform/crazygames';
import type { CoopClientLike, CoopConnectionState, CoopDamageComparison, CoopInboundEvent, CoopPlayerDamageSeries } from './types';
import { CoopClient, type CoopClientOptions, type CoopConnectionStatus } from './client';
import {
  COOP_PLAYER_PALETTE, type CoopEmoteKind, type CoopFightSnapshot, type CoopPlayerDamageBreakdown, type CoopPlayerInfo,
  type CoopRoomSnapshot, type CoopServerMessage,
} from './protocol';

export const COOP_MAX_INBOUND_EVENTS = 60;
export const COOP_GIFT_CHARGE_MAX = 3;
export const COOP_NOTICE_DURATION_MS = 4000;
export const COOP_RESUMABLE_SESSION_TTL_MS = 6 * 60 * 60 * 1000;

export interface StoredCoopSessionBase {
  roomCode: string; playerId: string; sessionToken?: string | null;
  fighter: CharacterName; savedAt?: number; exitedAt?: number;
}
export interface SharedTimerSync { remainingMs: number; receivedAtMs: number; seq: number }

const getSessionStorage = (): Storage | null => {
  try { return typeof window !== 'undefined' && window.sessionStorage ? window.sessionStorage : null; } catch { return null; }
};

export function createCoopSessionStorage<TSession extends StoredCoopSessionBase>(opts: {
  sessionKeyPrefix: string; persistentKeyPrefix: string; ttlMs?: number;
  parseExtra?: (parsed: Partial<TSession>) => Partial<TSession>; requirePersistentTimestampOnWeb?: boolean;
}) {
  const ttlMs = opts.ttlMs ?? COOP_RESUMABLE_SESSION_TTL_MS;
  const parse = (code: string, raw: string | null | undefined): TSession | null => {
    if (!raw) return null;
    try {
      const p = JSON.parse(raw) as Partial<TSession>;
      if (!p || typeof p.playerId !== 'string' || typeof p.fighter !== 'string') return null;
      return {
        ...(opts.parseExtra ? opts.parseExtra(p) : {}),
        roomCode: code, playerId: p.playerId, sessionToken: p.sessionToken ?? null,
        fighter: migrateCharacterName(p.fighter),
        ...(typeof p.exitedAt === 'number' ? { exitedAt: p.exitedAt } : {}),
        ...(typeof p.savedAt === 'number' ? { savedAt: p.savedAt } : {}),
      } as TSession;
    } catch { return null; }
  };

  const load = (code: string): TSession | null => {
    const ss = getSessionStorage();
    if (ss) {
      try { const s = parse(code, ss.getItem(`${opts.sessionKeyPrefix}${code}`)); if (s) return s; } catch { /* ignore */ }
    }
    try {
      const persistent = parse(code, storage.getString(`${opts.persistentKeyPrefix}${code}`));
      if (!persistent) return null;
      const ts = persistent.exitedAt ?? persistent.savedAt;
      if (typeof ts === 'number' && Date.now() - ts > ttlMs) { storage.remove(`${opts.persistentKeyPrefix}${code}`); return null; }
      if (!opts.requirePersistentTimestampOnWeb || !ss || typeof ts === 'number') return persistent;
    } catch { /* ignore */ }
    return null;
  };

  const save = (session: TSession, saveOpts?: { persistent?: boolean }): void => {
    const payload = JSON.stringify(session);
    const ss = getSessionStorage();
    if (ss) { try { ss.setItem(`${opts.sessionKeyPrefix}${session.roomCode}`, payload); } catch { /* ignore */ } }
    if (saveOpts?.persistent === true || (saveOpts?.persistent !== false && !ss)) {
      safeStorageSetWithRescue(storage, `${opts.persistentKeyPrefix}${session.roomCode}`, payload, { aggressive: false });
    }
  };

  const clearPersistent = (code?: string | null): void => {
    if (code) { try { storage.remove(`${opts.persistentKeyPrefix}${code}`); } catch { /* ignore */ } }
  };

  const clear = (code?: string | null): void => {
    if (!code) return;
    const ss = getSessionStorage();
    if (ss) { try { ss.removeItem(`${opts.sessionKeyPrefix}${code}`); } catch { /* ignore */ } }
    clearPersistent(code);
  };

  const sweepExpired = (nowMs = Date.now()): number => {
    let removed = 0;
    try {
      const getAllKeys = (storage as { getAllKeys?: () => string[] }).getAllKeys;
      if (typeof getAllKeys !== 'function') return 0;
      const keys = getAllKeys();
      for (const key of keys) {
        if (!key.startsWith(opts.persistentKeyPrefix)) continue;
        const code = key.slice(opts.persistentKeyPrefix.length);
        const raw = storage.getString(key);
        const parsed = parse(code, raw);
        const ts = parsed?.exitedAt ?? parsed?.savedAt;
        const expired = !parsed || (typeof ts === 'number' ? nowMs - ts > ttlMs : Boolean(opts.requirePersistentTimestampOnWeb));
        if (expired) {
          storage.remove(key);
          removed += 1;
        }
      }
    } catch { /* ignore */ }
    return removed;
  };

  return { load, save, clear, clearPersistent, sweepExpired };
}

export const getLocalWardrobeSafe = (fighter: CharacterName): WardrobeLoadout | undefined => {
  try { const loadout = WardrobeStorage.get(fighter); return hasCustomWardrobeStyle(loadout) ? loadout : undefined; } catch { return undefined; }
};

/**
 * Resolve default Co-Op display name: explicit prop -> custom social profile name ->
 * CrazyGames `SDK.user.getUser().username` (when available) -> fighter name.
 */
export const resolveDefaultCoopDisplayName = (
  explicitName: string | undefined,
  socialProfile: { hasCustomName?: boolean; displayName?: string | null } | null | undefined,
  fallbackFighter: CharacterName,
): string =>
  explicitName?.trim() ||
  (socialProfile?.hasCustomName ? socialProfile.displayName?.trim() : '') ||
  getCrazyGamesUsername() ||
  fallbackFighter;

export const loadDefaultCoopClient = (opts: CoopClientOptions): CoopClientLike => new CoopClient(opts);

export const mapCoopConnectionStatus = (status: CoopConnectionStatus, creating: boolean): CoopConnectionState =>
  creating ? 'creating' : (status === 'connecting' || status === 'connected' || status === 'reconnecting' || status === 'error') ? status : 'idle';

export function toCoopEmoteKind(raw: string): CoopEmoteKind {
  const lower = raw.toLowerCase();
  if (lower.includes('parry')) return 'parry';
  if (lower.includes('help') || lower.includes('cage') || lower.includes('rescue')) return 'help';
  if (lower.includes('gift')) return 'gift';
  if (lower.includes('ready')) return 'ready';
  if (lower.includes('nice')) return 'nice';
  return 'cheer';
}

export function disambiguateCoopPlayerNames(players: readonly CoopPlayerInfo[]): Map<string, string> {
  const counts = new Map<string, number>();
  for (const p of players) { const base = p.name.trim() || 'Player'; counts.set(base, (counts.get(base) ?? 0) + 1); }
  const out = new Map<string, string>();
  players.forEach((p, idx) => {
    const base = p.name.trim() || 'Player';
    out.set(p.playerId, (counts.get(base) ?? 0) > 1 ? `${base} (P${idx + 1})` : p.name);
  });
  return out;
}

export const formatCoopTimeLabel = (ms: number): string => {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export function buildCoopFightComparison(
  fight: CoopFightSnapshot, players: readonly CoopPlayerInfo[], localPid: string, opts?: { filterActiveFighters?: boolean },
): CoopDamageComparison {
  let roster: CoopPlayerInfo[] = [...players];
  if (opts?.filterActiveFighters && fight.activeFighterIds?.length) {
    const activeSet = new Set(fight.activeFighterIds);
    const participating = players.filter(p => activeSet.has(p.playerId) || (fight.damageByPlayer[p.playerId] ?? 0) > 0 || (fight.setsByPlayer[p.playerId] ?? 0) > 0);
    if (participating.length > 0) roster = participating;
  }
  const displayNames = disambiguateCoopPlayerNames(roster);
  const sorted = [...roster].sort((a, b) => (a.playerId === localPid ? -1 : b.playerId === localPid ? 1 : 0));
  const series: CoopPlayerDamageSeries[] = sorted.map((p, idx) => ({
    playerId: p.playerId, name: displayNames.get(p.playerId) ?? p.name, fighter: migrateCharacterName(p.fighter),
    isLocal: p.playerId === localPid, totalDamage: fight.damageByPlayer[p.playerId] ?? 0,
    sets: fight.setsByPlayer[p.playerId] ?? 0, color: COOP_PLAYER_PALETTE[idx % COOP_PLAYER_PALETTE.length],
  }));
  const rawPts = fight.damageTimeline?.length
    ? fight.damageTimeline.map(pt => ({ ...pt, byPlayer: { ...pt.byPlayer } }))
    : [{ tMs: 0, byPlayer: {} as Record<string, number> }];
  const endMs = Math.max(1000, (fight.endedAt ?? Date.now()) - fight.startedAt, rawPts[rawPts.length - 1]?.tMs ?? 0);
  const lastPt = rawPts[rawPts.length - 1];
  if (!(lastPt && series.every(p => (lastPt.byPlayer[p.playerId] ?? 0) === p.totalDamage)) || rawPts.length < 2) {
    rawPts.push({ tMs: endMs, byPlayer: { ...fight.damageByPlayer } });
  }
  return { mode: 'fight', durationMs: endMs, players: series, points: rawPts.map(pt => ({ tMs: pt.tMs, label: formatCoopTimeLabel(pt.tMs), byPlayer: pt.byPlayer })) };
}

export function useCoopRoomSessionCore() {
  const clientRef = useRef<CoopClientLike | null>(null);
  const [snapshot, setSnapshot] = useState<CoopRoomSnapshot | null>(null);
  const snapshotRef = useRef<CoopRoomSnapshot | null>(null); snapshotRef.current = snapshot;
  const [clientStatus, setClientStatus] = useState<CoopConnectionStatus>('idle');
  const [creating, setCreating] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [roomCode, setRoomCode] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [giftCharge, setGiftCharge] = useState(0);
  const [inboundEvents, setInboundEvents] = useState<CoopInboundEvent[]>([]);
  const [lastFightComparison, setLastFightComparison] = useState<CoopDamageComparison | null>(null);
  const [lastFightBreakdowns, setLastFightBreakdowns] = useState<Record<string, CoopPlayerDamageBreakdown>>({});
  const [sharedTimerSync, setSharedTimerSync] = useState<SharedTimerSync | null>(null);

  const eventSeqRef = useRef(0);
  const timerSyncSeqRef = useRef(0);
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showNotice = useCallback((text: string) => {
    setNotice(text);
    if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = setTimeout(() => setNotice(null), COOP_NOTICE_DURATION_MS);
  }, []);

  const pushInboundEvent = useCallback((ev: CoopInboundEvent) => {
    setInboundEvents(prev => { const next = [...prev, ev]; return next.length > COOP_MAX_INBOUND_EVENTS ? next.slice(next.length - COOP_MAX_INBOUND_EVENTS) : next; });
  }, []);

  const bumpTimerSync = useCallback((remainingMs: number) => {
    setSharedTimerSync({ remainingMs, receivedAtMs: Date.now(), seq: ++timerSyncSeqRef.current });
  }, []);

  const disposeClient = useCallback(() => {
    if (clientRef.current) { clientRef.current.dispose(); clientRef.current = null; }
  }, []);

  const resetCoreState = useCallback(() => {
    setSnapshot(null); setRoomCode(null); setClientStatus('idle'); setCreating(false); setErrorMessage(null);
    setGiftCharge(0); setInboundEvents([]); setLastFightComparison(null); setLastFightBreakdowns({}); setSharedTimerSync(null);
  }, []);

  useEffect(() => () => { if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current); disposeClient(); }, [disposeClient]);

  const resolveActorName = useCallback((playerId?: string | null): string => {
    const client = clientRef.current;
    const localPid = client?.getPlayerId() ?? '';
    const snap = snapshotRef.current ?? client?.getSnapshot() ?? null;
    const names = snap?.players ? disambiguateCoopPlayerNames(snap.players) : null;
    if (playerId) {
      const found = snap?.players.find(p => p.playerId === playerId);
      if (found) return names?.get(found.playerId) ?? found.name;
    }
    const firstAlly = snap?.players.find(p => p.playerId !== localPid);
    return firstAlly ? (names?.get(firstAlly.playerId) ?? firstAlly.name) : 'Ally';
  }, []);

  const patchPlayer = (playerId: string, patch: Partial<CoopPlayerInfo>) =>
    setSnapshot(prev => prev ? { ...prev, players: prev.players.map(p => (p.playerId === playerId ? { ...p, ...patch } : p)) } : prev);

  const handleSharedServerMessage = useCallback((msg: CoopServerMessage, opts?: { requirePositiveTimerOnSync?: boolean }): boolean => {
    const client = clientRef.current;
    const localPid = client?.getPlayerId() ?? '';
    switch (msg.type) {
      case 'TIME_SYNC':
        if (!opts?.requirePositiveTimerOnSync || msg.timerSec > 0) bumpTimerSync(msg.timerRemainingMs);
        setSnapshot(prev => prev?.fight ? { ...prev, fight: { ...prev.fight, timerRemainingMs: msg.timerRemainingMs, timerSec: msg.timerSec, timerUpdatedAt: msg.serverNow, serverNow: msg.serverNow } } : prev);
        return true;
      case 'FIGHT_BREAKDOWN_UPDATED':
        setLastFightBreakdowns(prev => ({ ...prev, [msg.playerId]: msg.breakdown }));
        setSnapshot(prev => prev?.fight?.fightId === msg.fightId ? { ...prev, fight: { ...prev.fight, breakdownByPlayer: { ...(prev.fight.breakdownByPlayer ?? {}), [msg.playerId]: msg.breakdown } } } : prev);
        return true;
      case 'BOSS_DAMAGED': {
        setSnapshot(prev => {
          if (!prev?.fight) return prev;
          // Real CoopClient applies patchSnapshotFromEvent (advancing prev.seq = msg.seq) before emitting onMessage;
          // skip duplicate additive accumulation when msg.seq was already folded into prev, while still applying
          // message-only streams (e.g. test harnesses that emit BOSS_DAMAGED without an accompanying SNAPSHOT).
          if (prev.seq >= msg.seq) return prev;
          const f = prev.fight;
          const damageByPlayer = { ...f.damageByPlayer, [msg.fromPlayerId]: (f.damageByPlayer[msg.fromPlayerId] ?? 0) + msg.amount };
          const setsByPlayer = { ...f.setsByPlayer, [msg.fromPlayerId]: (f.setsByPlayer[msg.fromPlayerId] ?? 0) + 1 };
          const damageTimeline = msg.amount > 0
            ? [...(f.damageTimeline ?? [{ tMs: 0, byPlayer: {} as Record<string, number> }]), { tMs: Math.max(0, Date.now() - f.startedAt), byPlayer: damageByPlayer }]
            : f.damageTimeline;
          return { ...prev, seq: Math.max(prev.seq, msg.seq), fight: { ...f, bossHp: Math.min(f.bossHp, msg.bossHp), bossMaxHp: msg.bossMaxHp, damageByPlayer, setsByPlayer, ...(damageTimeline ? { damageTimeline } : {}) } };
        });
        if (msg.fromPlayerId && msg.fromPlayerId !== localPid && msg.amount > 0) {
          const vfxSource = decodeCoopVfxLabel(msg.label);
          pushInboundEvent({
            id: `hit-${msg.seq}-${++eventSeqRef.current}`, kind: 'ally_hit', amount: msg.amount,
            allyPlayerId: msg.fromPlayerId, allyName: resolveActorName(msg.fromPlayerId),
            isRainbow: msg.isRainbow, isBig: msg.amount >= 50 || Boolean(msg.isPerfect), ...(vfxSource ? { vfxSource } : {}),
          });
        }
        return true;
      }
      case 'PARRY_SYNC':
        setSnapshot(prev => prev?.fight ? {
          ...prev,
          fight: {
            ...prev.fight, parryPhase: msg.parryPhase, parryMsLeft: msg.parryMsLeft, parryDurationMs: msg.parryDurationMs,
            fairnessStalled: msg.fairnessStalled, parryStallsUsed: msg.parryStallsUsed, boardHasCounter: msg.boardHasCounter, totalParries: msg.totalParries,
          },
        } : prev);
        if (msg.fromPlayerId && msg.fromPlayerId !== localPid && (msg.kind === 'parry' || msg.kind === 'perfect')) {
          pushInboundEvent({
            id: `parry-${msg.seq}-${++eventSeqRef.current}`, kind: 'cross_parry', perfect: msg.kind === 'perfect',
            allyPlayerId: msg.fromPlayerId, allyName: resolveActorName(msg.fromPlayerId),
          });
        }
        return true;
      case 'SYNERGY_SYNC':
        setSnapshot(prev => (prev?.fight ? { ...prev, fight: { ...prev.fight, synergy: msg.synergy } } : prev));
        return true;
      case 'PLAYER_CAGED':
        patchPlayer(msg.playerId, { hearts: 0, caged: true, rescueProgress: msg.rescueProgress, rescueNeeded: msg.rescueNeeded });
        return true;
      case 'PLAYER_RESCUE_PROGRESS':
        patchPlayer(msg.playerId, { rescueProgress: msg.rescueProgress, rescueNeeded: msg.rescueNeeded });
        return true;
      case 'PLAYER_REVIVED': {
        patchPlayer(msg.playerId, { caged: false, hearts: msg.hearts, rescueProgress: 0 });
        const isLocal = msg.playerId === localPid;
        pushInboundEvent({
          id: `revive-${msg.seq}-${++eventSeqRef.current}`, kind: 'ally_rescued',
          allyPlayerId: msg.rescuerPlayerId ?? msg.playerId,
          rescuedName: isLocal ? (client?.getLocalPlayer()?.name ?? 'You') : resolveActorName(msg.playerId),
          rescuerName: msg.rescuerPlayerId ? resolveActorName(msg.rescuerPlayerId) : undefined,
          hearts: msg.hearts, reason: msg.reason, isLocal,
        });
        return true;
      }
      case 'EMOTE_RECEIVED':
        if (msg.fromPlayerId !== localPid) {
          pushInboundEvent({
            id: `emote-${msg.seq}-${++eventSeqRef.current}`, kind: 'ally_emote',
            emote: msg.text || msg.emote, allyPlayerId: msg.fromPlayerId, fromName: resolveActorName(msg.fromPlayerId),
          });
        }
        return true;
      case 'GIFT_RECEIVED':
        if (msg.kind === 'wild_card' || msg.kind === 'heal' || msg.kind === 'cleanse') {
          if (msg.toPlayerId === localPid) {
            pushInboundEvent({
              id: `gift-${msg.seq}-${++eventSeqRef.current}`, kind: 'gift_received',
              gift: msg.kind, allyPlayerId: msg.fromPlayerId, fromName: resolveActorName(msg.fromPlayerId),
            });
          }
          return true;
        }
        return false;
      case 'ERROR': setErrorMessage(toFriendlyError(msg.message)); return true;
      default: return false;
    }
  }, [bumpTimerSync, pushInboundEvent, resolveActorName]);

  return {
    clientRef, snapshot, snapshotRef, setSnapshot, clientStatus, setClientStatus, creating, setCreating,
    errorMessage, setErrorMessage, roomCode, setRoomCode, notice, setNotice, showNotice,
    giftCharge, setGiftCharge, inboundEvents, setInboundEvents, pushInboundEvent,
    lastFightComparison, setLastFightComparison, lastFightBreakdowns, setLastFightBreakdowns,
    sharedTimerSync, setSharedTimerSync, bumpTimerSync, disposeClient, resetCoreState,
    resolveActorName, handleSharedServerMessage,
  };
}
