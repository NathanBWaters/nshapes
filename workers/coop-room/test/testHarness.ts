import { env } from 'cloudflare:workers';
import { SELF, runInDurableObject } from 'cloudflare:test';
import { expect } from 'vitest';
import {
  parseServerMessage, type CoopClientMessage, type CoopPhase, type CoopPlayerBuildState,
  type CoopRoomMode, type CoopRoomSnapshot, type CoopServerMessage,
} from '../../../src/coop/protocol';
import type { ItemFeedbackEntry } from '../../../src/feedback/protocol';
import type { SocialProfileWithToken } from '../../../src/social/protocol';
import type { CoopRoom } from '../src/coopRoom';
import type { SocialHub } from '../src/socialHub';

export const TEST_ADMIN_KEY = 'test-feedback-admin-key';
export type MsgOf<T extends CoopServerMessage['type']> = Extract<CoopServerMessage, { type: T }>;
export type RoomRef = string | DurableObjectStub<CoopRoom>;
export type FetchOpts = { method?: string; token?: string; adminKey?: string; body?: unknown; host?: string; status?: number };
export type TestWsClient = Awaited<ReturnType<typeof connectClient>>;
export type JoinedWsClient = Awaited<ReturnType<typeof joinClient>>;

let fenceSeq = 0;

export const roomStub = (ref: RoomRef): DurableObjectStub<CoopRoom> =>
  typeof ref === 'string' ? env.COOP_ROOM.getByName(ref) : ref;
export const getSnap = async (ref: RoomRef): Promise<CoopRoomSnapshot | null> =>
  (await roomStub(ref).getRoomSnapshot()) as unknown as CoopRoomSnapshot | null;
export const expectPhase = async (ref: RoomRef, phase: CoopPhase): Promise<void> => {
  expect((await getSnap(ref))?.phase).toBe(phase);
};
export const playerOf = (snap: CoopRoomSnapshot | null | undefined, id: string) =>
  snap?.players.find(p => p.playerId === id);
export const inRoomDo = <R>(ref: RoomRef, fn: (inst: CoopRoom, state: DurableObjectState) => Promise<R> | R): Promise<R> =>
  runInDurableObject(roomStub(ref), fn);
export const execRoomSql = <T extends Record<string, SqlStorageValue> = Record<string, SqlStorageValue>>(
  ref: RoomRef, sql: string, ...bindings: unknown[]
): Promise<T[]> => inRoomDo(ref, (_inst, state) => state.storage.sql.exec<T>(sql, ...bindings).toArray());
export const execSocialSql = <T extends Record<string, SqlStorageValue> = Record<string, SqlStorageValue>>(
  hubName: string, sql: string, ...bindings: unknown[]
): Promise<T[]> => runInDurableObject(env.SOCIAL_HUB.getByName(hubName), (_inst: SocialHub, state) =>
  state.storage.sql.exec<T>(sql, ...bindings).toArray());

export async function backdatePlayer(ref: RoomRef, playerId: string, msAgo: number, disconnect = false): Promise<number> {
  const ts = Date.now() - msAgo;
  await execRoomSql(ref, `UPDATE players SET ${disconnect ? 'connected = 0, ' : ''}last_seen_at = ? WHERE player_id = ?`, ts, playerId);
  return ts;
}

export async function createRoom(opts?: { mode?: CoopRoomMode; path?: '/room' | '/rooms'; checkCors?: boolean }) {
  const init: RequestInit = opts?.mode
    ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: opts.mode }) }
    : { method: 'POST' };
  const res = await SELF.fetch(`https://coop.test${opts?.path ?? '/room'}`, init);
  expect(res.status).toBe(201);
  if (opts?.checkCors) expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*');
  const body = (await res.json()) as { code: string; wsPath: string; mode?: CoopRoomMode };
  return { ...body, stub: roomStub(body.code) };
}

