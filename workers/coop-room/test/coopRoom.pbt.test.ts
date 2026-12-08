/**
 * PBT 4.0 — Layer 2: Real Miniflare SQLite `CoopRoom` Durable Object Soundness Suite.
 *
 * Stateful property-based tests executing randomized multi-phase 2P–8P party
 * protocols (including full 8-player raids!) directly against real Cloudflare
 * Workers + SQLite Durable Object instances:
 *
 *  1. Randomized 2P–8P Stateful Multi-Phase Protocol Model:
 *     Executes arbitrary interleaved `JOIN`, `UPDATE_LOBBY`, `START_CLIMB`,
 *     `VOTE_NODE` (legal + illegal `nextPhase`), `START_FIGHT` (legal + wrong phase/node),
 *     `DEAL_DAMAGE` (uncaged + caged), `PLAYER_HEART_UPDATE` (damage, cage, caged heal,
 *     trailing 0-HP), `TIME_DELTA` (`>600s` clocks + caged sender), `SYNC_PLAYER_STATE`
 *     (incl. trailing 0-HP outside fight), `PHASE_READY` (incl. Act Boss reward),
 *     `SET_PHASE` (leader + non-leader), and disconnect/reconnect across 2P–8P rooms,
 *     checking universal SQLite invariants after EVERY transition.
 *  2. Authorization & Guard Rejection Laws:
 *     - `START_FIGHT` rejected outside `preview`/`fight` or mismatched `nodeId`.
 *     - `VOTE_NODE` rejects `victory`/`defeat`/`reward`/`act_clear`/`lobby`/`map`.
 *     - Non-leader `SET_PHASE` rejected with `NOT_HOST`.
 *  3. Timer Cap (`900_000 ms`) & Caged Isolation Laws:
 *     - Positive `TIME_DELTA` on `>600s` fights NEVER shrinks clock down to `600_000 ms`
 *       and always stays `<= 900_000 ms`.
 *     - Caged climbers' `TIME_DELTA`, `DEAL_DAMAGE`, and non-zero `PLAYER_HEART_UPDATE`
 *       are ignored (`p.caged === (p.hearts === 0)` invariant during active fight).
 *  4. Boss Reward Terminal Safety, `fight -> reward` Self-Heal, Last-Uncaged Disconnect,
 *     Expired-Host Lowest-`joined_order` Promotion & Empty Room Reuse.
 */
import { env } from 'cloudflare:workers';
import { SELF, runInDurableObject } from 'cloudflare:test';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  COOP_FIGHTER_NAMES,
  COOP_MAX_FIGHT_TIMER_MS,
  COOP_MAX_PLAYERS,
  COOP_RECONNECT_GRACE_MS,
  COOP_REVIVE_HEARTS,
  type CoopClientMessage,
  type CoopPhase,
  type CoopRoomSnapshot,
  type CoopServerMessage,
} from '../../../src/coop/protocol';
import type { CoopRoom } from '../src/coopRoom';

interface PbtWsClient {
  playerId: string;
  sessionToken: string;
  ws: WebSocket;
  connected: boolean;
  messages: CoopServerMessage[];
  send(msg: CoopClientMessage): void;
  sendRaw(raw: string): void;
  waitFor(
    predicate: (msg: CoopServerMessage) => boolean,
    timeoutMs?: number,
  ): Promise<CoopServerMessage>;
  syncSend(msg: CoopClientMessage | Record<string, unknown>): Promise<CoopServerMessage[]>;
  close(): void;
}

let globalFenceSeq = 0;

async function getSnap(stub: DurableObjectStub<CoopRoom>): Promise<CoopRoomSnapshot | null> {
  return (await stub.getRoomSnapshot()) as unknown as CoopRoomSnapshot | null;
}

async function createRoomViaHttp(): Promise<{ code: string; wsPath: string }> {
  const res = await SELF.fetch('https://coop.test/room', { method: 'POST' });
  expect(res.status).toBe(201);
  return (await res.json()) as { code: string; wsPath: string };
}

