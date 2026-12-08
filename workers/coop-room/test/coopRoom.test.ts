import { env } from 'cloudflare:workers';
import {
  SELF,
  evictDurableObject,
  runDurableObjectAlarm,
  runInDurableObject,
} from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import {
  COOP_FIGHTER_NAMES,
  COOP_MAX_SINGLE_HIT_DAMAGE,
  COOP_REVIVE_HEARTS,
  isStrictRoomCode,
  type CoopClientMessage,
  type CoopRoomSnapshot,
  type CoopServerMessage,
} from '../../../src/coop/protocol';
import type { CoopRoom } from '../src/coopRoom';

interface TestWsClient {
  ws: WebSocket;
  messages: CoopServerMessage[];
  send(msg: CoopClientMessage): void;
  sendRaw(raw: string): void;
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
  expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*');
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
  expect(ws).toBeTruthy();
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
        reject(
          new Error(
            `Timed out waiting for ${type}. Seen from cursor ${cursor}: ${messages
              .slice(cursor)
              .map(m => m.type)
              .join(', ')}`,
          ),
        );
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
    sendRaw: raw => ws.send(raw),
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

async function setupActiveFight(bossMaxHp = 350): Promise<{
  code: string;
  host: TestWsClient;
  guest: TestWsClient;
}> {
  const { code } = await createRoomViaHttp();
  const host = await connectClient(code, 'p_host', 'Tabby', { fighter: 'Orange Tabby' });
  await host.nextMessage('SNAPSHOT');

  const guest = await connectClient(code, 'p_guest', 'Fox', { fighter: 'Sly Fox' });
  await guest.nextMessage('SNAPSHOT');

  host.send({ type: 'UPDATE_LOBBY', ready: true, seed: 1337, ascension: 2, themePacks: ['pyro_blasts', 'webs_echoes'] });
  guest.send({ type: 'UPDATE_LOBBY', ready: true });
  await guest.waitFor(m => m.type === 'SNAPSHOT' && m.snapshot.players.every(p => p.ready));

  host.send({ type: 'START_CLIMB' });
  await host.waitFor(m => m.type === 'PHASE_ADVANCED' && m.toPhase === 'map');
  await guest.waitFor(m => m.type === 'PHASE_ADVANCED' && m.toPhase === 'map');

  // Both vote for floor 1 skirmish node -> advances directly to preview
  host.send({ type: 'VOTE_NODE', nodeId: 'r0-c1', nodeKind: 'skirmish' });
  guest.send({ type: 'VOTE_NODE', nodeId: 'r0-c1', nodeKind: 'skirmish' });
  await host.waitFor(m => m.type === 'NODE_SELECTED' && m.nodeId === 'r0-c1');
  await guest.waitFor(m => m.type === 'NODE_SELECTED' && m.nodeId === 'r0-c1');

  // Both ready in preview -> advances to fight
  host.send({ type: 'PHASE_READY', ready: true });
  guest.send({ type: 'PHASE_READY', ready: true });
  await host.waitFor(m => m.type === 'PHASE_ADVANCED' && m.toPhase === 'fight');
  await guest.waitFor(m => m.type === 'PHASE_ADVANCED' && m.toPhase === 'fight');

  // Start authoritative fight
  host.send({
    type: 'START_FIGHT',
    fightId: 'fight-1',
    nodeId: 'r0-c1',
    foeName: 'Starlight Sentinel',
    bossMaxHp,
    timerSec: 120,
  });
  await host.waitFor(m => m.type === 'FIGHT_STARTED' && m.fight.bossHp === bossMaxHp);
  await guest.waitFor(m => m.type === 'FIGHT_STARTED' && m.fight.bossHp === bossMaxHp);

  return { code, host, guest };
}

describe('Cloudflare Worker HTTP routes & room creation', () => {
  it('serves GET /health and OPTIONS CORS preflight', async () => {
    const health = await SELF.fetch('https://coop.test/health');
    expect(health.status).toBe(200);
    expect(health.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(await health.json()).toEqual({ ok: true });

    const preflight = await SELF.fetch('https://coop.test/room', { method: 'OPTIONS' });
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get('Access-Control-Allow-Methods')).toContain('POST');
  });

  it('creates 4-char unambiguous uppercase room codes via POST /room', async () => {
    const created = await createRoomViaHttp();
    expect(created.code).toHaveLength(4);
    expect(isStrictRoomCode(created.code)).toBe(true);
    expect(created.code).not.toMatch(/[IO01]/);
    expect(created.wsPath).toBe(`/room/${created.code}/ws`);

    const stub = env.COOP_ROOM.getByName(created.code);
    const snap = await getSnap(stub);
    expect(snap?.code).toBe(created.code);
    expect(snap?.phase).toBe('lobby');
  });
});

describe('CoopRoom lobby, join limits, map voting, and phase barriers', () => {
  it('joins up to 8 climbers (Host + 7 Guests), rejects 9th climber, enforces ready checks, and syncs map voting', async () => {
    const { code } = await createRoomViaHttp();
    const host = await connectClient(code, 'p_host', 'Tabby', { fighter: 'Orange Tabby' });
    const hostSnap = await host.nextMessage('SNAPSHOT');
    expect(hostSnap.snapshot.players).toHaveLength(1);
    expect(hostSnap.snapshot.players[0].role).toBe('host');

    const guest = await connectClient(code, 'p_guest', 'Penguin', { fighter: 'Emperor Penguin' });
    const guestSnap = await guest.nextMessage('SNAPSHOT');
    expect(guestSnap.snapshot.players).toHaveLength(2);
    expect(guestSnap.snapshot.players[1].role).toBe('guest');

    // Non-host cannot start climb
    guest.send({ type: 'START_CLIMB' });
    const notHost = await guest.nextMessage('ERROR');
    expect(notHost.code).toBe('NOT_HOST');

    // Host cannot start until both are ready
    host.send({ type: 'START_CLIMB' });
    const notReady = await host.nextMessage('ERROR');
    expect(notReady.code).toBe('NOT_READY');

    // 8 players join into separate room to test 8-player max + distinct default fighters + 9th rejection
    const { code: code8p } = await createRoomViaHttp();
    const clients8p: TestWsClient[] = [];
    let lastSnap8p: Extract<CoopServerMessage, { type: 'SNAPSHOT' }> | null = null;
    for (let i = 1; i <= 8; i++) {
      const c = await connectClient(
        code8p,
        `p${i}`,
        `P${i}`,
        i === 1 ? { fighter: 'Orange Tabby' } : undefined,
      );
      lastSnap8p = await c.nextMessage('SNAPSHOT');
      clients8p.push(c);
    }
    expect(lastSnap8p?.snapshot.players).toHaveLength(8);
    expect(new Set(lastSnap8p?.snapshot.players.map(p => p.fighter)).size).toBe(8);

    // 9th climber is rejected with ROOM_FULL
    const ninth = await connectClient(code8p, 'p9', 'P9');
    const errMsg = await ninth.nextMessage('ERROR');
    expect(errMsg.code).toBe('ROOM_FULL');
    expect(errMsg.message).toContain('max 8 players');
    ninth.close();
    for (const c of clients8p) c.close();

    // Ready up and launch
    host.send({ type: 'UPDATE_LOBBY', ready: true, seed: 9001, ascension: 3 });
    guest.send({ type: 'UPDATE_LOBBY', ready: true });
    await host.waitFor(m => m.type === 'SNAPSHOT' && m.snapshot.players.every(p => p.ready));

    host.send({ type: 'START_CLIMB' });
    const adv = await guest.waitFor(m => m.type === 'PHASE_ADVANCED' && m.toPhase === 'map');
    expect(adv.type).toBe('PHASE_ADVANCED');

    // Divergent votes stay on map until consensus
    host.send({ type: 'VOTE_NODE', nodeId: 'r0-c0', nodeKind: 'shop' });
    guest.send({ type: 'VOTE_NODE', nodeId: 'r0-c2', nodeKind: 'campfire' });
    const voteUpdate = await host.waitFor(
      m => m.type === 'VOTE_UPDATED' && m.mapVotes.p_host === 'r0-c0' && m.mapVotes.p_guest === 'r0-c2',
    );
    expect(voteUpdate.type).toBe('VOTE_UPDATED');

    // Unanimous vote immediately advances both to shop
    guest.send({ type: 'VOTE_NODE', nodeId: 'r0-c0', nodeKind: 'shop' });
    const selected = await host.waitFor(
      m => m.type === 'NODE_SELECTED' && m.nodeId === 'r0-c0' && m.nextPhase === 'shop',
    );
    expect(selected.type).toBe('NODE_SELECTED');

    // Phase barrier: only advances back to map once BOTH ready up
    host.send({ type: 'PHASE_READY', ready: true });
    const readyUpdate = await guest.waitFor(
      m => m.type === 'PHASE_READY_UPDATED' && m.phaseReady.p_host === true && m.phaseReady.p_guest === false,
    );
    expect(readyUpdate.type).toBe('PHASE_READY_UPDATED');

    guest.send({ type: 'PHASE_READY', ready: true });
    const backToMap = await host.waitFor(
      m => m.type === 'PHASE_ADVANCED' && m.fromPhase === 'shop' && m.toPhase === 'map',
    );
    expect(backToMap.type).toBe('PHASE_ADVANCED');

    // Unanimous vote on a combat node enters Before-Fight preview; CANCEL_PREVIEW is LOCKED
    host.send({ type: 'VOTE_NODE', nodeId: 'r1-c0', nodeKind: 'skirmish' });
    guest.send({ type: 'VOTE_NODE', nodeId: 'r1-c0', nodeKind: 'skirmish' });
    await host.waitFor(
      m => m.type === 'NODE_SELECTED' && m.nodeId === 'r1-c0' && m.nextPhase === 'preview',
    );
    guest.send({ type: 'CANCEL_PREVIEW' });
    const lockedErr = await guest.waitFor(
      m => m.type === 'ERROR' && m.code === 'INVALID_PHASE',
    );
    expect(lockedErr.type).toBe('ERROR');
    const lockedSnap = await getSnap(env.COOP_ROOM.getByName(code));
    expect(lockedSnap?.phase).toBe('preview');
    expect(lockedSnap?.currentNodeId).toBe('r1-c0');

    host.close();
    guest.close();
  });
});

describe('CoopRoom authoritative combat, cross-parry, fairness stall, synergy, Golden Cage & gifts', () => {
  it('syncs authoritative Boss HP, clamps bogus single-hit damage, preserves HP on duplicate START_FIGHT, and handles KO -> reward', async () => {
    const startHp = COOP_MAX_SINGLE_HIT_DAMAGE * 2;
    const { code, host, guest } = await setupActiveFight(startHp);

    // Host deals normal damage
    host.send({ type: 'DEAL_DAMAGE', amount: 120, combo: 2, label: 'Rainbow Set' });
    const dmg1 = await guest.waitFor(
      m => m.type === 'BOSS_DAMAGED' && m.bossHp === startHp - 120 && m.amount === 120,
    );
    expect(dmg1.type).toBe('BOSS_DAMAGED');

    // Duplicate START_FIGHT from Guest for the same active node must NOT reset Boss HP!
    guest.send({
      type: 'START_FIGHT',
      fightId: 'fight-1',
      nodeId: 'r0-c1',
      foeName: 'Starlight Sentinel',
      bossMaxHp: startHp,
    });
    const reSnap = await guest.waitFor(
      m => m.type === 'SNAPSHOT' && m.snapshot.fight?.bossHp === startHp - 120,
    );
    expect(reSnap.type).toBe('SNAPSHOT');
    if (reSnap.type === 'SNAPSHOT') {
      expect(reSnap.snapshot.fight?.damageTimeline?.length).toBeGreaterThanOrEqual(2);
    }

    // Bogus huge damage packet is clamped to COOP_MAX_SINGLE_HIT_DAMAGE
    guest.send({ type: 'DEAL_DAMAGE', amount: COOP_MAX_SINGLE_HIT_DAMAGE * 10 });
    const clamped = await host.waitFor(
      m => m.type === 'BOSS_DAMAGED' && m.amount === COOP_MAX_SINGLE_HIT_DAMAGE,
    );
    expect(clamped.type).toBe('BOSS_DAMAGED');
    if (clamped.type === 'BOSS_DAMAGED') {
      expect(clamped.bossHp).toBe(startHp - 120 - COOP_MAX_SINGLE_HIT_DAMAGE);
    }

    // Finish the boss -> FIGHT_ENDED victory & phase advances to reward with endedAt recorded
    host.send({ type: 'DEAL_DAMAGE', amount: COOP_MAX_SINGLE_HIT_DAMAGE });
    const ended = await guest.waitFor(
      m => m.type === 'FIGHT_ENDED' && m.outcome === 'victory' && m.nextPhase === 'reward',
    );
    expect(ended.type).toBe('FIGHT_ENDED');
    const stub = env.COOP_ROOM.getByName(code);
    const snap = await getSnap(stub);
    expect(snap?.fight?.endedAt).toBeGreaterThan(0);
    expect(snap?.fight?.damageTimeline?.length).toBeGreaterThanOrEqual(2);

    host.close();
    guest.close();
  });

  it('keeps enemy counters player-specific (one player parrying never clears another player counter) and merges shared Synergy', async () => {
    const { code, host, guest } = await setupActiveFight(400);

    // Host enters parry windup independently
    host.send({ type: 'PARRY_REPORT', kind: 'windup_start', durationMs: 5000 });
    const hostWindup = await guest.waitFor(
      m =>
        m.type === 'PARRY_SYNC' &&
        m.fromPlayerId === 'p_host' &&
        m.kind === 'windup_start' &&
        m.playerSpecific === true,
    );
    expect(hostWindup.type).toBe('PARRY_SYNC');

    // Guest lands a perfect parry on THEIR board -> staggers ONLY Guest; Host remains in windup!
    guest.send({ type: 'PARRY_REPORT', kind: 'perfect', staggerMs: 6500 });
    const guestParry = await host.waitFor(
      m =>
        m.type === 'PARRY_SYNC' &&
        m.fromPlayerId === 'p_guest' &&
        m.kind === 'perfect' &&
        m.playerSpecific === true,
    );
    expect(guestParry.type).toBe('PARRY_SYNC');
    if (guestParry.type === 'PARRY_SYNC') {
      expect(guestParry.parryByPlayer?.p_guest).toBe('staggered');
      expect(guestParry.parryByPlayer?.p_host).toBe('windup');
      expect(guestParry.totalParries).toBe(1);
    }

    // Board counter status stays player-specific without stalling teammates
    host.send({ type: 'BOARD_COUNTER_STATUS', hasCounter: false });
    guest.send({ type: 'BOARD_COUNTER_STATUS', hasCounter: false });
    const counterMsg = await host.waitFor(
      m =>
        m.type === 'PARRY_SYNC' &&
        m.kind === 'counter_status' &&
        m.boardHasCounter.p_host === false &&
        m.boardHasCounter.p_guest === false,
    );
    if (counterMsg.type === 'PARRY_SYNC') {
      expect(counterMsg.fairnessStalled).toBe(false);
    }

    const stub = env.COOP_ROOM.getByName(code);
    const snap = await getSnap(stub);
    expect(snap?.fight?.parryByPlayer?.p_host).toBe('windup');
    expect(snap?.fight?.parryByPlayer?.p_guest).toBe('staggered');

    // Shared party-wide Synergy Graph deltas accumulate across both players (SYNERGY_DELTA is the
    // single source of truth for synergy.parries so PARRY_REPORT does NOT double-count it!)
    host.send({ type: 'SYNERGY_DELTA', deltas: { burn: 4, links: 2, holo: 1 } });
    guest.send({ type: 'SYNERGY_DELTA', deltas: { burn: 3, marks: 5, echoes: 2, parries: 1 } });
    const merged = await host.waitFor(
      m =>
        m.type === 'SYNERGY_SYNC' &&
        m.synergy.burn === 7 &&
        m.synergy.links === 2 &&
        m.synergy.marks === 5 &&
        m.synergy.echoes === 2 &&
        m.synergy.parries === 1,
    );
    expect(merged.type).toBe('SYNERGY_SYNC');

    host.close();
    guest.close();
  });

  it('keeps a KO’d player out for the fight (no mid-fight revives), revives survivors at 1 ♥ on win, and ends in defeat when ALL are KO’d', async () => {
    const { code, host, guest } = await setupActiveFight(600);

    // Guest drops to 0 hearts -> KO/caged (does NOT trigger defeat while Host is alive)
    guest.send({ type: 'PLAYER_HEART_UPDATE', hearts: 0 });
    const caged = await host.waitFor(
      m => m.type === 'PLAYER_CAGED' && m.playerId === 'p_guest' && m.rescueNeeded === 3,
    );
    expect(caged.type).toBe('PLAYER_CAGED');

    // Host lands 3 non-lethal Sets + 1 Parry -> Guest stays KO'd (0 mid-fight revives, Pure Brotato!)
    host.send({ type: 'DEAL_DAMAGE', amount: 25 });
    host.send({ type: 'DEAL_DAMAGE', amount: 25 });
    host.send({ type: 'DEAL_DAMAGE', amount: 25 });
    host.send({ type: 'PARRY_REPORT', kind: 'parry' });
    await guest.waitFor(m => m.type === 'PARRY_SYNC' && m.parryPhase === 'staggered');

    const stub = env.COOP_ROOM.getByName(code);
    const midSnap = await getSnap(stub);
    const guestMid = midSnap?.players.find(p => p.playerId === 'p_guest');
    expect(guestMid?.caged).toBe(true);
    expect(guestMid?.hearts).toBe(0);

    // Host deals lethal damage -> Host wins & Guest returns with COOP_REVIVE_HEARTS (1 ♥)!
    host.send({ type: 'DEAL_DAMAGE', amount: 525 });
    const revivedOnWin = await guest.waitFor(
      m =>
        m.type === 'PLAYER_REVIVED' &&
        m.playerId === 'p_guest' &&
        m.reason === 'fight_won' &&
        m.hearts === COOP_REVIVE_HEARTS,
    );
    expect(revivedOnWin.type).toBe('PLAYER_REVIVED');
    expect(COOP_REVIVE_HEARTS).toBe(1);
    await host.waitFor(m => m.type === 'FIGHT_ENDED' && m.outcome === 'victory' && m.nextPhase === 'reward');

    const postWinSnap = await getSnap(stub);
    const guestAfterWin = postWinSnap?.players.find(p => p.playerId === 'p_guest');
    expect(guestAfterWin?.caged).toBe(false);
    expect(guestAfterWin?.hearts).toBe(1);

    host.close();
    guest.close();

    // Fresh fight: BOTH players hit 0 hearts -> defeat ('both_caged')
    const fight2 = await setupActiveFight(600);
    fight2.host.send({ type: 'PLAYER_HEART_UPDATE', hearts: 0 });
    await fight2.guest.waitFor(m => m.type === 'PLAYER_CAGED' && m.playerId === 'p_host');

    fight2.guest.send({ type: 'PLAYER_HEART_UPDATE', hearts: 0 });
    const defeat = await fight2.host.waitFor(
      m =>
        m.type === 'FIGHT_ENDED' &&
        m.outcome === 'defeat' &&
        m.reason === 'both_caged' &&
        m.nextPhase === 'defeat',
    );
    expect(defeat.type).toBe('FIGHT_ENDED');

    fight2.host.close();
    fight2.guest.close();
  });

  it('delivers Ally Gifts (wild_card, heal, cleanse, shop_gift) and Emotes', async () => {
    const { host, guest } = await setupActiveFight(300);

    // Guest takes damage to 3/5 hearts
    guest.send({ type: 'PLAYER_HEART_UPDATE', hearts: 3 });
    await host.waitFor(
      m => m.type === 'PLAYER_PRESENCE' && m.player.playerId === 'p_guest' && m.player.hearts === 3,
    );

    // Host sends wild_card gift
    host.send({ type: 'SEND_GIFT', kind: 'wild_card', label: 'Tabby sent a Wild Card!' });
    const wildGift = await guest.waitFor(
      m => m.type === 'GIFT_RECEIVED' && m.kind === 'wild_card' && m.toPlayerId === 'p_guest',
    );
    expect(wildGift.type).toBe('GIFT_RECEIVED');

    // Host sends heal gift -> updates Guest's authoritative hearts to 4
    host.send({ type: 'SEND_GIFT', kind: 'heal' });
    const healGift = await guest.waitFor(
      m => m.type === 'GIFT_RECEIVED' && m.kind === 'heal' && m.toPlayerId === 'p_guest',
    );
    expect(healGift.type).toBe('GIFT_RECEIVED');
    const healedPresence = await guest.waitFor(
      m => m.type === 'PLAYER_PRESENCE' && m.player.playerId === 'p_guest' && m.player.hearts === 4,
    );
    expect(healedPresence.type).toBe('PLAYER_PRESENCE');

    // Host sends shop weapon gift + emote
    host.send({
      type: 'SEND_GIFT',
      kind: 'shop_gift',
      shopGift: { giftType: 'weapon', weaponId: 'blast-powder', weaponLevel: 2 },
    });
    const shopGift = await guest.waitFor(
      m =>
        m.type === 'GIFT_RECEIVED' &&
        m.kind === 'shop_gift' &&
        m.shopGift?.weaponId === 'blast-powder',
    );
    expect(shopGift.type).toBe('GIFT_RECEIVED');

    guest.send({ type: 'EMOTE', emote: 'cheer', text: 'You got this!' });
    const emote = await host.waitFor(
      m => m.type === 'EMOTE_RECEIVED' && m.fromPlayerId === 'p_guest' && m.emote === 'cheer',
    );
    expect(emote.type).toBe('EMOTE_RECEIVED');

    host.close();
    guest.close();
  });

});

describe('CoopRoom reconnect SNAPSHOT resilience & SQLite alarm cleanup', () => {
  it('hydrates full authoritative SNAPSHOT on reconnect within grace window and cleans up via alarm()', async () => {
    const { code, host, guest } = await setupActiveFight(400);

    // Guest disconnects mid-fight
    guest.close();
    await host.waitFor(
      m => m.type === 'PLAYER_PRESENCE' && m.player.playerId === 'p_guest' && m.event === 'disconnected',
    );

    // Host deals damage & accumulates synergy while Guest is offline
    host.send({ type: 'DEAL_DAMAGE', amount: 90, combo: 3 });
    host.send({ type: 'SYNERGY_DELTA', deltas: { burn: 5 } });
    await host.waitFor(m => m.type === 'SYNERGY_SYNC' && m.synergy.burn === 5);

    // Guest reconnects with same playerId -> immediately receives authoritative SNAPSHOT!
    const guestRejoined = await connectClient(code, 'p_guest', 'Fox');
    const hydrated = await guestRejoined.nextMessage('SNAPSHOT');
    expect(hydrated.snapshot.phase).toBe('fight');
    expect(hydrated.snapshot.fight?.bossHp).toBe(310);
    expect(hydrated.snapshot.fight?.synergy.burn).toBe(5);
    expect(hydrated.snapshot.players.find(p => p.playerId === 'p_guest')?.connected).toBe(true);

    const presenceReconnected = await host.waitFor(
      m => m.type === 'PLAYER_PRESENCE' && m.player.playerId === 'p_guest' && m.event === 'reconnected',
    );
    expect(presenceReconnected.type).toBe('PLAYER_PRESENCE');

    // Verify SQLite directly inside the DO & verify inactivity alarm is scheduled
    const stub = env.COOP_ROOM.getByName(code);
    await runInDurableObject(stub, async (_instance: CoopRoom, state) => {
      const alarm = await state.storage.getAlarm();
      expect(alarm).not.toBeNull();
      const rows = state.storage.sql.exec<{ phase: string }>(`SELECT phase FROM room_state WHERE id = 1`).toArray();
      expect(rows[0]?.phase).toBe('fight');
    });

    // Evict DO while keeping hibernatable WebSockets open -> wake up via message and verify SQLite recovery!
    await evictDurableObject(stub, { webSockets: 'hibernate' });
    guestRejoined.send({ type: 'DEAL_DAMAGE', amount: 30, combo: 1 });
    const postHibernateDmg = await host.waitFor(
      m => m.type === 'BOSS_DAMAGED' && m.fromPlayerId === 'p_guest' && m.bossHp === 280,
    );
    expect(postHibernateDmg.type).toBe('BOSS_DAMAGED');

    // Running alarm while sockets are connected preserves room state and reschedules
    const ranWhileActive = await runDurableObjectAlarm(stub);
    expect(ranWhileActive).toBe(true);
    expect((await getSnap(stub))?.fight?.bossHp).toBe(280);

    // Close all sockets -> wait briefly for close handlers -> run inactivity alarm -> room wiped cleanly
    host.close();
    guestRejoined.close();
    await new Promise(resolve => setTimeout(resolve, 50));

    const ranAfterIdle = await runDurableObjectAlarm(stub);
    expect(ranAfterIdle).toBe(true);
    expect(await getSnap(stub)).toBeNull();
  });

  it('handles ping/pong heartbeat, fight timeout defeat, and host-confirmed map vote + cancel preview', async () => {
    const { code } = await createRoomViaHttp();
    const host = await connectClient(code, 'p_host', 'Tabby', { fighter: 'Orange Tabby' });
    await host.nextMessage('SNAPSHOT');

    // Ping/pong edge auto-response
    const pongReceived = new Promise<string>((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('pong timeout')), 1500);
      host.ws.addEventListener('message', (ev: MessageEvent) => {
        if (ev.data === 'pong') {
          clearTimeout(t);
          resolve('pong');
        }
      });
    });
    host.sendRaw('ping');
    expect(await pongReceived).toBe('pong');

    const guest = await connectClient(code, 'p_guest', 'Fox', { fighter: 'Sly Fox' });
    await guest.nextMessage('SNAPSHOT');

    host.send({ type: 'UPDATE_LOBBY', ready: true });
    guest.send({ type: 'UPDATE_LOBBY', ready: true });
    await host.waitFor(m => m.type === 'SNAPSHOT' && m.snapshot.players.every(p => p.ready));

    host.send({ type: 'START_CLIMB' });
    await host.waitFor(m => m.type === 'PHASE_ADVANCED' && m.toPhase === 'map');

    // Host confirm advances even before guest clicks
    host.send({ type: 'VOTE_NODE', nodeId: 'r0-c2', nodeKind: 'elite', confirm: true });
    const selected = await guest.waitFor(
      m => m.type === 'NODE_SELECTED' && m.nodeId === 'r0-c2' && m.nextPhase === 'preview',
    );
    expect(selected.type).toBe('NODE_SELECTED');

    // Cancel preview is strictly locked once party enters Before Battle
    host.send({ type: 'CANCEL_PREVIEW' });
    const previewLocked = await host.waitFor(m => m.type === 'ERROR' && m.code === 'INVALID_PHASE');
    expect(previewLocked.type).toBe('ERROR');
    expect((await getSnap(env.COOP_ROOM.getByName(code)))?.phase).toBe('preview');

    // Both ready in preview -> advances to fight, then direct fight + timeout defeat
    host.send({ type: 'PHASE_READY', ready: true });
    guest.send({ type: 'PHASE_READY', ready: true });
    await guest.waitFor(m => m.type === 'PHASE_ADVANCED' && m.fromPhase === 'preview' && m.toPhase === 'fight');

    // Direct fight + validated timeout defeat
    host.send({
      type: 'START_FIGHT',
      nodeId: 'r0-c2',
      foeName: 'Clock Wraith',
      bossMaxHp: 250,
      timerSec: 15,
    });
    await guest.waitFor(m => m.type === 'FIGHT_STARTED' && m.fight.foeName === 'Clock Wraith');

    // Premature FIGHT_TIMEOUT while server timer still has time left MUST NOT end fight — replies TIME_SYNC!
    host.send({ type: 'FIGHT_TIMEOUT' });
    const timeSync = await host.waitFor(m => m.type === 'TIME_SYNC' && m.timerRemainingMs > 0);
    expect(timeSync.type).toBe('TIME_SYNC');
    expect((await getSnap(env.COOP_ROOM.getByName(code)))?.phase).toBe('fight');

    // Once remaining timer reaches 0 via TIME_DELTA, server authoritatively ends the fight as timeout defeat
    host.send({ type: 'TIME_DELTA', deltaSec: -20 });
    const timedOut = await guest.waitFor(
      m =>
        m.type === 'FIGHT_ENDED' &&
        m.outcome === 'defeat' &&
        m.reason === 'timeout' &&
        m.nextPhase === 'defeat',
    );
    expect(timedOut.type).toBe('FIGHT_ENDED');

    host.close();
    guest.close();
  });