export async function connectClient(
  code: string, playerId: string, name: string, extraParams?: Record<string, string>, opts?: { strictParse?: boolean },
) {
  const res = await SELF.fetch(`https://coop.test/room/${code}/ws?${new URLSearchParams({ playerId, name, ...extraParams })}`, {
    headers: { Upgrade: 'websocket' },
  });
  expect(res.status).toBe(101);
  const ws = res.webSocket;
  expect(ws).toBeTruthy();
  if (!ws) throw new Error('Missing webSocket on 101 response');

  const messages: CoopServerMessage[] = [];
  const waiters: Array<{ predicate: (m: CoopServerMessage) => boolean; resolve: (m: CoopServerMessage) => void; timer: ReturnType<typeof setTimeout> }> = [];
  ws.addEventListener('message', (ev: MessageEvent) => {
    const raw = typeof ev.data === 'string' ? ev.data : new TextDecoder().decode(ev.data as ArrayBuffer);
    if (raw === 'pong') return;
    const parsed = opts?.strictParse ? parseServerMessage(raw) : (JSON.parse(raw) as CoopServerMessage);
    if (!parsed) return;
    messages.push(parsed);
    for (let i = waiters.length - 1; i >= 0; i--) {
      if (waiters[i].predicate(parsed)) {
        const [w] = waiters.splice(i, 1);
        clearTimeout(w.timer);
        w.resolve(parsed);
      }
    }
  });
  ws.accept();

  const awaitMatch = (
    predicate: (m: CoopServerMessage) => boolean, timeoutMs: number, fromIdx: number, label: string, onMatch?: (idx: number) => void,
  ): Promise<CoopServerMessage> => {
    for (let i = fromIdx; i < messages.length; i++) {
      if (predicate(messages[i])) { onMatch?.(i); return Promise.resolve(messages[i]); }
    }
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        const idx = waiters.findIndex(w => w.timer === timer);
        if (idx >= 0) waiters.splice(idx, 1);
        reject(new Error(`Timed out waiting for ${label} on ${playerId}. Seen: ${messages.slice(fromIdx).map(m => m.type).join(', ')}`));
      }, timeoutMs);
      waiters.push({ predicate, resolve: msg => { onMatch?.(messages.length - 1); resolve(msg); }, timer });
    });
  };

  let cursor = 0;
  const client = {
    playerId, sessionToken: '', connected: true, ws, messages,
    send: (msg: CoopClientMessage) => ws.send(JSON.stringify(msg)),
    sendRaw: (raw: string) => ws.send(raw),
    nextMessage: <T extends CoopServerMessage['type']>(type: T, timeoutMs = 2000): Promise<MsgOf<T>> =>
      awaitMatch(m => m.type === type, timeoutMs, cursor, type, idx => { cursor = idx + 1; }) as Promise<MsgOf<T>>,
    waitType: async <T extends CoopServerMessage['type']>(
      type: T, pred?: (msg: MsgOf<T>) => boolean, waitOpts?: { timeoutMs?: number; afterIdx?: number },
    ): Promise<MsgOf<T>> => {
      const msg = await awaitMatch(m => m.type === type && (!pred || pred(m as MsgOf<T>)), waitOpts?.timeoutMs ?? 2000, waitOpts?.afterIdx ?? 0, type);
      expect(msg.type).toBe(type);
      return msg as MsgOf<T>;
    },
    syncSend: async (msg: CoopClientMessage | Record<string, unknown>): Promise<CoopServerMessage[]> => {
      const startIdx = messages.length;
      const fence = `pbt_f_${++fenceSeq}`;
      ws.send(JSON.stringify(msg));
      ws.send(JSON.stringify({ type: 'EMOTE', emote: 'cheer', text: fence }));
      await awaitMatch(m => m.type === 'EMOTE_RECEIVED' && m.text === fence, 2000, 0, 'EMOTE_RECEIVED');
      return messages.slice(startIdx).filter(m => !(m.type === 'EMOTE_RECEIVED' && m.text === fence));
    },
    close: (codeNum = 1000, reason = 'test_done') => {
      client.connected = false;
      try { ws.close(codeNum, reason); } catch { /* ignore */ }
    },
  };
  return client;
}

export async function joinClient(
  code: string, playerId: string, name: string, extraParams?: Record<string, string>, opts?: { strictParse?: boolean },
) {
  const client = await connectClient(code, playerId, name, extraParams, opts);
  const initSnap = await client.nextMessage('SNAPSHOT');
  client.playerId = initSnap.yourPlayerId;
  client.sessionToken = initSnap.sessionToken ?? '';
  return Object.assign(client, { initSnap });
}