async function connectPbtClient(
  code: string,
  playerId: string,
  name: string,
  extraParams?: Record<string, string>,
): Promise<PbtWsClient> {
  const query = new URLSearchParams({ playerId, name, ...extraParams });
  const res = await SELF.fetch(`https://coop.test/room/${code}/ws?${query.toString()}`, {
    headers: { Upgrade: 'websocket' },
  });
  expect(res.status).toBe(101);
  const ws = res.webSocket;
  if (!ws) throw new Error('Missing webSocket on 101 response');

  const messages: CoopServerMessage[] = [];
  const waiters: Array<{
    predicate: (msg: CoopServerMessage) => boolean;
    resolve: (msg: CoopServerMessage) => void;
    reject: (err: Error) => void;
    timer: ReturnType<typeof setTimeout>;
  }> = [];

  ws.addEventListener('message', (ev: MessageEvent) => {
    const raw =
      typeof ev.data === 'string' ? ev.data : new TextDecoder().decode(ev.data as ArrayBuffer);
    if (raw === 'pong') return;
    const parsed = JSON.parse(raw) as CoopServerMessage;
    messages.push(parsed);
    for (let i = waiters.length - 1; i >= 0; i--) {
      const waiter = waiters[i];
      if (waiter.predicate(parsed)) {
        clearTimeout(waiter.timer);
        waiters.splice(i, 1);
        waiter.resolve(parsed);
      }
    }
  });

  ws.accept();

  const waitFor = (
    predicate: (msg: CoopServerMessage) => boolean,
    timeoutMs = 2000,
  ): Promise<CoopServerMessage> => {
    const existing = messages.find(predicate);
    if (existing) return Promise.resolve(existing);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        const idx = waiters.findIndex(w => w.resolve === resolve);
        if (idx >= 0) waiters.splice(idx, 1);
        reject(
          new Error(
            `Timed out waiting for WS message on ${playerId}. Seen: ${messages.map(m => m.type).join(', ')}`,
          ),
        );
      }, timeoutMs);
      waiters.push({ predicate, resolve, reject, timer });
    });
  };

  const client: PbtWsClient = {
    playerId,
    sessionToken: '',
    ws,
    connected: true,
    messages,
    send: msg => ws.send(JSON.stringify(msg)),
    sendRaw: raw => ws.send(raw),
    waitFor,
    syncSend: async msg => {
      const startIdx = messages.length;
      const fence = `pbt_f_${++globalFenceSeq}`;
      ws.send(JSON.stringify(msg));
      ws.send(JSON.stringify({ type: 'EMOTE', emote: 'cheer', text: fence }));
      await waitFor(m => m.type === 'EMOTE_RECEIVED' && m.text === fence);
      return messages
        .slice(startIdx)
        .filter(m => !(m.type === 'EMOTE_RECEIVED' && m.text === fence));
    },
    close: () => {
      client.connected = false;
      try {
        ws.close(1000, 'pbt_done');
      } catch {
        /* ignore */
      }
    },
  };

  const initSnap = await waitFor(m => m.type === 'SNAPSHOT');
  if (initSnap.type === 'SNAPSHOT') {
    client.playerId = initSnap.yourPlayerId;
    client.sessionToken = initSnap.sessionToken;
  }
  return client;
}

const NON_FIGHT_CLEAR_PHASES: ReadonlySet<CoopPhase> = new Set([
  'lobby',
  'map',
  'preview',
  'shop',
  'campfire',
  'event',
  'treasure',
]);

/** Universal SQLite Durable Object invariants checked after EVERY protocol step. */
function assertCoopRoomInvariants(
  snap: CoopRoomSnapshot,
  prevSeq: number,
  ctx: string,
): void {
  expect(snap.seq, `${ctx}: monotonic seq`).toBeGreaterThanOrEqual(prevSeq);
  expect(snap.players.length, `${ctx}: player count bounds`).toBeGreaterThanOrEqual(1);
  expect(snap.players.length, `${ctx}: player cap`).toBeLessThanOrEqual(COOP_MAX_PLAYERS);

  const ids = new Set(snap.players.map(p => p.playerId));
  expect(ids.size, `${ctx}: unique playerIds`).toBe(snap.players.length);

  const activeFight = snap.phase === 'fight' && snap.fight !== null && snap.fight.outcome === 'active';

  if (NON_FIGHT_CLEAR_PHASES.has(snap.phase)) {
    expect(snap.fight, `${ctx}: no stale fight on phase '${snap.phase}'`).toBeNull();
  }

  if (snap.fight) {
    expect(snap.fight.bossHp, `${ctx}: bossHp >= 0`).toBeGreaterThanOrEqual(0);
    expect(snap.fight.bossHp, `${ctx}: bossHp <= bossMaxHp`).toBeLessThanOrEqual(snap.fight.bossMaxHp);
    if (snap.fight.timerRemainingMs !== undefined) {
      expect(snap.fight.timerRemainingMs, `${ctx}: timer >= 0`).toBeGreaterThanOrEqual(0);
      expect(
        snap.fight.timerRemainingMs,
        `${ctx}: timer <= COOP_MAX_FIGHT_TIMER_MS`,
      ).toBeLessThanOrEqual(COOP_MAX_FIGHT_TIMER_MS);
    }
  }

  for (const p of snap.players) {
    expect(p.maxHearts, `${ctx}: ${p.playerId} maxHearts >= 1`).toBeGreaterThanOrEqual(1);
    expect(p.hearts, `${ctx}: ${p.playerId} hearts >= 0`).toBeGreaterThanOrEqual(0);
    expect(p.hearts, `${ctx}: ${p.playerId} hearts <= maxHearts`).toBeLessThanOrEqual(p.maxHearts);

    if (activeFight) {
      expect(
        p.caged,
        `${ctx}: active fight caged === (hearts === 0) for ${p.playerId} (hearts=${p.hearts})`,
      ).toBe(p.hearts === 0);
    } else if (snap.phase !== 'fight' && snap.phase !== 'defeat') {
      expect(p.caged, `${ctx}: living phase '${snap.phase}' !caged for ${p.playerId}`).toBe(false);
      expect(p.hearts, `${ctx}: living phase '${snap.phase}' hearts >= 1 for ${p.playerId}`).toBeGreaterThanOrEqual(1);
    }
  }
}