  it('supports all 14+ fighters and completes full 3-Act multi-battle runs without stale fight leaks or INVALID_PHASE Continue locks', async () => {
    const { code } = await createRoomViaHttp();

    // Connect with a non-OG fighter via WS query string (and verify legacy 'Cinder Drake' normalizes to 'Ember Tiger')
    const host = await connectClient(code, 'p_host', 'Tiger', { fighter: 'Cinder Drake' });
    const hostSnap0 = await host.nextMessage('SNAPSHOT');
    expect(hostSnap0.snapshot.players[0].fighter).toBe('Ember Tiger');

    // Connect with legacy alias -> normalized to Axolotl
    const guest = await connectClient(code, 'p_guest', 'Axi', { fighter: 'Pelican' });
    const guestSnap0 = await guest.nextMessage('SNAPSHOT');
    expect(guestSnap0.snapshot.players[1].fighter).toBe('Axolotl');

    // Cycle every canonical fighter in COOP_FIGHTER_NAMES + future fighter via UPDATE_LOBBY
    for (const fighter of COOP_FIGHTER_NAMES) {
      host.send({ type: 'UPDATE_LOBBY', fighter });
      const snap = await host.waitFor(
        m => m.type === 'SNAPSHOT' && m.snapshot.players[0]?.fighter === fighter,
      );
      expect(snap.type).toBe('SNAPSHOT');
    }

    // Forward-compatibility: future fighter name on wire is preserved rather than snapping back
    guest.send({ type: 'UPDATE_LOBBY', fighter: 'Moon Owl' as unknown as (typeof COOP_FIGHTER_NAMES)[number] });
    const futureSnap = await guest.waitFor(
      m => m.type === 'SNAPSHOT' && m.snapshot.players[1]?.fighter === ('Moon Owl' as unknown as string),
    );
    expect(futureSnap.type).toBe('SNAPSHOT');

    // Set final pair (Ember Tiger + March Hare) and launch climb
    host.send({ type: 'UPDATE_LOBBY', fighter: 'Ember Tiger', ready: true });
    guest.send({ type: 'UPDATE_LOBBY', fighter: 'March Hare', ready: true });
    await host.waitFor(
      m =>
        m.type === 'SNAPSHOT' &&
        m.snapshot.players[0]?.fighter === 'Ember Tiger' &&
        m.snapshot.players[1]?.fighter === 'March Hare' &&
        m.snapshot.players.every(p => p.ready),
    );

    host.send({ type: 'START_CLIMB', seed: 4242, ascension: 0 });
    await host.waitFor(m => m.type === 'PHASE_ADVANCED' && m.toPhase === 'map');
    await guest.waitFor(m => m.type === 'PHASE_ADVANCED' && m.toPhase === 'map');

    const stub = env.COOP_ROOM.getByName(code);
    const allErrors = () =>
      [...host.messages, ...guest.messages].filter(m => m.type === 'ERROR');

    const playCombatNode = async (
      nodeId: string,
      kind: 'skirmish' | 'elite' | 'boss',
      bossMaxHp: number,
      act: number,
      floor: number,
      nextPhaseAfterReward: 'map' | 'victory',
      nextAct: number,
    ) => {
      host.send({ type: 'VOTE_NODE', nodeId, nodeKind: kind, nextPhase: 'fight' });
      guest.send({ type: 'VOTE_NODE', nodeId, nodeKind: kind, nextPhase: 'fight' });

      const selSnap = await host.waitFor(
        m => m.type === 'SNAPSHOT' && m.snapshot.currentNodeId === nodeId && m.snapshot.phase === 'fight',
      );
      if (selSnap.type === 'SNAPSHOT') {
        // Crucial regression check: previous fight MUST be cleared before START_FIGHT arrives
        expect(selSnap.snapshot.fight).toBeNull();
      }

      host.send({ type: 'START_FIGHT', fightId: `f-${act}-${floor}`, nodeId, foeName: `Foe ${act}-${floor}`, bossMaxHp });
      guest.send({ type: 'START_FIGHT', fightId: `f-${act}-${floor}`, nodeId, foeName: `Foe ${act}-${floor}`, bossMaxHp });
      await host.waitFor(m => m.type === 'FIGHT_STARTED' && m.fight.nodeId === nodeId && m.fight.bossHp === bossMaxHp);
      await guest.waitFor(m => m.type === 'FIGHT_STARTED' && m.fight.nodeId === nodeId && m.fight.bossHp === bossMaxHp);

      // Deal damage from both players to KO
      host.send({ type: 'DEAL_DAMAGE', amount: Math.ceil(bossMaxHp / 2), combo: 1 });
      guest.send({ type: 'DEAL_DAMAGE', amount: bossMaxHp, combo: 2 });
      await host.waitFor(m => m.type === 'FIGHT_ENDED' && m.fight.nodeId === nodeId && m.outcome === 'victory');
      await guest.waitFor(m => m.type === 'FIGHT_ENDED' && m.fight.nodeId === nodeId && m.outcome === 'victory');

      // Delayed duplicate START_FIGHT after KO must NOT revert room back to 'fight'
      guest.send({ type: 'START_FIGHT', fightId: `f-${act}-${floor}`, nodeId, foeName: `Foe ${act}-${floor}`, bossMaxHp });
      const postDup = await getSnap(stub);
      expect(postDup?.phase).toBe('reward');

      // Continue barrier out of reward
      host.send({ type: 'PHASE_READY', ready: true, nextPhase: nextPhaseAfterReward, act: nextAct, floor });
      guest.send({ type: 'PHASE_READY', ready: true, nextPhase: nextPhaseAfterReward, act: nextAct, floor });
      const adv = await host.waitFor(
        m =>
          m.type === 'SNAPSHOT' &&
          m.snapshot.phase === nextPhaseAfterReward &&
          m.snapshot.act === nextAct &&
          (nextPhaseAfterReward === 'map' ? m.snapshot.fight === null : m.snapshot.fight !== null),
      );
      expect(adv.type).toBe('SNAPSHOT');
      await guest.waitFor(
        m =>
          m.type === 'SNAPSHOT' &&
          m.snapshot.phase === nextPhaseAfterReward &&
          m.snapshot.act === nextAct &&
          (nextPhaseAfterReward === 'map' ? m.snapshot.fight === null : m.snapshot.fight !== null),
      );
    };

    const visitNonCombatNode = async (
      nodeId: string,
      kind: 'shop' | 'campfire' | 'event' | 'treasure',
      floor: number,
    ) => {
      host.send({ type: 'VOTE_NODE', nodeId, nodeKind: kind });
      guest.send({ type: 'VOTE_NODE', nodeId, nodeKind: kind });
      await host.waitFor(m => m.type === 'NODE_SELECTED' && m.nodeId === nodeId && m.nextPhase === kind);
      host.send({ type: 'PHASE_READY', ready: true, nextPhase: 'map', floor });
      guest.send({ type: 'PHASE_READY', ready: true, nextPhase: 'map', floor });
      await host.waitFor(m => m.type === 'PHASE_ADVANCED' && m.fromPhase === kind && m.toPhase === 'map');
      await guest.waitFor(m => m.type === 'PHASE_ADVANCED' && m.fromPhase === kind && m.toPhase === 'map');
    };

    // Act 1: Battle 1 (2× = 188 HP) -> Battle 2 (312 HP) -> Elite (532 HP) -> Campfire -> Event -> Shop -> Boss (1380 HP)
    await playCombatNode('a1-r0-c0', 'skirmish', 188, 1, 1, 'map', 1);
    await playCombatNode('a1-r1-c1', 'skirmish', 312, 1, 2, 'map', 1);
    await playCombatNode('a1-r2-c1', 'elite', 532, 1, 3, 'map', 1);
    await visitNonCombatNode('a1-r3-c1', 'campfire', 4);
    await visitNonCombatNode('a1-r4-c1', 'event', 5);
    await visitNonCombatNode('a1-r5-c1', 'shop', 6);
    await playCombatNode('a1-r6-c1', 'boss', 1380, 1, 7, 'map', 2);

    const act2Snap = await getSnap(stub);
    expect(act2Snap?.act).toBe(2);
    expect(act2Snap?.currentNodeId).toBeNull();
    expect(act2Snap?.fight).toBeNull();

    // Act 2: Skirmish + Treasure + Act 2 Boss -> Act 3
    await playCombatNode('a2-r0-c0', 'skirmish', 796, 2, 8, 'map', 2);
    await visitNonCombatNode('a2-r3-c0', 'treasure', 9);
    await playCombatNode('a2-r6-c1', 'boss', 2940, 2, 10, 'map', 3);

    const act3Snap = await getSnap(stub);
    expect(act3Snap?.act).toBe(3);
    expect(act3Snap?.currentNodeId).toBeNull();
    expect(act3Snap?.fight).toBeNull();

    // Act 3: Skirmish + Act 3 Boss -> Summit Victory!
    await playCombatNode('a3-r0-c0', 'skirmish', 1960, 3, 11, 'map', 3);
    await playCombatNode('a3-r6-c1', 'boss', 5163, 3, 12, 'victory', 3);

    const finalSnap = await getSnap(stub);
    expect(finalSnap?.phase).toBe('victory');
    expect(allErrors()).toEqual([]);

    host.close();
    guest.close();
  });