export async function joinParty(code: string, specs: Array<[string, string, string?]>, opts?: { strictParse?: boolean }): Promise<JoinedWsClient[]> {
  const clients: JoinedWsClient[] = [];
  for (const [id, name, fighter] of specs) clients.push(await joinClient(code, id, name, fighter ? { fighter } : undefined, opts));
  return clients;
}

export const closeAll = (...clients: Array<{ close(): void } | null | undefined>): void => { for (const c of clients) c?.close(); };
export const sendAll = (clients: TestWsClient[], msg: CoopClientMessage): void => { for (const c of clients) c.send(msg); };
export const waitAll = <T extends CoopServerMessage['type']>(
  clients: TestWsClient[], type: T, pred?: (msg: MsgOf<T>) => boolean,
): Promise<MsgOf<T>[]> => Promise.all(clients.map(c => c.waitType(type, pred)));

export async function readyAndStartClimb(
  clients: TestWsClient[],
  hostLobby?: Partial<Extract<CoopClientMessage, { type: 'UPDATE_LOBBY' }>>,
  startMsg?: Partial<Extract<CoopClientMessage, { type: 'START_CLIMB' }>>,
): Promise<void> {
  clients.forEach((c, i) => c.send({ type: 'UPDATE_LOBBY', ready: true, ...(i === 0 ? hostLobby : undefined) }));
  await clients[0].waitType('SNAPSHOT', m => m.snapshot.players.length === clients.length && m.snapshot.players.every(p => p.ready));
  clients[0].send({ type: 'START_CLIMB', ...startMsg });
  await waitAll(clients, 'PHASE_ADVANCED', m => m.toPhase === 'map');
}

export async function setupSummitFight(opts?: {
  players?: Array<[string, string, string?]>; bossMaxHp?: number; nodeId?: string; nodeKind?: 'skirmish' | 'elite' | 'boss';
  fightId?: string; foeName?: string; timerSec?: number; hostLobby?: Partial<Extract<CoopClientMessage, { type: 'UPDATE_LOBBY' }>>;
  viaPreview?: boolean; confirmHostOnly?: boolean;
}) {
  const { code, stub } = await createRoom();
  const clients = await joinParty(code, opts?.players ?? [['p_host', 'Tabby', 'Orange Tabby'], ['p_guest', 'Fox', 'Sly Fox']]);
  const [host, guest] = clients;
  const nodeId = opts?.nodeId ?? 'r0-c1';
  const bossMaxHp = opts?.bossMaxHp ?? 350;
  await readyAndStartClimb(clients, opts?.hostLobby ?? { seed: 1337, ascension: 2, themePacks: ['pyro_blasts', 'webs_echoes'] });
  if (opts?.confirmHostOnly) {
    host.send({ type: 'VOTE_NODE', nodeId, nodeKind: opts?.nodeKind ?? 'skirmish', nextPhase: 'fight', confirm: true });
    await host.waitType('NODE_SELECTED', m => m.nodeId === nodeId);
  } else {
    sendAll(clients, { type: 'VOTE_NODE', nodeId, nodeKind: opts?.nodeKind ?? 'skirmish', ...(opts?.viaPreview === false ? { nextPhase: 'fight' } : undefined) });
    await waitAll(clients, 'NODE_SELECTED', m => m.nodeId === nodeId);
    if (opts?.viaPreview !== false) {
      sendAll(clients, { type: 'PHASE_READY', ready: true });
      await waitAll(clients, 'PHASE_ADVANCED', m => m.toPhase === 'fight');
    }
  }
  host.send({ type: 'START_FIGHT', fightId: opts?.fightId ?? 'fight-1', nodeId, foeName: opts?.foeName ?? 'Starlight Sentinel', bossMaxHp, timerSec: opts?.timerSec ?? 120 });
  await waitAll(clients, 'FIGHT_STARTED', m => m.fight.bossHp === bossMaxHp);
  return { code, stub, clients, host, guest };
}