type StatefulOp =
  | { kind: 'voteValid'; actorIdx: number; nodeId: string; nodeKind: 'skirmish' | 'elite' | 'shop' | 'campfire' | 'boss'; confirm: boolean }
  | { kind: 'voteIllegalPhase'; actorIdx: number; badPhase: 'victory' | 'defeat' | 'reward' | 'act_clear' | 'lobby' | 'map' }
  | { kind: 'startFight'; actorIdx: number; useMatchingNode: boolean; bossMaxHp: number; timerSec: number }
  | { kind: 'dealDamage'; actorIdx: number; amount: number }
  | { kind: 'heartUpdate'; actorIdx: number; hearts: number; maxHearts: number }
  | { kind: 'timeDelta'; actorIdx: number; deltaSec: number }
  | { kind: 'syncBuild'; actorIdx: number; hearts: number; maxHearts: number }
  | { kind: 'phaseReady'; actorIdx: number; ready: boolean; nextPhase?: CoopPhase; act?: number }
  | { kind: 'setPhase'; actorIdx: number; phase: CoopPhase }
  | { kind: 'disconnectReconnect'; actorIdx: number };

const arbStatefulOp: fc.Arbitrary<StatefulOp> = fc.oneof(
  {
    weight: 4,
    arbitrary: fc.record({
      kind: fc.constant<'voteValid'>('voteValid'),
      actorIdx: fc.integer({ min: 0, max: 7 }),
      nodeId: fc.constantFrom('a1-r0-c0', 'a1-r1-c1', 'a1-r3-c0', 'a1-r8-c1'),
      nodeKind: fc.constantFrom<'skirmish' | 'elite' | 'shop' | 'campfire' | 'boss'>(
        'skirmish',
        'elite',
        'shop',
        'campfire',
        'boss',
      ),
      confirm: fc.boolean(),
    }),
  },
  {
    weight: 2,
    arbitrary: fc.record({
      kind: fc.constant<'voteIllegalPhase'>('voteIllegalPhase'),
      actorIdx: fc.integer({ min: 0, max: 7 }),
      badPhase: fc.constantFrom<'victory' | 'defeat' | 'reward' | 'act_clear' | 'lobby' | 'map'>(
        'victory',
        'defeat',
        'reward',
        'act_clear',
        'lobby',
        'map',
      ),
    }),
  },
  {
    weight: 4,
    arbitrary: fc.record({
      kind: fc.constant<'startFight'>('startFight'),
      actorIdx: fc.integer({ min: 0, max: 7 }),
      useMatchingNode: fc.boolean(),
      bossMaxHp: fc.integer({ min: 150, max: 1200 }),
      timerSec: fc.constantFrom(120, 300, 720, 880),
    }),
  },
  {
    weight: 5,
    arbitrary: fc.record({
      kind: fc.constant<'dealDamage'>('dealDamage'),
      actorIdx: fc.integer({ min: 0, max: 7 }),
      amount: fc.integer({ min: 25, max: 600 }),
    }),
  },
  {
    weight: 5,
    arbitrary: fc.record({
      kind: fc.constant<'heartUpdate'>('heartUpdate'),
      actorIdx: fc.integer({ min: 0, max: 7 }),
      hearts: fc.integer({ min: 0, max: 6 }),
      maxHearts: fc.integer({ min: 1, max: 8 }),
    }),
  },
  {
    weight: 3,
    arbitrary: fc.record({
      kind: fc.constant<'timeDelta'>('timeDelta'),
      actorIdx: fc.integer({ min: 0, max: 7 }),
      deltaSec: fc.constantFrom(-15, -5, 10, 30, 60),
    }),
  },
  {
    weight: 3,
    arbitrary: fc.record({
      kind: fc.constant<'syncBuild'>('syncBuild'),
      actorIdx: fc.integer({ min: 0, max: 7 }),
      hearts: fc.integer({ min: 0, max: 8 }),
      maxHearts: fc.integer({ min: 1, max: 10 }),
    }),
  },
  {
    weight: 4,
    arbitrary: fc.record({
      kind: fc.constant<'phaseReady'>('phaseReady'),
      actorIdx: fc.integer({ min: 0, max: 7 }),
      ready: fc.boolean(),
      nextPhase: fc.option(fc.constantFrom<CoopPhase>('map', 'fight', 'victory'), { nil: undefined }),
      act: fc.option(fc.integer({ min: 1, max: 2 }), { nil: undefined }),
    }),
  },
  {
    weight: 2,
    arbitrary: fc.record({
      kind: fc.constant<'setPhase'>('setPhase'),
      actorIdx: fc.integer({ min: 0, max: 7 }),
      phase: fc.constantFrom<CoopPhase>('map', 'shop', 'preview', 'victory', 'lobby'),
    }),
  },
  {
    weight: 1,
    arbitrary: fc.record({
      kind: fc.constant<'disconnectReconnect'>('disconnectReconnect'),
      actorIdx: fc.integer({ min: 0, max: 7 }),
    }),
  },
);