  it('orchestrates a 4-Player Co-Op Party: unanimous map vote, 4× Boss HP, targeted/lowest-HP gifts, and partial vs full Cage wipe', async () => {
    const { code } = await createRoomViaHttp();
    const p1 = await connectClient(code, 'p1', 'Tabby', { fighter: 'Orange Tabby' });
    await p1.nextMessage('SNAPSHOT');
    const p2 = await connectClient(code, 'p2', 'Fox', { fighter: 'Sly Fox' });
    await p2.nextMessage('SNAPSHOT');
    const p3 = await connectClient(code, 'p3', 'Penguin', { fighter: 'Emperor Penguin' });
    await p3.nextMessage('SNAPSHOT');
    const p4 = await connectClient(code, 'p4', 'Panda', { fighter: 'Panda' });
    await p4.nextMessage('SNAPSHOT');

    const allReady = p1.waitFor(
      m => m.type === 'SNAPSHOT' && m.snapshot.players.length === 4 && m.snapshot.players.every(p => p.ready),
    );
    for (const c of [p1, p2, p3, p4]) c.send({ type: 'UPDATE_LOBBY', ready: true });
    await allReady;

    const mapPhaseP = p4.waitFor(m => m.type === 'PHASE_ADVANCED' && m.toPhase === 'map');
    p1.send({ type: 'START_CLIMB', seed: 4444, ascension: 0 });
    await mapPhaseP;

    // 3 of 4 voting does NOT advance yet; 4th vote triggers unanimous NODE_SELECTED
    const threeVotesP = p1.waitFor(
      m => m.type === 'VOTE_UPDATED' && Object.values(m.mapVotes).filter(Boolean).length === 3,
    );
    p1.send({ type: 'VOTE_NODE', nodeId: 'a1-r0-c0', nodeKind: 'skirmish' });
    p2.send({ type: 'VOTE_NODE', nodeId: 'a1-r0-c0', nodeKind: 'skirmish' });
    p3.send({ type: 'VOTE_NODE', nodeId: 'a1-r0-c0', nodeKind: 'skirmish' });
    await threeVotesP;

    const selectedP = p1.waitFor(m => m.type === 'NODE_SELECTED' && m.nodeId === 'a1-r0-c0');
    p4.send({ type: 'VOTE_NODE', nodeId: 'a1-r0-c0', nodeKind: 'skirmish' });
    await selectedP;

    // Launch 4× HP battle (94 * 4 = 376)
    const fightStartedP = p4.waitFor(m => m.type === 'FIGHT_STARTED' && m.fight.bossMaxHp === 376);
    p1.send({ type: 'START_FIGHT', nodeId: 'a1-r0-c0', foeName: 'Meadow Pack', bossMaxHp: 376 });
    await fightStartedP;

    // Targeted Wild Card gift reaches p3 specifically (not p2/p4)
    const p3GiftP = p3.waitFor(m => m.type === 'GIFT_RECEIVED' && m.toPlayerId === 'p3');
    p1.send({ type: 'SEND_GIFT', kind: 'wild_card', targetPlayerId: 'p3' });
    const p3Gift = await p3GiftP;
    expect(p3Gift.type).toBe('GIFT_RECEIVED');

    // Untagged heal gift auto-targets lowest-HP injured ally (p4 at 1/5 hearts)
    const p4HurtP = p1.waitFor(
      m => m.type === 'PLAYER_PRESENCE' && m.player.playerId === 'p4' && m.player.hearts === 1,
    );
    p4.send({ type: 'PLAYER_HEART_UPDATE', hearts: 1, maxHearts: 5 });
    await p4HurtP;

    const healEvP = p4.waitFor(m => m.type === 'GIFT_RECEIVED' && m.kind === 'heal');
    p1.send({ type: 'SEND_GIFT', kind: 'heal' });
    const healEv = await healEvP;
    expect(healEv.type).toBe('GIFT_RECEIVED');
    if (healEv.type === 'GIFT_RECEIVED') {
      expect(healEv.toPlayerId).toBe('p4');
    }

    // Caging 1 player does NOT end the 4P fight and ally parry does NOT revive mid-fight; caging all 4 ends in defeat
    const p2CagedP = p1.waitFor(m => m.type === 'PLAYER_CAGED' && m.playerId === 'p2');
    p2.send({ type: 'PLAYER_HEART_UPDATE', hearts: 0, maxHearts: 5 });
    await p2CagedP;

    const p3ParryP = p1.waitFor(m => m.type === 'PARRY_SYNC' && m.parryPhase === 'staggered');
    p3.send({ type: 'PARRY_REPORT', kind: 'parry', staggerMs: 4000 });
    await p3ParryP;
    const stub4 = env.COOP_ROOM.getByName(code);
    const snap4Mid = await getSnap(stub4);
    expect(snap4Mid?.phase).toBe('fight');
    expect(snap4Mid?.players.find(p => p.playerId === 'p2')?.caged).toBe(true);

    // Now remaining survivors drop to 0 hearts -> defeat ('both_caged')
    const wipeP = p1.waitFor(m => m.type === 'FIGHT_ENDED' && m.outcome === 'defeat');
    for (const c of [p1, p3, p4]) {
      c.send({ type: 'PLAYER_HEART_UPDATE', hearts: 0, maxHearts: 5 });
    }
    const wipe = await wipeP;
    expect(wipe.type).toBe('FIGHT_ENDED');

    p1.close();
    p2.close();
    p3.close();
    p4.close();
  });