export async function setupAdventureRoom(
  specs: Array<[string, string, string?]> = [['p1', 'Tabby', 'Orange Tabby'], ['p2', 'Fox', 'Sly Fox']],
  levelId?: string,
) {
  const { code, stub } = await createRoom({ mode: 'adventure' });
  const clients = await joinParty(code, specs, { strictParse: true });
  const [p1, p2] = clients;
  if (levelId) {
    p1.send({ type: 'SELECT_ADVENTURE_LEVEL', levelId });
    await p2.waitType('ADVENTURE_LEVEL_SELECTED', m => m.levelId === levelId);
  }
  return { code, stub, clients, p1, p2 };
}

export function expectFreshLobbySnap(snap: CoopRoomSnapshot | null): void {
  expect(snap?.phase).toBe('lobby');
  expect(snap?.act).toBe(1);
  expect(snap?.floor).toBe(1);
  expect(snap?.currentNodeId).toBeNull();
  expect(snap?.fight).toBeNull();
  expect(snap?.seq).toBe(1);
}

export const makePlayerBuild = (overrides?: Partial<CoopPlayerBuildState>): CoopPlayerBuildState => ({
  fighter: 'Orange Tabby', act: 1, floor: 1, hearts: 5, maxHearts: 5, coins: 150,
  weapons: ['blast-powder'], weaponLevels: { 'blast-powder': 2 }, equippedEvolutions: {},
  unlockedEvolutions: [], skillNodes: [], upgrades: {}, lastChallengeKinds: [], ...overrides,
});

export async function socialFetch(path: string, opts?: FetchOpts): Promise<Response> {
  const headers: Record<string, string> = {};
  if (opts?.body !== undefined) headers['Content-Type'] = 'application/json';
  if (opts?.token) headers.Authorization = `Bearer ${opts.token}`;
  if (opts?.adminKey) headers['X-Admin-Key'] = opts.adminKey;
  return SELF.fetch(`https://${opts?.host ?? 'social.test'}${path}`, {
    method: opts?.method ?? (opts?.body !== undefined ? 'POST' : 'GET'),
    headers: Object.keys(headers).length ? headers : undefined,
    body: opts?.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
}

export async function socialJson<T>(path: string, opts?: FetchOpts): Promise<T> {
  const res = await socialFetch(path, opts);
  if (opts?.status !== undefined) expect(res.status).toBe(opts.status);
  return (await res.json()) as T;
}

export async function createProfile(displayName: string, fighter = 'Orange Tabby'): Promise<SocialProfileWithToken> {
  const data = await socialJson<{ profile: SocialProfileWithToken; created: boolean }>('/social/profile', { body: { displayName, fighter }, status: 201 });
  expect(data.created).toBe(true);
  expect(data.profile.token).toBeTruthy();
  expect(data.profile.friendCode).toMatch(/^[A-Z0-9]{6}$/);
  return data.profile;
}

export const submitFeedback = (body: Record<string, unknown>, opts?: { token?: string; status?: number }) =>
  socialJson<{ entry: ItemFeedbackEntry; created: boolean }>('/feedback', { body, token: opts?.token, status: opts?.status ?? 201 });
export const patchFeedback = (id: string, body: Record<string, unknown>, opts?: { adminKey?: string; status?: number }) =>
  socialJson<{ entry: ItemFeedbackEntry }>(`/feedback/${id}`, { method: 'PATCH', adminKey: opts?.adminKey ?? TEST_ADMIN_KEY, body, status: opts?.status ?? 200 });

export const makeSocialRun = (
  scope: string, fighter: string, stats: Record<string, unknown>, extra?: Record<string, unknown>,
): Record<string, unknown> => ({
  scope, mode: 'adventure', seed: 12345,
  stats: { dpm: 500, clearMs: 40000, biggestHit: 60, totalDamage: 450, matches: 8, mistakes: 0, stars: 3, victory: true, ...stats },
  build: { fighter, weapons: [], skillNodes: [], levelId: scope.split(':')[1] ?? '1-4', stars: stats.stars ?? 3 },
  paceTrace: [{ tMs: 0, foeHpPct: 1, dmg: 0 }, { tMs: stats.clearMs ?? 40000, foeHpPct: 0, dmg: stats.totalDamage ?? 450 }],
  ...extra,
});
