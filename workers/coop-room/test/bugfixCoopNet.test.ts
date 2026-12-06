import { env } from 'cloudflare:workers';
import { SELF, runInDurableObject } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import type {
  CoopClientMessage,
  CoopRoomSnapshot,
  CoopServerMessage,
} from '../../../src/coop/protocol';
import type {
  ItemFeedbackEntry,
  ListItemFeedbackResponse,
  ListMyFeedbackResponse,
} from '../../../src/feedback/protocol';
import type {
  LeaderboardResponse,
  SocialProfileWithToken,
} from '../../../src/social/protocol';
import type { CoopRoom } from '../src/coopRoom';
import type { SocialHub } from '../src/socialHub';

const TEST_ADMIN_KEY = 'test-feedback-admin-key';

interface TestWsClient {
  ws: WebSocket;
  messages: CoopServerMessage[];
  send(msg: CoopClientMessage): void;
  nextMessage<T extends CoopServerMessage['type']>(
    type: T,
    timeoutMs?: number,
  ): Promise<Extract<CoopServerMessage, { type: T }>>;
  waitFor(
    predicate: (msg: CoopServerMessage) => boolean,
    timeoutMs?: number,
  ): Promise<CoopServerMessage>;
  close(): void;
}

async function getSnap(stub: DurableObjectStub<CoopRoom>): Promise<CoopRoomSnapshot | null> {
  return (await stub.getRoomSnapshot()) as unknown as CoopRoomSnapshot | null;
}

async function createRoomViaHttp(): Promise<{ code: string; wsPath: string }> {
  const res = await SELF.fetch('https://coop.test/room', { method: 'POST' });
  expect(res.status).toBe(201);
  return (await res.json()) as { code: string; wsPath: string };
}

async function connectClient(
  code: string,
  playerId: string,
  name: string,
  extraParams?: Record<string, string>,
): Promise<TestWsClient> {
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
    const raw = typeof ev.data === 'string' ? ev.data : new TextDecoder().decode(ev.data as ArrayBuffer);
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
        reject(new Error(`Timed out waiting for message. Seen: ${messages.map(m => m.type).join(', ')}`));
      }, timeoutMs);
      waiters.push({ predicate, resolve, reject, timer });
    });
  };

  let cursor = 0;
  const nextMessage = <T extends CoopServerMessage['type']>(
    type: T,
    timeoutMs = 2000,
  ): Promise<Extract<CoopServerMessage, { type: T }>> => {
    for (let i = cursor; i < messages.length; i++) {
      if (messages[i].type === type) {
        cursor = i + 1;
        return Promise.resolve(messages[i] as Extract<CoopServerMessage, { type: T }>);
      }
    }
    return new Promise((resolve, reject) => {
      const predicate = (msg: CoopServerMessage) => msg.type === type;
      const timer = setTimeout(() => {
        const idx = waiters.findIndex(w => w.predicate === predicate);
        if (idx >= 0) waiters.splice(idx, 1);
        reject(new Error(`Timed out waiting for ${type}`));
      }, timeoutMs);
      waiters.push({
        predicate,
        resolve: msg => {
          cursor = messages.length;
          resolve(msg as Extract<CoopServerMessage, { type: T }>);
        },
        reject,
        timer,
      });
    });
  };

  return {
    ws,
    messages,
    send: msg => ws.send(JSON.stringify(msg)),
    nextMessage,
    waitFor,
    close: () => {
      try {
        ws.close(1000, 'test_done');
      } catch {
        /* ignore */
      }
    },
  };
}

async function createProfile(displayName: string): Promise<SocialProfileWithToken> {
  const res = await SELF.fetch('https://social.test/social/profile', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ displayName, fighter: 'Orange Tabby' }),
  });
  expect(res.status).toBe(201);
  return ((await res.json()) as { profile: SocialProfileWithToken }).profile;
}