  it('removes lobby leavers cleanly on LEAVE_LOBBY, promotes next host if host leaves, and blocks stale 3P/4P parry windup races', async () => {
    const { code } = await createRoomViaHttp();
    const p1 = await connectClient(code, 'p1', 'Host Tabby', { fighter: 'Orange Tabby' });
    await p1.nextMessage('SNAPSHOT');
    const p2 = await connectClient(code, 'p2', 'Guest Fox', { fighter: 'Sly Fox' });
    await p2.nextMessage('SNAPSHOT');
    const p3 = await connectClient(code, 'p3', 'Guest Penguin', { fighter: 'Emperor Penguin' });
    await p3.nextMessage('SNAPSHOT');

    // Guest 3 leaves lobby -> remaining players drop from 3 to 2 and can ready/start cleanly
    p3.send({ type: 'LEAVE_LOBBY' });
    const afterP3Leave = await p1.waitFor(
      m => m.type === 'SNAPSHOT' && m.snapshot.players.length === 2,
    );
    expect(afterP3Leave.type).toBe('SNAPSHOT');
    p3.close();

    // Host leaves lobby -> p2 is promoted to 'host' and can welcome a replacement player
    p1.send({ type: 'LEAVE_LOBBY' });
    const promotedSnap = await p2.waitFor(
      m =>
        m.type === 'SNAPSHOT' &&
        m.snapshot.players.length === 1 &&
        m.snapshot.players[0].playerId === 'p2' &&
        m.snapshot.players[0].role === 'host',
    );
    expect(promotedSnap.type).toBe('SNAPSHOT');
    p1.close();

    const p4 = await connectClient(code, 'p4', 'Replacement Panda', { fighter: 'Panda' });
    await p4.nextMessage('SNAPSHOT');
    p2.send({ type: 'UPDATE_LOBBY', ready: true });
    p4.send({ type: 'UPDATE_LOBBY', ready: true });
    await p2.waitFor(m => m.type === 'SNAPSHOT' && m.snapshot.players.every(p => p.ready));

    p2.send({ type: 'START_CLIMB' });
    await p2.waitFor(m => m.type === 'PHASE_ADVANCED' && m.toPhase === 'map');
    p2.send({ type: 'VOTE_NODE', nodeId: 'a1-r0-c0', nodeKind: 'skirmish', nextPhase: 'fight' });
    p4.send({ type: 'VOTE_NODE', nodeId: 'a1-r0-c0', nodeKind: 'skirmish', nextPhase: 'fight' });
    await p2.waitFor(m => m.type === 'NODE_SELECTED');
    p2.send({ type: 'START_FIGHT', nodeId: 'a1-r0-c0', foeName: 'Meadow Slime', bossMaxHp: 282 });
    await p2.waitFor(m => m.type === 'FIGHT_STARTED');

    // Player-specific counter isolation: p2 enters windup, p4 lands parry -> p4 is staggered while p2's counter state stays independent
    p2.send({ type: 'PARRY_REPORT', kind: 'windup_start', durationMs: 5000 });
    await p4.waitFor(m => m.type === 'PARRY_SYNC' && m.fromPlayerId === 'p2' && m.parryPhase === 'windup');
    p4.send({ type: 'PARRY_REPORT', kind: 'parry', staggerMs: 4000 });
    await p2.waitFor(m => m.type === 'PARRY_SYNC' && m.fromPlayerId === 'p4' && m.parryPhase === 'staggered');

    p2.send({ type: 'PARRY_REPORT', kind: 'windup_expired', durationMs: 8000 });
    const stub = env.COOP_ROOM.getByName(code);
    await new Promise(resolve => setTimeout(resolve, 30));
    const snap = await getSnap(stub);
    expect(snap?.fight?.parryByPlayer?.p4).toBe('staggered');
    expect(snap?.fight?.parryByPlayer?.p2).toBe('calm');

    p2.close();
    p4.close();
  });