describe('PBT 4.0 L2 — Real Miniflare SQLite CoopRoom Durable Object Soundness', () => {
  it('maintains every cage/heart/phase/timer/auth invariant across randomized 2P–8P multi-phase traces (incl. 8P full rooms)', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.constantFrom(2, 3, 4, 8),
        fc.integer({ min: 1, max: 99_999 }),
        fc.array(arbStatefulOp, { minLength: 10, maxLength: 16 }),
        async (partySize, seed, ops) => {
          const { code } = await createRoomViaHttp();
          const stub = env.COOP_ROOM.getByName(code);
          const clients: PbtWsClient[] = [];

          try {
            for (let i = 0; i < partySize; i++) {
              const fighter = COOP_FIGHTER_NAMES[(seed + i) % COOP_FIGHTER_NAMES.length];
              const c = await connectPbtClient(code, `p${i}`, `Climber${i}`, { fighter });
              clients.push(c);
            }

            // Ready all climbers & launch into map
            for (let i = 0; i < partySize; i++) {
              await clients[i].syncSend({
                type: 'UPDATE_LOBBY',
                ready: true,
                ...(i === 0 ? { seed, ascension: seed % 5 } : {}),
              });
            }
            await clients[0].syncSend({ type: 'START_CLIMB', seed });

            let prevSnap = (await getSnap(stub))!;
            expect(prevSnap.phase).toBe('map');
            assertCoopRoomInvariants(prevSnap, 0, `init(${partySize}P)`);

            for (let step = 0; step < ops.length; step++) {
              const op = ops[step];
              const idx = op.actorIdx % partySize;
              const actor = clients[idx];
              if (!actor.connected) continue;

              const actorInfo = prevSnap.players.find(p => p.playerId === actor.playerId)!;
              const ctx = `p=${partySize} step=${step} op=${op.kind}`;

              switch (op.kind) {
                case 'voteValid': {
                  await actor.syncSend({
                    type: 'VOTE_NODE',
                    nodeId: op.nodeId,
                    nodeKind: op.nodeKind,
                    confirm: op.confirm,
                  });
                  break;
                }
                case 'voteIllegalPhase': {
                  const payload: Record<string, unknown> = {
                    type: 'VOTE_NODE',
                    nodeId: 'a1-r0-c0',
                    nextPhase: op.badPhase,
                    confirm: true,
                  };
                  const replies = await actor.syncSend(payload);
                  if (prevSnap.phase === 'map') {
                    expect(replies.some(m => m.type === 'ERROR')).toBe(true);
                    const after = (await getSnap(stub))!;
                    expect(after.phase).toBe('map');
                  }
                  break;
                }
                case 'startFight': {
                  const nodeId = op.useMatchingNode
                    ? (prevSnap.currentNodeId ?? 'a1-r0-c0')
                    : 'mismatched-bogus-node';
                  const replies = await actor.syncSend({
                    type: 'START_FIGHT',
                    nodeId,
                    foeName: 'Starlight Sentinel',
                    bossMaxHp: op.bossMaxHp,
                    timerSec: op.timerSec,
                  });
                  const isZombieMatch =
                    (prevSnap.fight && prevSnap.fight.nodeId === nodeId && prevSnap.fight.outcome !== 'active') ||
                    ((prevSnap.phase === 'reward' || prevSnap.phase === 'defeat' || prevSnap.phase === 'victory') &&
                      prevSnap.currentNodeId === nodeId);
                  const phaseAllowed = prevSnap.phase === 'preview' || prevSnap.phase === 'fight';
                  const nodeAllowed = prevSnap.currentNodeId === null || nodeId === prevSnap.currentNodeId;
                  if (!isZombieMatch && (!phaseAllowed || !nodeAllowed)) {
                    expect(
                      replies.some(m => m.type === 'ERROR' && m.code === 'INVALID_PHASE'),
                      `${ctx}: illegal START_FIGHT must return INVALID_PHASE`,
                    ).toBe(true);
                  }
                  break;
                }
                case 'dealDamage': {
                  const activeBefore =
                    prevSnap.phase === 'fight' && prevSnap.fight?.outcome === 'active';
                  const hpBefore = prevSnap.fight?.bossHp ?? 0;
                  await actor.syncSend({ type: 'DEAL_DAMAGE', amount: op.amount, combo: 1 });
                  if (activeBefore && actorInfo.caged) {
                    const after = (await getSnap(stub))!;
                    expect(after.fight?.bossHp, `${ctx}: caged dealDamage ignored`).toBe(hpBefore);
                  }
                  break;
                }
                case 'heartUpdate': {
                  await actor.syncSend({
                    type: 'PLAYER_HEART_UPDATE',
                    hearts: op.hearts,
                    maxHearts: op.maxHearts,
                  });
                  break;
                }
                case 'timeDelta': {
                  const activeBefore =
                    prevSnap.phase === 'fight' && prevSnap.fight?.outcome === 'active';
                  const beforeRem = prevSnap.fight?.timerRemainingMs ?? 0;
                  await actor.syncSend({ type: 'TIME_DELTA', deltaSec: op.deltaSec });
                  const after = (await getSnap(stub))!;
                  if (activeBefore && !actorInfo.caged && op.deltaSec > 0 && after.fight?.outcome === 'active') {
                    // Positive TIME_DELTA must never shrink a >600s clock down to 600_000ms!
                    if (beforeRem > 610_000) {
                      expect(after.fight.timerRemainingMs ?? 0).toBeGreaterThan(605_000);
                    }
                  }
                  break;
                }
                case 'syncBuild': {
                  await actor.syncSend({
                    type: 'SYNC_PLAYER_STATE',
                    build: {
                      fighter: actorInfo.fighter,
                      act: prevSnap.act,
                      floor: prevSnap.floor,
                      hearts: op.hearts,
                      maxHearts: op.maxHearts,
                      coins: 150,
                      weapons: ['blast-powder'],
                      weaponLevels: { 'blast-powder': 2 },
                      skillNodes: [],
                    },
                  });
                  break;
                }
                case 'phaseReady': {
                  await actor.syncSend({
                    type: 'PHASE_READY',
                    ready: op.ready,
                    ...(op.nextPhase ? { nextPhase: op.nextPhase } : {}),
                    ...(op.act !== undefined ? { act: op.act } : {}),
                  });
                  break;
                }
                case 'setPhase': {
                  const hostConnected = prevSnap.players.some(p => p.role === 'host' && p.connected);
                  const firstConnected = prevSnap.players.find(p => p.connected);
                  const isLeader =
                    actorInfo.role === 'host' ||
                    (!hostConnected && firstConnected?.playerId === actorInfo.playerId);
                  const replies = await actor.syncSend({
                    type: 'SET_PHASE',
                    phase: op.phase,
                  });
                  if (!isLeader) {
                    expect(
                      replies.some(m => m.type === 'ERROR' && m.code === 'NOT_HOST'),
                      `${ctx}: non-leader SET_PHASE must be rejected`,
                    ).toBe(true);
                  }
                  break;
                }
                case 'disconnectReconnect': {
                  // Only disconnect if at least 1 other client is connected so we can observe presence
                  const other = clients.find(c => c !== actor && c.connected);
                  if (other) {
                    const prevMsgLen = other.messages.length;
                    actor.close();
                    await other.waitFor(
                      m =>
                        other.messages.indexOf(m) >= prevMsgLen &&
                        m.type === 'PLAYER_PRESENCE' &&
                        m.player.playerId === actor.playerId &&
                        m.event === 'disconnected',
                    );
                    const duringDisconnect = (await getSnap(stub))!;
                    assertCoopRoomInvariants(duringDisconnect, prevSnap.seq, `${ctx}:disconnected`);
                    prevSnap = duringDisconnect;

                    // Reconnect cleanly with sessionToken
                    const rejoined = await connectPbtClient(code, `re_${actor.playerId}_${step}`, `Climber${idx}`, {
                      sessionToken: actor.sessionToken,
                    });
                    expect(rejoined.playerId).toBe(actor.playerId);
                    clients[idx] = rejoined;
                  }
                  break;
                }
              }

              const nextSnap = (await getSnap(stub))!;
              assertCoopRoomInvariants(nextSnap, prevSnap.seq, ctx);
              prevSnap = nextSnap;
            }
          } finally {
            for (const c of clients) c.close();
          }
        },
      ),
      { seed: 20260417, numRuns: 25 },
    );
  }, 15_000);

  it('enforces 900_000ms timer cap (positive TIME_DELTA never shrinks >600s clocks) & ignores caged TIME_DELTA and non-zero heart heals', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 650, max: 890 }),
        fc.integer({ min: 5, max: 60 }),
        fc.integer({ min: 1, max: 5 }),
        async (initialTimerSec, deltaSec, bogusHealHearts) => {
          const { code } = await createRoomViaHttp();
          const stub = env.COOP_ROOM.getByName(code);
          const p1 = await connectPbtClient(code, 'p1', 'Host', { fighter: 'Orange Tabby' });
          const p2 = await connectPbtClient(code, 'p2', 'Guest', { fighter: 'Sly Fox' });
          try {
            await p1.syncSend({ type: 'UPDATE_LOBBY', ready: true });
            await p2.syncSend({ type: 'UPDATE_LOBBY', ready: true });
            await p1.syncSend({ type: 'START_CLIMB', seed: 101 });
            await p1.syncSend({ type: 'VOTE_NODE', nodeId: 'a1-r0-c0', nodeKind: 'skirmish', confirm: true });
            await p1.syncSend({ type: 'START_FIGHT', nodeId: 'a1-r0-c0', foeName: 'Chrono Titan', bossMaxHp: 1000, timerSec: initialTimerSec });

            // Positive TIME_DELTA on >600s fight MUST grow toward 900_000ms (NEVER clamp down to 600_000ms!)
            await p1.syncSend({ type: 'TIME_DELTA', deltaSec });
            const afterBoost = (await getSnap(stub))!;
            const expectedMin = Math.min(COOP_MAX_FIGHT_TIMER_MS, initialTimerSec * 1000 + deltaSec * 1000) - 5_000;
            expect(afterBoost.fight!.timerRemainingMs!).toBeGreaterThanOrEqual(expectedMin);
            expect(afterBoost.fight!.timerRemainingMs!).toBeLessThanOrEqual(COOP_MAX_FIGHT_TIMER_MS);

            // Cage p2 -> caged p2's non-zero heart update & negative TIME_DELTA MUST both be ignored!
            await p2.syncSend({ type: 'PLAYER_HEART_UPDATE', hearts: 0, maxHearts: 5 });
            const cagedSnap = (await getSnap(stub))!;
            expect(cagedSnap.players.find(p => p.playerId === 'p2')?.caged).toBe(true);
            expect(cagedSnap.players.find(p => p.playerId === 'p2')?.hearts).toBe(0);

            await p2.syncSend({ type: 'PLAYER_HEART_UPDATE', hearts: bogusHealHearts, maxHearts: 5 });
            const timeBeforeCagedDelta = (await getSnap(stub))!.fight!.timerRemainingMs!;
            await p2.syncSend({ type: 'TIME_DELTA', deltaSec: -60 });

            const afterCagedSpam = (await getSnap(stub))!;
            const p2Info = afterCagedSpam.players.find(p => p.playerId === 'p2')!;
            expect(p2Info.caged).toBe(true);
            expect(p2Info.hearts).toBe(0);
            // Caged -60s delta was ignored (remaining time dropped by at most a few ms of wall-clock)
            expect(afterCagedSpam.fight!.timerRemainingMs!).toBeGreaterThan(timeBeforeCagedDelta - 5_000);
          } finally {
            p1.close();
            p2.close();
          }
        },
      ),
      { seed: 20260418, numRuns: 10 },
    );
  }, 10_000);

  it('prevents Boss reward map softlock, revives caged climbers on fight->reward self-heal, handles last-uncaged disconnect, promotes lowest joined_order on expired host, and resets empty room cleanly', async () => {
    // 1. Act 1 Boss reward with stale nextPhase: 'map', act: 1 MUST promote to 'victory' (never strand on 'map'!)
    //    + fight->reward self-heal MUST revive caged climbers & clear stale phase_ready
    {
      const { code } = await createRoomViaHttp();
      const stub = env.COOP_ROOM.getByName(code);
      const p1 = await connectPbtClient(code, 'p1', 'Host', { fighter: 'Orange Tabby' });
      const p2 = await connectPbtClient(code, 'p2', 'Guest', { fighter: 'Corgi' });
      try {
        await p1.syncSend({ type: 'UPDATE_LOBBY', ready: true });
        await p2.syncSend({ type: 'UPDATE_LOBBY', ready: true });
        await p1.syncSend({ type: 'START_CLIMB', seed: 777 });
        await p1.syncSend({ type: 'VOTE_NODE', nodeId: 'a1-r8-c1', nodeKind: 'boss', confirm: true });
        await p1.syncSend({ type: 'START_FIGHT', nodeId: 'a1-r8-c1', foeName: 'Starfall Sovereign', bossMaxHp: 500 });
        await p2.syncSend({ type: 'PLAYER_HEART_UPDATE', hearts: 0, maxHearts: 5 });

        // Simulate fight->reward race in SQLite (phase still 'fight', bossHp = 0, p2 caged, stale phase_ready = 1)
        await runInDurableObject(stub, async (_inst: CoopRoom, state) => {
          const row = state.storage.sql.exec<{ fight_json: string }>(`SELECT fight_json FROM room_state WHERE id = 1`).toArray()[0];
          const fight = JSON.parse(row.fight_json);
          fight.bossHp = 0;
          fight.outcome = 'victory';
          state.storage.sql.exec(`UPDATE room_state SET fight_json = ? WHERE id = 1`, JSON.stringify(fight));
          state.storage.sql.exec(`UPDATE players SET phase_ready = 1 WHERE player_id = 'p2'`);
        });

        // p1 sends PHASE_READY with stale nextPhase: 'map', act: 1 -> first self-heals to 'reward' & revives p2 & clears p2's stale phase_ready!
        await p1.syncSend({ type: 'PHASE_READY', ready: true, nextPhase: 'map', act: 1, floor: 9 });
        const healedSnap = (await getSnap(stub))!;
        expect(healedSnap.phase).toBe('reward');
        expect(healedSnap.players.find(p => p.playerId === 'p2')?.caged).toBe(false);
        expect(healedSnap.players.find(p => p.playerId === 'p2')?.hearts).toBe(COOP_REVIVE_HEARTS);
        expect(healedSnap.phaseReady.p2).toBe(false);
        expect(healedSnap.phaseReady.p1).toBe(true);

        // Trailing 0-HP PLAYER_HEART_UPDATE and SYNC_PLAYER_STATE on 'reward' MUST NOT revert p2 to 0 hearts!
        await p2.syncSend({ type: 'PLAYER_HEART_UPDATE', hearts: 0, maxHearts: 5 });
        await p2.syncSend({
          type: 'SYNC_PLAYER_STATE',
          build: {
            fighter: 'Corgi',
            act: 1,
            floor: 9,
            hearts: 0,
            maxHearts: 9,
            coins: 200,
            weapons: ['twin-seed'],
            weaponLevels: { 'twin-seed': 3 },
            skillNodes: [],
          },
        });
        const afterTrailing = (await getSnap(stub))!;
        expect(afterTrailing.players.find(p => p.playerId === 'p2')?.hearts).toBeGreaterThanOrEqual(1);

        // Now p2 also sends stale nextPhase: 'map', act: 1 on Act 1 Boss ('a1-r8-c1') -> MUST promote to 'victory'!
        await p2.syncSend({ type: 'PHASE_READY', ready: true, nextPhase: 'map', act: 1, floor: 9 });
        const bossCleared = (await getSnap(stub))!;
        expect(bossCleared.phase).toBe('victory');
        expect(bossCleared.fight).not.toBeNull();

        // Endless Act 2 Boss ('a2-r8-c1') with stale nextPhase: 'map', act: 2 MUST advance to Act 3 (currentNodeId: null) instead of stranding!
        await p1.syncSend({ type: 'SET_PHASE', phase: 'map', act: 2, floor: 10, currentNodeId: null });
        await p1.syncSend({ type: 'VOTE_NODE', nodeId: 'a2-r8-c1', nodeKind: 'boss', confirm: true });
        await p1.syncSend({ type: 'START_FIGHT', nodeId: 'a2-r8-c1', foeName: 'Endless Titan', bossMaxHp: 600 });
        await p1.syncSend({ type: 'DEAL_DAMAGE', amount: 600, combo: 2 });
        expect((await getSnap(stub))?.phase).toBe('reward');
        await p1.syncSend({ type: 'PHASE_READY', ready: true, nextPhase: 'map', act: 2, floor: 18 });
        await p2.syncSend({ type: 'PHASE_READY', ready: true, nextPhase: 'map', act: 2, floor: 18 });
        const endlessAct3 = (await getSnap(stub))!;
        expect(endlessAct3.phase).toBe('map');
        expect(endlessAct3.act).toBe(3);
        expect(endlessAct3.currentNodeId).toBeNull();
        expect(endlessAct3.fight).toBeNull();
      } finally {
        p1.close();
        p2.close();
      }
    }

    // 2. Last uncaged climber disconnecting while remaining connected teammate is caged triggers defeat cleanly
    {
      const { code } = await createRoomViaHttp();
      const stub = env.COOP_ROOM.getByName(code);
      const p1 = await connectPbtClient(code, 'p1', 'Host', { fighter: 'Orange Tabby' });
      const p2 = await connectPbtClient(code, 'p2', 'Guest', { fighter: 'Sly Fox' });
      try {
        await p1.syncSend({ type: 'UPDATE_LOBBY', ready: true });
        await p2.syncSend({ type: 'UPDATE_LOBBY', ready: true });
        await p1.syncSend({ type: 'START_CLIMB', seed: 222 });
        await p1.syncSend({ type: 'VOTE_NODE', nodeId: 'a1-r0-c0', nodeKind: 'skirmish', confirm: true });
        await p1.syncSend({ type: 'START_FIGHT', nodeId: 'a1-r0-c0', foeName: 'Wild Goose', bossMaxHp: 400 });

        await p1.syncSend({ type: 'PLAYER_HEART_UPDATE', hearts: 0, maxHearts: 5 });
        expect((await getSnap(stub))?.players.find(p => p.playerId === 'p1')?.caged).toBe(true);

        // Last uncaged climber (p2) disconnects -> p1 receives FIGHT_ENDED defeat ('both_caged') instead of stranding!
        const defeatP = p1.waitFor(m => m.type === 'FIGHT_ENDED' && m.outcome === 'defeat');
        p2.close();
        await defeatP;
        expect((await getSnap(stub))?.phase).toBe('defeat');
      } finally {
        p1.close();
        p2.close();
      }
    }

    // 3. Full 8P lobby expired-host eviction promotes existing lowest joined_order (p2) instead of new joiner (p9)
    //    + empty room reuse via initRoom resets cleanly
    {
      const { code } = await createRoomViaHttp();
      const stub = env.COOP_ROOM.getByName(code);
      const lobby: PbtWsClient[] = [];
      let p9: PbtWsClient | null = null;
      try {
        for (let i = 1; i <= 8; i++) {
          lobby.push(await connectPbtClient(code, `p${i}`, `Player${i}`));
        }
        // Disconnect host p1 and backdate p1 past COOP_RECONNECT_GRACE_MS
        lobby[0].close();
        await lobby[1].waitFor(
          m => m.type === 'PLAYER_PRESENCE' && m.player.playerId === 'p1' && m.event === 'disconnected',
        );
        await runInDurableObject(stub, async (_inst: CoopRoom, state) => {
          state.storage.sql.exec(
            `UPDATE players SET connected = 0, last_seen_at = ? WHERE player_id = 'p1'`,
            Date.now() - COOP_RECONNECT_GRACE_MS - 10_000,
          );
        });

        p9 = await connectPbtClient(code, 'p9', 'Newcomer9');
        const snap = (await getSnap(stub))!;
        expect(snap.players).toHaveLength(8);
        expect(snap.players.find(p => p.playerId === 'p1')).toBeUndefined();
        expect(snap.players.find(p => p.playerId === 'p2')?.role).toBe('host');
        expect(snap.players.find(p => p.playerId === 'p9')?.role).toBe('guest');
      } finally {
        for (const c of lobby) c.close();
        p9?.close();
      }

      // Empty room reuse resets cleanly
      await runInDurableObject(stub, async (_inst: CoopRoom, state) => {
        state.storage.sql.exec(`DELETE FROM players`);
      });
      const reinit = await stub.initRoom(code);
      expect(reinit.initialized).toBe(true);
      const freshSnap = (await getSnap(stub))!;
      expect(freshSnap.phase).toBe('lobby');
      expect(freshSnap.act).toBe(1);
      expect(freshSnap.floor).toBe(1);
      expect(freshSnap.currentNodeId).toBeNull();
      expect(freshSnap.fight).toBeNull();
      expect(freshSnap.seq).toBe(1);
    }
  }, 10_000);
});