describe('CoopRoom & Worker regression fixes', () => {
  it('BUG-NET-01: buildSnapshot updates timerUpdatedAt to match serverNow so remaining time is never double-subtracted', async () => {
    const { code } = await createRoomViaHttp();
    const host = await connectClient(code, 'p_host', 'Tabby', { fighter: 'Orange Tabby' });
    await host.nextMessage('SNAPSHOT');
    const guest = await connectClient(code, 'p_guest', 'Fox', { fighter: 'Sly Fox' });
    await guest.nextMessage('SNAPSHOT');

    host.send({ type: 'UPDATE_LOBBY', ready: true });
    guest.send({ type: 'UPDATE_LOBBY', ready: true });
    await host.waitFor(m => m.type === 'SNAPSHOT' && m.snapshot.players.every(p => p.ready));

    host.send({ type: 'START_CLIMB' });
    await host.waitFor(m => m.type === 'PHASE_ADVANCED' && m.toPhase === 'map');
    host.send({ type: 'VOTE_NODE', nodeId: 'r0-c0', nodeKind: 'skirmish', nextPhase: 'fight', confirm: true });
    await host.waitFor(m => m.type === 'NODE_SELECTED');
    host.send({ type: 'START_FIGHT', fightId: 'f-timer', nodeId: 'r0-c0', foeName: 'Clock Slime', bossMaxHp: 400, timerSec: 120 });
    await host.waitFor(m => m.type === 'FIGHT_STARTED');

    // Wait so startedAt < snapshot serverNow
    await new Promise(resolve => setTimeout(resolve, 40));

    const stub = env.COOP_ROOM.getByName(code);
    const snap = await getSnap(stub);
    expect(snap?.fight).toBeTruthy();
    expect(snap!.fight!.serverNow).toBeGreaterThan(snap!.fight!.startedAt);
    expect(snap!.fight!.timerUpdatedAt).toBe(snap!.fight!.serverNow);
    expect(snap!.fight!.timerRemainingMs).toBeLessThan(120_000);

    host.close();
    guest.close();
  });

  it('BUG-NET-02: initRoom resets stale room state when reusing an emptied room code', async () => {
    const { code } = await createRoomViaHttp();
    const host = await connectClient(code, 'p_host', 'Tabby', { fighter: 'Orange Tabby' });
    await host.nextMessage('SNAPSHOT');

    host.send({ type: 'UPDATE_LOBBY', ready: true, ascension: 4, themePacks: ['pyro_blasts'] });
    await host.waitFor(m => m.type === 'SNAPSHOT' && m.snapshot.ascension === 4);
    host.send({ type: 'SET_PHASE', phase: 'map', act: 2, floor: 5, currentNodeId: 'a2-r1-c0' });
    await host.waitFor(m => m.type === 'SNAPSHOT' && m.snapshot.phase === 'map');

    // Empty all players (simulating everyone leaving before the 30-min alarm fires)
    const stub = env.COOP_ROOM.getByName(code);
    host.close();
    await runInDurableObject(stub, async (_instance: CoopRoom, state) => {
      state.storage.sql.exec(`DELETE FROM players`);
      state.storage.sql.exec(`UPDATE room_state SET node_challenges_json = '{"p_host:n1":[1]}' WHERE id = 1`);
    });

    const reinit = await stub.initRoom(code);
    expect(reinit.initialized).toBe(true);
    const snap = await getSnap(stub);
    expect(snap?.phase).toBe('lobby');
    expect(snap?.ascension).toBe(0);
    expect(snap?.act).toBe(1);
    expect(snap?.floor).toBe(1);
    expect(snap?.currentNodeId).toBeNull();
    expect(snap?.seq).toBe(1);
    expect(snap?.fight).toBeNull();
    expect(snap?.themePacks).toEqual([]);
    expect(snap?.lockedNodeChallenges).toBeUndefined();
  });

  it('BUG-NET-03: onSetPhase preserves fight stats on victory/defeat and resets hearts & combo when returning to lobby', async () => {
    const { code } = await createRoomViaHttp();
    const host = await connectClient(code, 'p_host', 'Tabby', { fighter: 'Orange Tabby' });
    await host.nextMessage('SNAPSHOT');
    const guest = await connectClient(code, 'p_guest', 'Fox', { fighter: 'Sly Fox' });
    await guest.nextMessage('SNAPSHOT');

    host.send({ type: 'UPDATE_LOBBY', ready: true });
    guest.send({ type: 'UPDATE_LOBBY', ready: true });
    await host.waitFor(m => m.type === 'SNAPSHOT' && m.snapshot.players.every(p => p.ready));
    host.send({ type: 'START_CLIMB' });
    await host.waitFor(m => m.type === 'PHASE_ADVANCED' && m.toPhase === 'map');
    host.send({ type: 'VOTE_NODE', nodeId: 'a3-boss', nodeKind: 'boss', nextPhase: 'fight', confirm: true });
    await host.waitFor(m => m.type === 'NODE_SELECTED');
    host.send({ type: 'START_FIGHT', fightId: 'f-boss', nodeId: 'a3-boss', foeName: 'Sovereign', bossMaxHp: 500 });
    await host.waitFor(m => m.type === 'FIGHT_STARTED');

    host.send({ type: 'DEAL_DAMAGE', amount: 120, combo: 5 });
    guest.send({ type: 'PLAYER_HEART_UPDATE', hearts: 0, maxHearts: 5 });
    await host.waitFor(m => m.type === 'PLAYER_CAGED' && m.playerId === 'p_guest');

    // Transition to victory via SET_PHASE -> fight breakdown must be preserved!
    host.send({ type: 'SET_PHASE', phase: 'victory' });
    const victorySnap = await host.waitFor(m => m.type === 'SNAPSHOT' && m.snapshot.phase === 'victory');
    let victorySeq = 0;
    if (victorySnap.type === 'SNAPSHOT') {
      victorySeq = victorySnap.snapshot.seq;
      expect(victorySnap.snapshot.fight?.fightId).toBe('f-boss');
      expect(victorySnap.snapshot.fight?.damageByPlayer.p_host).toBe(120);
    }

    // Return to lobby via SET_PHASE -> hearts restored, combo reset, fight cleared
    host.send({ type: 'SET_PHASE', phase: 'lobby' });
    const lobbySnap = await host.waitFor(
      m => m.type === 'SNAPSHOT' && m.snapshot.phase === 'lobby' && m.snapshot.seq > victorySeq,
    );
    if (lobbySnap.type === 'SNAPSHOT') {
      expect(lobbySnap.snapshot.fight).toBeNull();
      const hostInfo = lobbySnap.snapshot.players.find(p => p.playerId === 'p_host');
      const guestInfo = lobbySnap.snapshot.players.find(p => p.playerId === 'p_guest');
      expect(hostInfo?.combo).toBe(0);
      expect(guestInfo?.hearts).toBe(guestInfo?.maxHearts);
      expect(guestInfo?.caged).toBe(false);
    }

    host.close();
    guest.close();
  });

  it('BUG-NET-04 & BUG-NET-05: SYNC_PLAYER_STATE preserves maxHearts up to 50 and heal gift does not refresh offline target lastSeenAt', async () => {
    const { code } = await createRoomViaHttp();
    const host = await connectClient(code, 'p_host', 'Tabby', { fighter: 'Orange Tabby' });
    await host.nextMessage('SNAPSHOT');
    const guest = await connectClient(code, 'p_guest', 'Fox', { fighter: 'Sly Fox' });
    await guest.nextMessage('SNAPSHOT');

    // High-HP Endless Summit build (maxHearts = 42 > old cap of 30)
    host.send({
      type: 'SYNC_PLAYER_STATE',
      build: {
        fighter: 'Orange Tabby',
        act: 4,
        floor: 28,
        hearts: 38,
        maxHearts: 42,
        coins: 500,
        weapons: ['blast-powder'],
        weaponLevels: { 'blast-powder': 5 },
        equippedEvolutions: {},
        unlockedEvolutions: [],
        skillNodes: [],
        upgrades: {},
        lastChallengeKinds: [],
      },
    });
    const stub = env.COOP_ROOM.getByName(code);
    await new Promise(resolve => setTimeout(resolve, 25));
    const snapHighHp = await getSnap(stub);
    const hostInfo = snapHighHp?.players.find(p => p.playerId === 'p_host');
    expect(hostInfo?.maxHearts).toBe(42);
    expect(hostInfo?.hearts).toBe(38);

    // Hurt guest, disconnect guest, backdate guest last_seen_at, then host sends heal gift
    guest.send({ type: 'PLAYER_HEART_UPDATE', hearts: 2, maxHearts: 5 });
    await host.waitFor(m => m.type === 'PLAYER_PRESENCE' && m.player.playerId === 'p_guest' && m.player.hearts === 2);
    guest.close();
    await host.waitFor(m => m.type === 'PLAYER_PRESENCE' && m.player.playerId === 'p_guest' && m.event === 'disconnected');

    const staleTimestamp = Date.now() - 30_000;
    await runInDurableObject(stub, async (_instance: CoopRoom, state) => {
      state.storage.sql.exec(`UPDATE players SET last_seen_at = ? WHERE player_id = 'p_guest'`, staleTimestamp);
    });

    host.send({ type: 'SEND_GIFT', kind: 'heal', targetPlayerId: 'p_guest' });
    const healed = await host.waitFor(
      m => m.type === 'PLAYER_PRESENCE' && m.player.playerId === 'p_guest' && m.player.hearts === 3,
    );
    expect(healed.type).toBe('PLAYER_PRESENCE');
    if (healed.type === 'PLAYER_PRESENCE') {
      expect(healed.player.lastSeenAt).toBe(staleTimestamp);
    }

    host.close();
  });

  it('BUG-NET-06: malformed percent-encoding returns 400 (never 500) and ?limit=abc defaults to 25 (not 1)', async () => {
    for (const [method, url] of [
      ['GET', 'https://coop.test/room/%ZZ/ws'],
      ['GET', 'https://coop.test/social/replay/%ZZ'],
      ['GET', 'https://coop.test/og/%ZZ'],
      ['GET', 'https://coop.test/r/%ZZ'],
      ['DELETE', 'https://coop.test/social/friends/%ZZ'],
      ['DELETE', 'https://coop.test/feedback/weapon/%ZZ'],
      ['PATCH', 'https://coop.test/feedback/%ZZ'],
    ] as const) {
      const res = await SELF.fetch(url, { method });
      expect(res.status, `${method} ${url}`).toBe(400);
    }

    // Submit 3 distinct player runs and query with non-numeric ?limit=abc
    for (let i = 1; i <= 3; i++) {
      const p = await createProfile(`Runner${i}`);
      const sub = await SELF.fetch('https://social.test/social/runs', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${p.token}`,
        },
        body: JSON.stringify({
          scope: 'adventure:1-9',
          mode: 'adventure',
          fighter: 'Orange Tabby',
          stats: {
            dpm: 100 * i,
            clearMs: 30_000 + i * 1000,
            biggestHit: 50 * i,
            totalDamage: 300,
            sets: 8,
            mistakes: 0,
            stars: 3,
            victory: true,
          },
          build: { fighter: 'Orange Tabby', weapons: [] },
        }),
      });
      expect(sub.status).toBe(201);
    }

    const lbRes = await SELF.fetch('https://social.test/social/leaderboard?scope=adventure:1-9&limit=abc');
    expect(lbRes.status).toBe(200);
    const lb = (await lbRes.json()) as LeaderboardResponse;
    expect(lb.entries.length).toBeGreaterThanOrEqual(3);
  });

  it('BUG-NET-07, BUG-NET-08 & BUG-NET-09: feedback code->token migration avoids duplicates, preserves targetName/parentId, clears archived reply on reopen, and cascades history delete', async () => {
    const devCode = 'NSH-MIGRATE1';
    const targetId = 'blast-powder:cluster-charge';

    // 1. Pre-profile submission via playerCode only
    const preRes = await SELF.fetch('https://social.test/feedback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        targetType: 'evolution',
        targetId,
        targetName: 'Cluster Charge',
        parentId: 'blast-powder',
        playerCode: devCode,
        authorName: 'Tester',
        verdict: 'needs_work',
        tags: ['weak'],
        note: 'Initial pre-profile note',
      }),
    });
    expect(preRes.status).toBe(201);
    const pre = (await preRes.json()) as { entry: ItemFeedbackEntry; created: boolean };

    // 2. Mint social profile and submit follow-up with bearer token + same playerCode, omitting targetName & parentId
    const profile = await createProfile('Tester');
    const migratedRes = await SELF.fetch('https://social.test/feedback', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${profile.token}`,
      },
      body: JSON.stringify({
        targetType: 'evolution',
        targetId,
        playerCode: devCode,
        verdict: 'love',
        tags: ['great_fantasy'],
        note: 'Updated after profile mint',
      }),
    });
    expect(migratedRes.status).toBe(200);
    const migrated = (await migratedRes.json()) as { entry: ItemFeedbackEntry; created: boolean };
    expect(migrated.created).toBe(false);
    expect(migrated.entry.id).toBe(pre.entry.id);
    // BUG-NET-08: preserves human-readable targetName and parentId when omitted on edit
    expect(migrated.entry.targetName).toBe('Cluster Charge');
    expect(migrated.entry.parentId).toBe('blast-powder');

    // BUG-NET-07: no duplicate row in /feedback/mine or global aggregates
    const mineRes = await SELF.fetch(`https://social.test/feedback/mine?playerCode=${devCode}`, {
      headers: { Authorization: `Bearer ${profile.token}` },
    });
    const mine = (await mineRes.json()) as ListMyFeedbackResponse;
    expect(mine.entries.filter(e => e.targetId === targetId)).toHaveLength(1);

    const listRes = await SELF.fetch(`https://social.test/feedback?targetId=${encodeURIComponent(targetId)}`);
    const list = (await listRes.json()) as ListItemFeedbackResponse;
    expect(list.aggregates[0]?.total).toBe(1);

    // 3. Archive with reply + version, then reopen -> agentReply & resolvedInVersion must clear
    const addrRes = await SELF.fetch(`https://social.test/feedback/${pre.entry.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'X-Admin-Key': TEST_ADMIN_KEY },
      body: JSON.stringify({
        status: 'addressed',
        agentReply: 'Buffed damage.',
        resolvedInVersion: '0.1.288',
      }),
    });
    expect(addrRes.status).toBe(200);

    const archRes = await SELF.fetch(`https://social.test/feedback/${pre.entry.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'X-Admin-Key': TEST_ADMIN_KEY },
      body: JSON.stringify({
        status: 'archived',
        agentReply: 'Archived after tune.',
        resolvedInVersion: '0.1.288',
      }),
    });
    expect(archRes.status).toBe(200);

    const reopenRes = await SELF.fetch('https://social.test/feedback', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${profile.token}`,
      },
      body: JSON.stringify({
        targetType: 'evolution',
        targetId,
        playerCode: devCode,
        verdict: 'needs_work',
        note: 'Reopened from archived',
      }),
    });
    expect(reopenRes.status).toBe(200);
    const reopened = (await reopenRes.json()) as { entry: ItemFeedbackEntry };
    expect(reopened.entry.status).toBe('open');
    expect(reopened.entry.agentReply).toBeUndefined();
    expect(reopened.entry.resolvedInVersion).toBeUndefined();

    // 4. BUG-NET-09: deleting feedback cascades to item_feedback_history (0 orphaned rows)
    const delRes = await SELF.fetch(
      `https://social.test/feedback/evolution/${encodeURIComponent(targetId)}?playerCode=${devCode}`,
      {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${profile.token}` },
      },
    );
    expect(delRes.status).toBe(200);
    expect(((await delRes.json()) as { removed: boolean }).removed).toBe(true);

    const hubStub = env.SOCIAL_HUB.getByName('global-social-hub');
    await runInDurableObject(hubStub, async (_instance: SocialHub, state) => {
      const orphans = state.storage.sql
        .exec<{ c: number }>(
          `SELECT COUNT(*) AS c FROM item_feedback_history WHERE feedback_id = ?`,
          pre.entry.id,
        )
        .toArray();
      expect(orphans[0]?.c).toBe(0);
    });
  });
});