  it('unblocks offline teammates on PHASE_READY force, fails over leader if host drops, and preserves <15s reload grace on Golden Cage', async () => {
    const { code } = await createRoomViaHttp();
    const p1 = await connectClient(code, 'p1', 'Tabby', { fighter: 'Orange Tabby' });
    await p1.nextMessage('SNAPSHOT');
    const p2 = await connectClient(code, 'p2', 'Fox', { fighter: 'Sly Fox' });
    await p2.nextMessage('SNAPSHOT');
    const p3 = await connectClient(code, 'p3', 'Penguin', { fighter: 'Emperor Penguin' });
    await p3.nextMessage('SNAPSHOT');

    for (const c of [p1, p2, p3]) {
      c.send({ type: 'UPDATE_LOBBY', ready: true });
    }
    await p1.waitFor(m => m.type === 'SNAPSHOT' && m.snapshot.players.every(p => p.ready));
    p1.send({ type: 'START_CLIMB' });
    await p1.waitFor(m => m.type === 'PHASE_ADVANCED' && m.toPhase === 'map');

    for (const c of [p1, p2, p3]) {
      c.send({ type: 'VOTE_NODE', nodeId: 'a1-r0-c0', nodeKind: 'skirmish', nextPhase: 'fight' });
    }
    await p1.waitFor(m => m.type === 'NODE_SELECTED');
    p1.send({ type: 'START_FIGHT', nodeId: 'a1-r0-c0', foeName: 'Meadow Slime', bossMaxHp: 282 });
    await p1.waitFor(m => m.type === 'FIGHT_STARTED');

    // p3 disconnects (< 15s grace window) while p1 & p2 get caged -> does NOT false-wipe yet
    p3.close();
    await p1.waitFor(
      m => m.type === 'PLAYER_PRESENCE' && m.player.playerId === 'p3' && m.event === 'disconnected',
    );
    p1.send({ type: 'PLAYER_HEART_UPDATE', hearts: 0, maxHearts: 5 });
    p2.send({ type: 'PLAYER_HEART_UPDATE', hearts: 0, maxHearts: 5 });
    await p1.waitFor(m => m.type === 'PLAYER_PRESENCE' && m.player.playerId === 'p2' && m.player.caged);
    const stub = env.COOP_ROOM.getByName(code);
    expect((await getSnap(stub))?.phase).toBe('fight');

    // Rejoin p3 & finish fight cleanly into reward barrier
    const p3b = await connectClient(code, 'p3', 'Penguin', { fighter: 'Emperor Penguin' });
    await p3b.nextMessage('SNAPSHOT');
    p3b.send({ type: 'DEAL_DAMAGE', amount: 282, combo: 1 });
    await p1.waitFor(m => m.type === 'FIGHT_ENDED' && m.outcome === 'victory');

    // p3b drops again; host p1 & p2 ready up; host forces past reward barrier into map!
    p3b.close();
    await p1.waitFor(
      m => m.type === 'PLAYER_PRESENCE' && m.player.playerId === 'p3' && m.event === 'disconnected',
    );
    p2.send({ type: 'PHASE_READY', ready: true, nextPhase: 'map' });
    await p1.waitFor(m => m.type === 'PHASE_READY_UPDATED' && m.phaseReady.p2 === true);
    p1.send({ type: 'PHASE_READY', ready: true, nextPhase: 'map', force: true });
    const toMap = await p1.waitFor(m => m.type === 'PHASE_ADVANCED' && m.toPhase === 'map');
    expect(toMap.type).toBe('PHASE_ADVANCED');

    // Host p1 disconnects on map -> connected guest p2 becomes effective leader and can confirm node without host!
    p1.close();
    await p2.waitFor(
      m => m.type === 'PLAYER_PRESENCE' && m.player.playerId === 'p1' && m.event === 'disconnected',
    );
    p2.send({
      type: 'VOTE_NODE',
      nodeId: 'a1-r1-c0',
      nodeKind: 'shop',
      nextPhase: 'shop',
      confirm: true,
    });
    const toShop = await p2.waitFor(
      m => m.type === 'NODE_SELECTED' && m.nodeId === 'a1-r1-c0' && m.nextPhase === 'shop',
    );
    expect(toShop.type).toBe('NODE_SELECTED');

    p2.close();
  });

  it('REGRESSION (Ash bugs): preserves Corgi build/fighter across exit & rejoin and prevents stuck Ready button after battle', async () => {
    const { code } = await createRoomViaHttp();
    const jared = await connectClient(code, 'p_jared', 'Jared', { fighter: 'Orange Tabby' });
    await jared.nextMessage('SNAPSHOT');
    const ash = await connectClient(code, 'p_ash', 'Ash', { fighter: 'Corgi' });
    const ashSnap0 = await ash.nextMessage('SNAPSHOT');
    const ashToken = ashSnap0.sessionToken;
    expect(ashSnap0.snapshot.players.find(p => p.playerId === 'p_ash')?.fighter).toBe('Corgi');

    jared.send({ type: 'UPDATE_LOBBY', ready: true });
    ash.send({ type: 'UPDATE_LOBBY', ready: true });
    await jared.waitFor(m => m.type === 'SNAPSHOT' && m.snapshot.players.every(p => p.ready));
    jared.send({ type: 'START_CLIMB', seed: 7777, ascension: 0 });
    await ash.waitFor(m => m.type === 'PHASE_ADVANCED' && m.toPhase === 'map');

    // Sync Ash's rich late-Act-1 Corgi build + locked bonus challenges for a battle node
    const ashBuild = {
      fighter: 'Corgi' as const,
      act: 1,
      floor: 6,
      hearts: 4,
      maxHearts: 6,
      coins: 345,
      weapons: ['twin-seed', 'blast-powder', 'pinata', 'echo-stone'],
      weaponLevels: { 'twin-seed': 3, 'blast-powder': 2, pinata: 2, 'echo-stone': 1 },
      equippedEvolutions: { 'twin-seed': 'twin-seed-evo-1' },
      unlockedEvolutions: ['twin-seed-evo-1'],
      skillNodes: ['corgi-n1', 'corgi-n2'],
      upgrades: { 'sharp-eye': 2 },
      lastChallengeKinds: ['colorSets'],
    };
    const originalChallenges = [
      { id: 'c1', label: 'Land 3 Rainbow matches', coins: 35, challenge: { kind: 'rainbow', n: 3 } },
    ];
    ash.send({
      type: 'SYNC_PLAYER_STATE',
      build: ashBuild,
      lockedNodeId: 'a1-r5-c1',
      lockedChallenges: originalChallenges,
    });

    // Enter battle node, start fight, win fight
    jared.send({ type: 'VOTE_NODE', nodeId: 'a1-r5-c1', nodeKind: 'elite' });
    ash.send({ type: 'VOTE_NODE', nodeId: 'a1-r5-c1', nodeKind: 'elite' });
    await ash.waitFor(m => m.type === 'NODE_SELECTED' && m.nextPhase === 'preview');

    jared.send({ type: 'PHASE_READY', ready: true });
    ash.send({ type: 'PHASE_READY', ready: true });
    await ash.waitFor(m => m.type === 'PHASE_ADVANCED' && m.toPhase === 'fight');

    jared.send({
      type: 'START_FIGHT',
      fightId: 'fight-ash-1',
      nodeId: 'a1-r5-c1',
      foeName: 'Prism Golem',
      bossMaxHp: 400,
      timerSec: 150,
    });
    await ash.waitFor(m => m.type === 'FIGHT_STARTED' && m.fight.fightId === 'fight-ash-1');

    // Shared timer delta adjusts remaining time for both climbers
    jared.send({ type: 'TIME_DELTA', deltaSec: 15 });
    const timeSync = await ash.waitFor(
      m => m.type === 'TIME_SYNC' && m.deltaSec === 15 && m.fromPlayerId === 'p_jared',
    );
    expect(timeSync.type).toBe('TIME_SYNC');
    if (timeSync.type === 'TIME_SYNC') {
      expect(timeSync.timerRemainingMs).toBeGreaterThan(150_000);
    }

    // Finish the battle
    jared.send({ type: 'DEAL_DAMAGE', amount: 220, combo: 2 });
    ash.send({ type: 'DEAL_DAMAGE', amount: 180, combo: 3 });
    await ash.waitFor(m => m.type === 'FIGHT_ENDED' && m.outcome === 'victory');

    // Both submit their Damage Breakdowns in reward phase
    const ashBreakdown = {
      totalDamage: 180,
      durationMs: 95_000,
      xAxisMode: 'time' as const,
      headline: 'Twin Seed led the way (62%)',
      sources: [
        {
          id: 'weapon:twin-seed',
          name: 'Twin Seed',
          kind: 'weapon' as const,
          weaponId: 'twin-seed',
          icon: 'lorc/sprout',
          color: '#22C55E',
          totalDamage: 112,
          share: 0.62,
          hits: 14,
          biggestHit: 24,
          cumulative: [0, 40, 112],
        },
      ],
      points: [{ tMs: 0, label: '0s', totalCumulative: 0, stepDamage: 0, peakSourceId: null }],
      crescendoBeats: [],
      weaponLevels: ashBuild.weaponLevels,
      equippedEvolutions: ashBuild.equippedEvolutions,
    };
    ash.send({ type: 'SUBMIT_FIGHT_BREAKDOWN', fightId: 'fight-ash-1', breakdown: ashBreakdown });
    const bdUpdate = await jared.waitFor(
      m => m.type === 'FIGHT_BREAKDOWN_UPDATED' && m.playerId === 'p_ash',
    );
    expect(bdUpdate.type).toBe('FIGHT_BREAKDOWN_UPDATED');

    // Ash exits the room mid-climb and rejoins with a brand-new playerId + default 'Orange Tabby'
    // query param while presenting her sessionToken -> DO MUST restore her Corgi slot & exact build!
    ash.close();
    await jared.waitFor(
      m => m.type === 'PLAYER_PRESENCE' && m.player.playerId === 'p_ash' && m.event === 'disconnected',
    );

    const ashRejoined = await connectClient(code, 'p_fresh_random_id', 'Ash', {
      fighter: 'Orange Tabby',
      sessionToken: ashToken,
    });
    const rejoinSnap = await ashRejoined.nextMessage('SNAPSHOT');
    expect(rejoinSnap.yourPlayerId).toBe('p_ash');
    expect(rejoinSnap.snapshot.players).toHaveLength(2);
    const restoredAsh = rejoinSnap.snapshot.players.find(p => p.playerId === 'p_ash');
    expect(restoredAsh?.fighter).toBe('Corgi');
    expect(restoredAsh?.build?.weapons).toEqual(ashBuild.weapons);
    expect(restoredAsh?.build?.weaponLevels).toEqual(ashBuild.weaponLevels);
    expect(restoredAsh?.build?.equippedEvolutions).toEqual(ashBuild.equippedEvolutions);
    expect(restoredAsh?.build?.coins).toBe(345);
    expect(restoredAsh?.build?.skillNodes).toEqual(['corgi-n1', 'corgi-n2']);
    expect(rejoinSnap.snapshot.fight?.breakdownByPlayer?.p_ash?.totalDamage).toBe(180);

    // Even sending JOIN with default 'Orange Tabby' mid-climb must NOT overwrite Corgi
    ashRejoined.send({
      type: 'JOIN',
      playerId: 'p_ash',
      name: 'Ash',
      fighter: 'Orange Tabby',
      sessionToken: ashToken,
    });
    const postJoinSnap = await ashRejoined.nextMessage('SNAPSHOT');
    expect(postJoinSnap.snapshot.players.find(p => p.playerId === 'p_ash')?.fighter).toBe('Corgi');

    // Attempting to overwrite locked challenges for a1-r5-c1 after reconnect is ignored (write-once)
    ashRejoined.send({
      type: 'SYNC_PLAYER_STATE',
      build: ashBuild,
      lockedNodeId: 'a1-r5-c1',
      lockedChallenges: [{ id: 'rerolled', label: 'Easier reroll' }],
    });
    const stub = env.COOP_ROOM.getByName(code);
    const afterAttempt = await getSnap(stub);
    expect(afterAttempt?.lockedNodeChallenges?.['p_ash:a1-r5-c1']).toEqual(originalChallenges);

    // Ash clicks Ready after rejoining -> Jared clicks Ready -> cleanly advances to map!
    ashRejoined.send({ type: 'PHASE_READY', ready: true, nextPhase: 'map', act: 1, floor: 6 });
    await jared.waitFor(m => m.type === 'PHASE_READY_UPDATED' && m.phaseReady.p_ash === true);
    jared.send({ type: 'PHASE_READY', ready: true, nextPhase: 'map', act: 1, floor: 6 });
    await ashRejoined.waitFor(m => m.type === 'PHASE_ADVANCED' && m.fromPhase === 'reward' && m.toPhase === 'map');

    // If a lagging client sends a late PHASE_READY after room already moved to 'map', DO returns
    // a fresh reconciling SNAPSHOT instead of an INVALID_PHASE error that leaves UI stuck!
    ashRejoined.send({ type: 'PHASE_READY', ready: true, nextPhase: 'map', act: 1, floor: 6 });
    const reconciled = await ashRejoined.waitFor(
      m => m.type === 'SNAPSHOT' && m.snapshot.phase === 'map',
    );
    expect(reconciled.type).toBe('SNAPSHOT');

    jared.close();
    ashRejoined.close();
  });

  it('rejects illegal PHASE_READY transitions (e.g. reward -> fight) with reconciling SNAPSHOT instead of soft-locking fight_json = null', async () => {
    const { code, host, guest } = await setupActiveFight(200);

    // Finish fight -> room moves to 'reward'
    host.send({ type: 'DEAL_DAMAGE', amount: 200, combo: 2 });
    await guest.waitFor(m => m.type === 'FIGHT_ENDED' && m.outcome === 'victory');

    // Stale client stuck on 'preview' sends PHASE_READY with nextPhase: 'fight' while room is in 'reward'!
    host.send({ type: 'PHASE_READY', ready: true, nextPhase: 'fight' });
    const reconciled = await host.waitFor(
      m => m.type === 'SNAPSHOT' && m.snapshot.phase === 'reward' && !m.snapshot.phaseReady.p_host,
    );
    expect(reconciled.type).toBe('SNAPSHOT');

    const snap = await getSnap(env.COOP_ROOM.getByName(code));
    expect(snap?.phase).toBe('reward');
    expect(snap?.fight?.outcome).toBe('victory');
    expect(snap?.phaseReady.p_host).toBeFalsy();

    // Valid transition reward -> map still works cleanly right after
    host.send({ type: 'PHASE_READY', ready: true, nextPhase: 'map', act: 1, floor: 2 });
    guest.send({ type: 'PHASE_READY', ready: true, nextPhase: 'map', act: 1, floor: 2 });
    const adv = await host.waitFor(
      m => m.type === 'PHASE_ADVANCED' && m.fromPhase === 'reward' && m.toPhase === 'map',
    );
    expect(adv.type).toBe('PHASE_ADVANCED');

    host.close();
    guest.close();
  });

  it('forbids inserting new player slots when room.phase !== lobby (even if 2+ players disconnect) while allowing sessionToken reclaim', async () => {
    const { code } = await createRoomViaHttp();
    const host = await connectClient(code, 'p_host', 'Host', { fighter: 'Orange Tabby' });
    const hostInit = await host.nextMessage('SNAPSHOT');
    const hostToken = hostInit.sessionToken!;

    const guest = await connectClient(code, 'p_guest', 'Guest', { fighter: 'Orange Tabby' });
    const guestInit = await guest.nextMessage('SNAPSHOT');
    const guestToken = guestInit.sessionToken!;

    host.send({ type: 'UPDATE_LOBBY', ready: true, seed: 4242, ascension: 0 });
    guest.send({ type: 'UPDATE_LOBBY', ready: true });
    await guest.waitFor(m => m.type === 'SNAPSHOT' && m.snapshot.players.every(p => p.ready));
    host.send({ type: 'START_CLIMB' });
    await host.waitFor(m => m.type === 'PHASE_ADVANCED' && m.toPhase === 'map');

    // Both players disconnect simultaneously
    host.close();
    guest.close();
    await new Promise(resolve => setTimeout(resolve, 40));

    // A fresh tab without sessionToken and ambiguous default fighter MUST be rejected (never insert 3rd slot!)
    const intruder = await connectClient(code, 'p_fresh_intruder', 'FreshTab', {
      fighter: 'Orange Tabby',
    });
    const errMsg = await intruder.waitFor(m => m.type === 'ERROR' && m.code === 'INVALID_PHASE');
    expect(errMsg.type).toBe('ERROR');
    const snapAfterIntruder = await getSnap(env.COOP_ROOM.getByName(code));
    expect(snapAfterIntruder?.players).toHaveLength(2);
    intruder.close();

    // Original player reconnecting with persisted sessionToken reclaims exact slot cleanly
    const hostRejoin = await connectClient(code, 'p_new_tab_id', 'Host', {
      fighter: 'Orange Tabby',
      sessionToken: hostToken,
    });
    const hostSnap = await hostRejoin.nextMessage('SNAPSHOT');
    expect(hostSnap.yourPlayerId).toBe('p_host');
    expect(hostSnap.snapshot.players).toHaveLength(2);

    const guestRejoin = await connectClient(code, 'p_new_tab_id_2', 'Guest', {
      fighter: 'Orange Tabby',
      sessionToken: guestToken,
    });
    const guestSnap = await guestRejoin.nextMessage('SNAPSHOT');
    expect(guestSnap.yourPlayerId).toBe('p_guest');
    expect(guestSnap.snapshot.players).toHaveLength(2);

    hostRejoin.close();
    guestRejoin.close();
  });

  it('reconciles racing FIGHT_TIMEOUT after lethal Boss KO, tops up Hourglass timer on duplicate START_FIGHT, avoids double-counting synergy.parries, and skips 1-HP Glass Cannon allies for heal gifts', async () => {
    const { code } = await createRoomViaHttp();
    const p1 = await connectClient(code, 'p1', 'Host', { fighter: 'Orange Tabby' });
    await p1.nextMessage('SNAPSHOT');
    const p2 = await connectClient(code, 'p2', 'GlassAlly', { fighter: 'Sly Fox' });
    await p2.nextMessage('SNAPSHOT');
    const p3 = await connectClient(code, 'p3', 'HurtAlly', { fighter: 'Panda' });
    await p3.nextMessage('SNAPSHOT');

    p1.send({ type: 'UPDATE_LOBBY', ready: true, seed: 5151, ascension: 0 });
    p2.send({ type: 'UPDATE_LOBBY', ready: true });
    p3.send({ type: 'UPDATE_LOBBY', ready: true });
    await p3.waitFor(m => m.type === 'SNAPSHOT' && m.snapshot.players.every(p => p.ready));

    p1.send({ type: 'START_CLIMB' });
    await p1.waitFor(m => m.type === 'PHASE_ADVANCED' && m.toPhase === 'map');

    p1.send({ type: 'VOTE_NODE', nodeId: 'r0-c0', nodeKind: 'skirmish' });
    p2.send({ type: 'VOTE_NODE', nodeId: 'r0-c0', nodeKind: 'skirmish' });
    p3.send({ type: 'VOTE_NODE', nodeId: 'r0-c0', nodeKind: 'skirmish' });
    await p1.waitFor(m => m.type === 'NODE_SELECTED' && m.nodeId === 'r0-c0');

    p1.send({ type: 'PHASE_READY', ready: true });
    p2.send({ type: 'PHASE_READY', ready: true });
    p3.send({ type: 'PHASE_READY', ready: true });
    await p1.waitFor(m => m.type === 'PHASE_ADVANCED' && m.toPhase === 'fight');

    // P1 starts fight with base 120s timer; P2 enters with Hourglass +16s (136s) -> shared timer tops up!
    p1.send({ type: 'START_FIGHT', nodeId: 'r0-c0', foeName: 'Chrono Wolf', bossMaxHp: 300, timerSec: 120 });
    await p2.waitFor(m => m.type === 'FIGHT_STARTED' && m.fight.timerSec === 120);
    p2.send({ type: 'START_FIGHT', nodeId: 'r0-c0', foeName: 'Chrono Wolf', bossMaxHp: 300, timerSec: 136 });
    const toppedUp = await p1.waitFor(m => m.type === 'TIME_SYNC' && m.timerSec === 136);
    expect(toppedUp.type).toBe('TIME_SYNC');
    if (toppedUp.type === 'TIME_SYNC') {
      expect(toppedUp.timerRemainingMs).toBeGreaterThan(130_000);
    }

    // Bug #7: PARRY_REPORT alone MUST NOT increment synergy.parries; SYNERGY_DELTA is single source!
    p1.send({ type: 'PARRY_REPORT', kind: 'parry' });
    await p2.waitFor(m => m.type === 'PARRY_SYNC' && m.fromPlayerId === 'p1' && m.kind === 'parry');
    const afterParryOnly = await getSnap(env.COOP_ROOM.getByName(code));
    expect(afterParryOnly?.fight?.totalParries).toBe(1);
    expect(afterParryOnly?.fight?.synergy.parries).toBe(0);
    p1.send({ type: 'SYNERGY_DELTA', deltas: { parries: 1 } });
    const synSync = await p2.waitFor(m => m.type === 'SYNERGY_SYNC' && m.synergy.parries === 1);
    expect(synSync.type).toBe('SYNERGY_SYNC');

    // Bug #14: P2 has Glass Cannon (1/1 ♥), P3 is hurt (3/6 ♥) -> untargeted heal gift skips P2 and heals P3!
    p2.send({ type: 'PLAYER_HEART_UPDATE', hearts: 1, maxHearts: 1 });
    p3.send({ type: 'PLAYER_HEART_UPDATE', hearts: 3, maxHearts: 6 });
    await p1.waitFor(
      m =>
        m.type === 'PLAYER_PRESENCE' &&
        m.players.some(p => p.playerId === 'p2' && p.maxHearts === 1) &&
        m.players.some(p => p.playerId === 'p3' && p.hearts === 3),
    );
    p1.send({ type: 'SEND_GIFT', kind: 'heal' });
    const healDelivered = await p3.waitFor(
      m => m.type === 'GIFT_RECEIVED' && m.kind === 'heal' && m.toPlayerId === 'p3',
    );
    expect(healDelivered.type).toBe('GIFT_RECEIVED');

    // Bug #5: P1 scores lethal Boss KO -> P2 sends racing FIGHT_TIMEOUT -> server stays victory/reward and reconciles P2!
    p1.send({ type: 'DEAL_DAMAGE', amount: 300, combo: 3 });
    await p1.waitFor(m => m.type === 'FIGHT_ENDED' && m.outcome === 'victory');
    p2.send({ type: 'FIGHT_TIMEOUT' });
    const reconciledWin = await p2.waitFor(
      m =>
        m.type === 'SNAPSHOT' &&
        m.snapshot.phase === 'reward' &&
        m.snapshot.fight?.outcome === 'victory',
    );
    expect(reconciledWin.type).toBe('SNAPSHOT');
    expect((await getSnap(env.COOP_ROOM.getByName(code)))?.phase).toBe('reward');

    p1.close();
    p2.close();
    p3.close();
  });

  it('orchestrates full 8-player Co-Op raids: unanimous 8P vote, 8× Boss HP combat, targeted & lowest-HP gifts, and 8P cage wipe', async () => {
    const { code } = await createRoomViaHttp();
    const party: TestWsClient[] = [];
    for (let i = 1; i <= 8; i++) {
      const c = await connectClient(code, `r${i}`, `Raider${i}`);
      await c.nextMessage('SNAPSHOT');
      party.push(c);
    }

    // All 8 ready up and Host launches
    for (let i = 0; i < 8; i++) {
      party[i].send({ type: 'UPDATE_LOBBY', ready: true, ...(i === 0 ? { seed: 8888, ascension: 1 } : {}) });
    }
    await party[0].waitFor(
      m => m.type === 'SNAPSHOT' && m.snapshot.players.length === 8 && m.snapshot.players.every(p => p.ready),
    );

    party[0].send({ type: 'START_CLIMB' });
    await party[7].waitFor(m => m.type === 'PHASE_ADVANCED' && m.toPhase === 'map');

    // 7 of 8 players vote -> still waiting on map; 8th player advances to preview
    for (let i = 0; i < 7; i++) {
      party[i].send({ type: 'VOTE_NODE', nodeId: 'a1-r0-c0', nodeKind: 'skirmish' });
    }
    await party[7].waitFor(
      m => m.type === 'VOTE_UPDATED' && Object.values(m.mapVotes).filter(Boolean).length === 7,
    );
    expect((await getSnap(env.COOP_ROOM.getByName(code)))?.phase).toBe('map');

    party[7].send({ type: 'VOTE_NODE', nodeId: 'a1-r0-c0', nodeKind: 'skirmish' });
    await party[0].waitFor(
      m => m.type === 'NODE_SELECTED' && m.nodeId === 'a1-r0-c0' && m.nextPhase === 'preview',
    );

    // All 8 ready up in preview -> fight starts with 8× Boss HP (752 HP)
    for (const c of party) {
      c.send({ type: 'PHASE_READY', ready: true });
    }
    await party[0].waitFor(m => m.type === 'PHASE_ADVANCED' && m.fromPhase === 'preview' && m.toPhase === 'fight');

    party[0].send({
      type: 'START_FIGHT',
      fightId: 'raid-8p-f1',
      nodeId: 'a1-r0-c0',
      foeName: 'Meadow Slime',
      bossMaxHp: 752,
      timerSec: 120,
    });
    await party[7].waitFor(m => m.type === 'FIGHT_STARTED' && m.fight.bossMaxHp === 752);

    // Targeted gift from Raider1 -> Raider8
    party[0].send({ type: 'SEND_GIFT', kind: 'wild_card', targetPlayerId: 'r8' });
    const targetedGift = await party[7].waitFor(
      m => m.type === 'GIFT_RECEIVED' && m.fromPlayerId === 'r1' && m.toPlayerId === 'r8' && m.kind === 'wild_card',
    );
    expect(targetedGift.type).toBe('GIFT_RECEIVED');

    // Untargeted heal gift routes to Raider6 (lowest hearts among 7 allies)
    party[5].send({ type: 'PLAYER_HEART_UPDATE', hearts: 1, maxHearts: 6 });
    await party[0].waitFor(
      m => m.type === 'PLAYER_PRESENCE' && m.players.some(p => p.playerId === 'r6' && p.hearts === 1),
    );
    party[0].send({ type: 'SEND_GIFT', kind: 'heal' });
    const lowestHeal = await party[5].waitFor(
      m => m.type === 'GIFT_RECEIVED' && m.toPlayerId === 'r6' && m.kind === 'heal',
    );
    expect(lowestHeal.type).toBe('GIFT_RECEIVED');

    // Every player deals damage -> boss HP reflects all 8 contributions
    for (let i = 0; i < 8; i++) {
      party[i].send({ type: 'DEAL_DAMAGE', amount: 50, combo: i + 1 });
    }
    await party[0].waitFor(m => m.type === 'BOSS_DAMAGED' && m.bossHp === 752 - 400);

    // 7 of 8 players get KO'd -> fight continues as long as Raider8 stands!
    for (let i = 0; i < 7; i++) {
      party[i].send({ type: 'PLAYER_HEART_UPDATE', hearts: 0, maxHearts: 6 });
    }
    await party[7].waitFor(
      m => m.type === 'PLAYER_CAGED' && m.playerId === 'r7',
    );
    expect((await getSnap(env.COOP_ROOM.getByName(code)))?.phase).toBe('fight');

    // 8th player drops to 0 hearts -> full 8P party wipe ends fight in defeat
    party[7].send({ type: 'PLAYER_HEART_UPDATE', hearts: 0, maxHearts: 6 });
    const wipe = await party[0].waitFor(
      m => m.type === 'FIGHT_ENDED' && m.outcome === 'defeat' && m.reason === 'both_caged',
    );
    expect(wipe.type).toBe('FIGHT_ENDED');

    for (const c of party) c.close();
  });
});
