import { env } from 'cloudflare:workers';
import { SELF, runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import {
  COOP_MAX_PLAYERS,
  COOP_MAX_SINGLE_HIT_DAMAGE,
  COOP_RECONNECT_GRACE_MS,
  COOP_REVIVE_HEARTS,
  COOP_ROOM_MODES,
  isCoopRoomMode,
  parseClientMessage,
  parseServerMessage,
  type CoopClientMessage,
  type CoopRoomMode,
  type CoopRoomSnapshot,
  type CoopServerMessage,
} from '../../../src/coop/protocol';
import type { CoopRoom } from '../src/coopRoom';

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
  close(code?: number, reason?: string): void;
}

async function getSnap(stub: DurableObjectStub<CoopRoom>): Promise<CoopRoomSnapshot | null> {
  return (await stub.getRoomSnapshot()) as unknown as CoopRoomSnapshot | null;
}

async function createAdventureRoom(
  path: '/room' | '/rooms' = '/room',
): Promise<{ code: string; wsPath: string; mode?: CoopRoomMode }> {
  const res = await SELF.fetch(`https://coop.test${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mode: 'adventure' }),
  });
  expect(res.status).toBe(201);
  return (await res.json()) as { code: string; wsPath: string; mode?: CoopRoomMode };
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
    const raw =
      typeof ev.data === 'string' ? ev.data : new TextDecoder().decode(ev.data as ArrayBuffer);
    if (raw === 'pong') return;
    const parsed = parseServerMessage(raw);
    if (!parsed) return;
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
            `Timed out waiting for message. Seen: ${messages.map(m => m.type).join(', ')}`,
          ),
        );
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
    nextMessage,
    waitFor,
    close: (codeNum = 1000, reason = 'test_done') => {
      try {
        ws.close(codeNum, reason);
      } catch {
        /* ignore */
      }
    },
  };
}

describe('Adventure Mode 2–8P Co-Op Protocol & Room Creation', () => {
  it('validates new Adventure protocol constants, client messages, and server messages', () => {
    expect(COOP_ROOM_MODES).toEqual(['summit', 'adventure']);
    expect(isCoopRoomMode('adventure')).toBe(true);
    expect(isCoopRoomMode('summit')).toBe(true);
    expect(isCoopRoomMode('invalid')).toBe(false);
    expect(COOP_MAX_SINGLE_HIT_DAMAGE).toBe(1_000_000_000_000);

    expect(
      parseClientMessage({
        type: 'JOIN',
        playerId: 'p1',
        name: 'Tabby',
        mode: 'adventure',
      }),
    ).toEqual({
      type: 'JOIN',
      playerId: 'p1',
      name: 'Tabby',
      mode: 'adventure',
    });

    expect(
      parseClientMessage({
        type: 'SELECT_ADVENTURE_LEVEL',
        levelId: '2-10',
        openPreview: true,
      }),
    ).toEqual({
      type: 'SELECT_ADVENTURE_LEVEL',
      levelId: '2-10',
      openPreview: true,
    });
    expect(parseClientMessage({ type: 'SELECT_ADVENTURE_LEVEL', levelId: '' })).toBeNull();

    expect(parseClientMessage({ type: 'PLAYER_MOVES_EXHAUSTED', movesUsed: 12 })).toEqual({
      type: 'PLAYER_MOVES_EXHAUSTED',
      movesUsed: 12,
    });
    expect(parseClientMessage({ type: 'RETURN_TO_ADVENTURE_MAP' })).toEqual({
      type: 'RETURN_TO_ADVENTURE_MAP',
    });

    const startFight = parseClientMessage({
      type: 'START_FIGHT',
      nodeId: '2-10',
      levelId: '2-10',
      foeName: 'Venom Hydra',
      bossMaxHp: 600,
      totalWaves: 3,
      waveMaxHps: [600, 900, 1200],
      waveFoeNames: ['Head I', 'Head II', 'Alpha Head'],
      moveLimit: 15,
      timerSec: 0,
    });
    expect(startFight).toEqual({
      type: 'START_FIGHT',
      nodeId: '2-10',
      levelId: '2-10',
      foeName: 'Venom Hydra',
      bossMaxHp: 600,
      totalWaves: 3,
      waveMaxHps: [600, 900, 1200],
      waveFoeNames: ['Head I', 'Head II', 'Alpha Head'],
      moveLimit: 15,
      timerSec: 0,
    });

    expect(
      parseServerMessage({
        type: 'WAVE_ADVANCED',
        waveIndex: 1,
        totalWaves: 3,
        foeName: 'Head II',
        bossHp: 900,
        bossMaxHp: 900,
        seq: 10,
      }),
    ).toMatchObject({ type: 'WAVE_ADVANCED', waveIndex: 1, bossHp: 900 });

    expect(
      parseServerMessage({
        type: 'PLAYER_MOVES_EXHAUSTED_SYNC',
        playerId: 'p1',
        movesExhaustedByPlayer: { p1: true },
        seq: 11,
      }),
    ).toMatchObject({ type: 'PLAYER_MOVES_EXHAUSTED_SYNC', playerId: 'p1' });

    expect(
      parseServerMessage({
        type: 'ADVENTURE_LEVEL_SELECTED',
        levelId: '1-4',
        phase: 'preview',
        seq: 12,
      }),
    ).toMatchObject({ type: 'ADVENTURE_LEVEL_SELECTED', levelId: '1-4', phase: 'preview' });
  });

  it('creates adventure rooms via POST /room and POST /rooms, while empty POST /room defaults to summit', async () => {
    const adv1 = await createAdventureRoom('/room');
    expect(adv1.mode).toBe('adventure');
    const snap1 = await getSnap(env.COOP_ROOM.getByName(adv1.code));
    expect(snap1?.mode).toBe('adventure');
    expect(snap1?.adventureLevelId).toBeNull();
    expect(snap1?.phase).toBe('lobby');

    const adv2 = await createAdventureRoom('/rooms');
    expect(adv2.mode).toBe('adventure');
    const snap2 = await getSnap(env.COOP_ROOM.getByName(adv2.code));
    expect(snap2?.mode).toBe('adventure');

    const summitRes = await SELF.fetch('https://coop.test/room', { method: 'POST' });
    expect(summitRes.status).toBe(201);
    const summitBody = (await summitRes.json()) as { code: string; mode?: CoopRoomMode };
    expect(summitBody.mode).toBe('summit');
    const summitSnap = await getSnap(env.COOP_ROOM.getByName(summitBody.code));
    expect(summitSnap?.mode).toBe('summit');

    // Empty default room can also be set to adventure by first joiner's JOIN { mode: 'adventure' }
    const host = await connectClient(summitBody.code, 'p1', 'Host');
    await host.nextMessage('SNAPSHOT');
    host.send({ type: 'JOIN', playerId: 'p1', name: 'Host', mode: 'adventure' });
    const upgraded = await host.waitFor(
      m => m.type === 'SNAPSHOT' && m.snapshot.mode === 'adventure',
    );
    expect(upgraded.type).toBe('SNAPSHOT');
    host.close();
  });
});

describe('Adventure Mode 2–8P Drop-In/Out, Host Migration & Mid-Fight Spectating', () => {
  it('allows up to 8P drop-in across map/preview/reward/defeat, reclaims slots on LEAVE_LOBBY & grace expiry, and migrates Host', async () => {
    const { code } = await createAdventureRoom();
    const stub = env.COOP_ROOM.getByName(code);

    const p1 = await connectClient(code, 'p1', 'HostTabby', { fighter: 'Orange Tabby' });
    await p1.nextMessage('SNAPSHOT');
    const p2 = await connectClient(code, 'p2', 'Fox', { fighter: 'Sly Fox' });
    await p2.nextMessage('SNAPSHOT');

    // Move directly to Adventure map via RETURN_TO_ADVENTURE_MAP
    p1.send({ type: 'RETURN_TO_ADVENTURE_MAP' });
    await p2.waitFor(m => m.type === 'PHASE_ADVANCED' && m.toPhase === 'map');

    // Non-host cannot select level while host is connected
    p2.send({ type: 'SELECT_ADVENTURE_LEVEL', levelId: '1-2' });
    const notHostErr = await p2.waitFor(m => m.type === 'ERROR' && m.code === 'NOT_HOST');
    expect(notHostErr.type).toBe('ERROR');

    // Drop-in p3..p8 while on 'map' and 'preview'!
    const clients: TestWsClient[] = [p1, p2];
    for (let i = 3; i <= 5; i++) {
      const c = await connectClient(code, `p${i}`, `Hero${i}`);
      const s = await c.nextMessage('SNAPSHOT');
      expect(s.snapshot.phase).toBe('map');
      expect(s.snapshot.players).toHaveLength(i);
      clients.push(c);
    }

    // Host selects level 1-4 -> moves to 'preview', then p6..p8 drop in during 'preview'
    p1.send({ type: 'SELECT_ADVENTURE_LEVEL', levelId: '1-4', openPreview: true });
    await p2.waitFor(
      m => m.type === 'ADVENTURE_LEVEL_SELECTED' && m.levelId === '1-4' && m.phase === 'preview',
    );
    for (let i = 6; i <= COOP_MAX_PLAYERS; i++) {
      const c = await connectClient(code, `p${i}`, `Hero${i}`);
      const s = await c.nextMessage('SNAPSHOT');
      expect(s.snapshot.phase).toBe('preview');
      expect(s.snapshot.adventureLevelId).toBe('1-4');
      expect(s.snapshot.players).toHaveLength(i);
      clients.push(c);
    }

    // 9th player rejected while 8 active players occupy all slots
    const p9Rejected = await connectClient(code, 'p9', 'Overflow9');
    const fullErr = await p9Rejected.nextMessage('ERROR');
    expect(fullErr.code).toBe('ROOM_FULL');
    p9Rejected.close();

    // Host (p1) leaves via LEAVE_LOBBY outside lobby -> p2 (earliest-joined connected) promoted to host!
    const hostLeaveStart = p2.messages.length;
    p1.send({ type: 'LEAVE_LOBBY' });
    const hostPromotedPresence = await p2.waitFor(
      m =>
        p2.messages.indexOf(m) >= hostLeaveStart &&
        m.type === 'PLAYER_PRESENCE' &&
        m.players.some(pl => pl.playerId === 'p2' && pl.role === 'host') &&
        !m.players.some(pl => pl.playerId === 'p1'),
    );
    expect(hostPromotedPresence.type).toBe('PLAYER_PRESENCE');
    p1.close();

    // New host p2 can immediately return to map and select a level
    p2.send({ type: 'RETURN_TO_ADVENTURE_MAP' });
    await p2.waitFor(m => m.type === 'PHASE_ADVANCED' && m.toPhase === 'map');

    // Replacement player p9 takes the freed slot immediately!
    const p9 = await connectClient(code, 'p9', 'Hero9');
    const p9Snap = await p9.nextMessage('SNAPSHOT');
    expect(p9Snap.snapshot.players).toHaveLength(8);
    expect(p9Snap.snapshot.players.find(pl => pl.playerId === 'p9')?.role).toBe('guest');
    expect(p9Snap.snapshot.players.find(pl => pl.playerId === 'p2')?.role).toBe('host');

    // Now host p2 disconnects unexpectedly AND grace window expires -> p3 promoted to host & slot reclaimed by p10!
    p2.close(1000, 'network_drop');
    await clients[2].waitFor(
      m => m.type === 'PLAYER_PRESENCE' && m.player.playerId === 'p2' && m.event === 'disconnected',
    );
    await runInDurableObject(stub, async (_inst: CoopRoom, state) => {
      state.storage.sql.exec(
        `UPDATE players SET connected = 0, last_seen_at = ? WHERE player_id = 'p2'`,
        Date.now() - COOP_RECONNECT_GRACE_MS - 10_000,
      );
    });

    const p3MsgIdx = clients[2].messages.length;
    const p10 = await connectClient(code, 'p10', 'Hero10');
    const p10Snap = await p10.nextMessage('SNAPSHOT');
    expect(p10Snap.snapshot.players).toHaveLength(8);
    expect(p10Snap.snapshot.players.find(pl => pl.playerId === 'p2')).toBeUndefined();
    expect(p10Snap.snapshot.players.find(pl => pl.playerId === 'p3')?.role).toBe('host');
    expect(p10Snap.snapshot.players.find(pl => pl.playerId === 'p10')?.role).toBe('guest');

    // p3 received PLAYER_PRESENCE promoting it to host!
    const p3Promoted = await clients[2].waitFor(
      m =>
        clients[2].messages.indexOf(m) >= p3MsgIdx &&
        m.type === 'PLAYER_PRESENCE' &&
        m.player.playerId === 'p3' &&
        m.player.role === 'host',
    );
    expect(p3Promoted.type).toBe('PLAYER_PRESENCE');

    for (const c of clients.slice(2)) c.close();
    p9.close();
    p10.close();
  });

  it('marks mid-fight drop-in joiners as spectatingFight, isolates them from fight HP/caging, and activates them next fight', async () => {
    const { code } = await createAdventureRoom();
    const stub = env.COOP_ROOM.getByName(code);

    const p1 = await connectClient(code, 'p1', 'Tabby', { fighter: 'Orange Tabby' });
    await p1.nextMessage('SNAPSHOT');
    const p2 = await connectClient(code, 'p2', 'Fox', { fighter: 'Sly Fox' });
    await p2.nextMessage('SNAPSHOT');

    p1.send({ type: 'SELECT_ADVENTURE_LEVEL', levelId: '1-5' });
    await p2.waitFor(m => m.type === 'ADVENTURE_LEVEL_SELECTED' && m.levelId === '1-5');

    // 2P fight starts with locked 2× boss HP (400)
    p1.send({
      type: 'START_FIGHT',
      fightId: 'adv-f1',
      nodeId: '1-5',
      levelId: '1-5',
      foeName: 'Bramble Boar',
      bossMaxHp: 400,
      timerSec: 120,
    });
    const started = await p2.waitFor(m => m.type === 'FIGHT_STARTED' && m.fight.fightId === 'adv-f1');
    if (started.type === 'FIGHT_STARTED') {
      expect(started.fight.activeFighterIds).toEqual(['p1', 'p2']);
    }

    // p3 drops in mid-fight -> spectatingFight: true, locked boss HP unchanged!
    const p3 = await connectClient(code, 'p3', 'Penguin', { fighter: 'Emperor Penguin' });
    const p3Snap = await p3.nextMessage('SNAPSHOT');
    expect(p3Snap.snapshot.phase).toBe('fight');
    expect(p3Snap.snapshot.fight?.bossHp).toBe(400);
    expect(p3Snap.snapshot.fight?.activeFighterIds).toEqual(['p1', 'p2']);
    expect(p3Snap.snapshot.players.find(p => p.playerId === 'p3')?.spectatingFight).toBe(true);
    expect(p3Snap.snapshot.players.find(p => p.playerId === 'p1')?.spectatingFight).toBe(false);

    // Spectator p3 dealing damage or reporting 0 hearts MUST be ignored during the active fight
    p3.send({ type: 'DEAL_DAMAGE', amount: 400 });
    p3.send({ type: 'PLAYER_HEART_UPDATE', hearts: 0, maxHearts: 5 });
    p1.send({ type: 'DEAL_DAMAGE', amount: 50, combo: 1 });
    await p2.waitFor(m => m.type === 'BOSS_DAMAGED' && m.bossHp === 350);
    const midSnap = await getSnap(stub);
    expect(midSnap?.fight?.bossHp).toBe(350);
    expect(midSnap?.players.find(p => p.playerId === 'p3')?.caged).toBe(false);

    // Both active fighters p1 & p2 get caged -> fight ends IMMEDIATELY even though spectator p3 is uncaged!
    p1.send({ type: 'PLAYER_HEART_UPDATE', hearts: 0, maxHearts: 5 });
    await p2.waitFor(m => m.type === 'PLAYER_CAGED' && m.playerId === 'p1');
    p2.send({ type: 'PLAYER_HEART_UPDATE', hearts: 0, maxHearts: 5 });
    const defeat = await p3.waitFor(
      m => m.type === 'FIGHT_ENDED' && m.outcome === 'defeat' && m.reason === 'both_caged',
    );
    expect(defeat.type).toBe('FIGHT_ENDED');

    // After defeat, spectatingFight is cleared and p3 joins as a full fighter on Retry!
    const postDefeat = await getSnap(stub);
    expect(postDefeat?.players.find(p => p.playerId === 'p3')?.spectatingFight).toBe(false);

    // Host retries directly from 'defeat' with 3× scaled HP (600)
    p1.send({
      type: 'START_FIGHT',
      fightId: 'adv-f1-retry',
      nodeId: '1-5',
      levelId: '1-5',
      foeName: 'Bramble Boar',
      bossMaxHp: 600,
      timerSec: 120,
    });
    const retryStarted = await p3.waitFor(
      m => m.type === 'FIGHT_STARTED' && m.fight.fightId === 'adv-f1-retry',
    );
    if (retryStarted.type === 'FIGHT_STARTED') {
      expect(retryStarted.fight.activeFighterIds).toEqual(['p1', 'p2', 'p3']);
    }

    // Now p3 deals damage normally!
    p3.send({ type: 'DEAL_DAMAGE', amount: 200, combo: 2 });
    const p3Dmg = await p1.waitFor(
      m => m.type === 'BOSS_DAMAGED' && m.fromPlayerId === 'p3' && m.bossHp === 400,
    );
    expect(p3Dmg.type).toBe('BOSS_DAMAGED');

    p1.close();
    p2.close();
    p3.close();
  });
});

describe('Adventure Mode Multi-Wave Bosses, Move-Limited Levels, 4D/5D Hits & Map Loop', () => {
  it('synchronizes a 3-Head Hydra multi-wave fight, preserves movesExhausted across waves, and revives caged allies on final wave KO', async () => {
    const { code } = await createAdventureRoom();
    const stub = env.COOP_ROOM.getByName(code);

    const p1 = await connectClient(code, 'p1', 'Tabby', { fighter: 'Orange Tabby' });
    await p1.nextMessage('SNAPSHOT');
    const p2 = await connectClient(code, 'p2', 'Corgi', { fighter: 'Corgi' });
    await p2.nextMessage('SNAPSHOT');

    p1.send({ type: 'SELECT_ADVENTURE_LEVEL', levelId: '2-10' });
    await p2.waitFor(m => m.type === 'ADVENTURE_LEVEL_SELECTED' && m.levelId === '2-10');

    p1.send({
      type: 'START_FIGHT',
      fightId: 'hydra-3w',
      nodeId: '2-10',
      levelId: '2-10',
      foeName: 'Venom Hydra — Head I',
      bossMaxHp: 600,
      totalWaves: 3,
      waveMaxHps: [600, 900, 1200],
      waveFoeNames: ['Venom Hydra — Head I', 'Venom Hydra — Head II', 'Venom Hydra — Alpha Head'],
      timerSec: 180,
    });
    await p2.waitFor(m => m.type === 'FIGHT_STARTED' && m.fight.totalWaves === 3);

    // Put p1 into parry windup and mark p2 out of moves on wave 0 to verify:
    //  - parry state resets to 'calm' on wave advance
    //  - movesExhaustedByPlayer is PRESERVED across waves!
    p1.send({ type: 'PARRY_REPORT', kind: 'windup_start', durationMs: 5000 });
    await p2.waitFor(m => m.type === 'PARRY_SYNC' && m.parryPhase === 'windup');
    p2.send({ type: 'PLAYER_MOVES_EXHAUSTED', movesUsed: 12 });
    await p1.waitFor(
      m => m.type === 'PLAYER_MOVES_EXHAUSTED_SYNC' && m.movesExhaustedByPlayer.p2 === true,
    );

    // Kill Wave 0 (600 HP) -> BOSS_DAMAGED (lethal: false) + WAVE_ADVANCED to Wave 1 (900 HP)!
    p1.send({ type: 'DEAL_DAMAGE', amount: 650, combo: 4 });
    const w0Hit = await p2.waitFor(
      m => m.type === 'BOSS_DAMAGED' && m.bossHp === 0 && m.lethal === false,
    );
    expect(w0Hit.type).toBe('BOSS_DAMAGED');

    const w1Adv = await p2.waitFor(
      m =>
        m.type === 'WAVE_ADVANCED' &&
        m.waveIndex === 1 &&
        m.totalWaves === 3 &&
        m.foeName === 'Venom Hydra — Head II' &&
        m.bossHp === 900 &&
        m.bossMaxHp === 900,
    );
    expect(w1Adv.type).toBe('WAVE_ADVANCED');

    const snapW1 = await getSnap(stub);
    expect(snapW1?.phase).toBe('fight');
    expect(snapW1?.fight?.waveIndex).toBe(1);
    expect(snapW1?.fight?.bossHp).toBe(900);
    expect(snapW1?.fight?.bossMaxHp).toBe(900);
    expect(snapW1?.fight?.parryPhase).toBe('calm');
    expect(snapW1?.fight?.parryByPlayer).toEqual({});
    expect(snapW1?.fight?.movesExhaustedByPlayer).toEqual({ p2: true });

    // Cage p2 during Wave 1, then p1 kills Wave 1 -> advances to Wave 2 (1200 HP)
    p2.send({ type: 'PLAYER_HEART_UPDATE', hearts: 0, maxHearts: 5 });
    await p1.waitFor(m => m.type === 'PLAYER_CAGED' && m.playerId === 'p2');

    p1.send({ type: 'DEAL_DAMAGE', amount: 900, combo: 5 });
    const w2Adv = await p2.waitFor(
      m =>
        m.type === 'WAVE_ADVANCED' &&
        m.waveIndex === 2 &&
        m.foeName === 'Venom Hydra — Alpha Head' &&
        m.bossHp === 1200 &&
        m.bossMaxHp === 1200,
    );
    expect(w2Adv.type).toBe('WAVE_ADVANCED');

    // Kill Final Wave (1200 HP) -> lethal: true, p2 revives, FIGHT_ENDED victory -> 'reward'
    p1.send({ type: 'DEAL_DAMAGE', amount: 1200, combo: 6 });
    const finalHit = await p2.waitFor(
      m => m.type === 'BOSS_DAMAGED' && m.bossHp === 0 && m.lethal === true,
    );
    expect(finalHit.type).toBe('BOSS_DAMAGED');

    const revived = await p2.waitFor(
      m =>
        m.type === 'PLAYER_REVIVED' &&
        m.playerId === 'p2' &&
        m.reason === 'fight_won' &&
        m.hearts === COOP_REVIVE_HEARTS,
    );
    expect(revived.type).toBe('PLAYER_REVIVED');

    const victory = await p1.waitFor(
      m =>
        m.type === 'FIGHT_ENDED' &&
        m.outcome === 'victory' &&
        m.reason === 'boss_ko' &&
        m.nextPhase === 'reward',
    );
    expect(victory.type).toBe('FIGHT_ENDED');

    // Lagging guest delayed START_FIGHT in 'reward' MUST NOT restart the fight!
    p2.send({
      type: 'START_FIGHT',
      fightId: 'hydra-3w-stale',
      nodeId: '2-10',
      foeName: 'Venom Hydra — Head I',
      bossMaxHp: 600,
    });
    await p2.waitFor(m => m.type === 'SNAPSHOT' && m.snapshot.phase === 'reward');
    expect((await getSnap(stub))?.phase).toBe('reward');

    // Host CAN retry directly from 'reward', or return to Adventure map cleanly!
    p1.send({ type: 'RETURN_TO_ADVENTURE_MAP' });
    await p2.waitFor(
      m => m.type === 'PHASE_ADVANCED' && m.fromPhase === 'reward' && m.toPhase === 'map',
    );
    const mapSnap = await getSnap(stub);
    expect(mapSnap?.phase).toBe('map');
    expect(mapSnap?.fight).toBeNull();
    expect(mapSnap?.players.every(p => !p.caged && !p.phaseReady && !p.spectatingFight)).toBe(true);

    p1.close();
    p2.close();
  });

  it('handles untimed World 1 move-limited levels (PLAYER_MOVES_EXHAUSTED, mixed cage+exhausted, and spectator exclusion)', async () => {
    const { code } = await createAdventureRoom();
    const stub = env.COOP_ROOM.getByName(code);

    const p1 = await connectClient(code, 'p1', 'Tabby', { fighter: 'Orange Tabby' });
    await p1.nextMessage('SNAPSHOT');
    const p2 = await connectClient(code, 'p2', 'Fox', { fighter: 'Sly Fox' });
    await p2.nextMessage('SNAPSHOT');

    p1.send({ type: 'SELECT_ADVENTURE_LEVEL', levelId: '1-3' });
    await p2.waitFor(m => m.type === 'ADVENTURE_LEVEL_SELECTED' && m.levelId === '1-3');

    p1.send({
      type: 'START_FIGHT',
      fightId: 'w1-moves-1',
      nodeId: '1-3',
      levelId: '1-3',
      foeName: 'Meadow Slime',
      bossMaxHp: 300,
      moveLimit: 10,
    });
    const started = await p2.waitFor(m => m.type === 'FIGHT_STARTED' && m.fight.moveLimit === 10);
    if (started.type === 'FIGHT_STARTED') {
      expect(started.fight.timerSec).toBe(0);
    }

    // Untimed move-limited fight MUST ignore FIGHT_TIMEOUT!
    p1.send({ type: 'FIGHT_TIMEOUT' });
    await p1.waitFor(m => m.type === 'SNAPSHOT' && m.snapshot.phase === 'fight');
    expect((await getSnap(stub))?.phase).toBe('fight');

    // p3 joins mid-fight as spectator -> excluded from move exhaustion check
    const p3 = await connectClient(code, 'p3', 'Panda', { fighter: 'Panda' });
    const p3Init = await p3.nextMessage('SNAPSHOT');
    expect(p3Init.snapshot.players.find(p => p.playerId === 'p3')?.spectatingFight).toBe(true);

    // p1 exhausts moves -> fight continues while p2 still has moves
    p1.send({ type: 'PLAYER_MOVES_EXHAUSTED', movesUsed: 10 });
    const sync1 = await p2.waitFor(
      m =>
        m.type === 'PLAYER_MOVES_EXHAUSTED_SYNC' &&
        m.playerId === 'p1' &&
        m.movesExhaustedByPlayer.p1 === true,
    );
    expect(sync1.type).toBe('PLAYER_MOVES_EXHAUSTED_SYNC');
    expect((await getSnap(stub))?.phase).toBe('fight');

    // p2 also exhausts moves -> ALL active fighters exhausted -> defeat with reason 'out_of_moves'!
    p2.send({ type: 'PLAYER_MOVES_EXHAUSTED', movesUsed: 10 });
    const ended1 = await p1.waitFor(
      m =>
        m.type === 'FIGHT_ENDED' &&
        m.outcome === 'defeat' &&
        m.reason === 'out_of_moves' &&
        m.nextPhase === 'defeat',
    );
    expect(ended1.type).toBe('FIGHT_ENDED');
    expect((await getSnap(stub))?.fight?.defeatReason).toBe('out_of_moves');

    // Test mixed case: Retry -> p1 exhausted (hearts > 0), p2 caged (0 hearts), p3 exhausted -> ends with 'out_of_moves' (not 'both_caged'!)
    p1.send({
      type: 'START_FIGHT',
      fightId: 'w1-moves-2',
      nodeId: '1-3',
      levelId: '1-3',
      foeName: 'Meadow Slime',
      bossMaxHp: 450,
      moveLimit: 10,
    });
    await p3.waitFor(m => m.type === 'FIGHT_STARTED' && m.fight.fightId === 'w1-moves-2');

    p1.send({ type: 'PLAYER_MOVES_EXHAUSTED', movesUsed: 10 });
    p3.send({ type: 'PLAYER_MOVES_EXHAUSTED', movesUsed: 10 });
    await p2.waitFor(
      m =>
        m.type === 'PLAYER_MOVES_EXHAUSTED_SYNC' &&
        m.movesExhaustedByPlayer.p1 === true &&
        m.movesExhaustedByPlayer.p3 === true,
    );
    // p2 drops to 0 hearts while p1 & p3 are alive but exhausted -> ends as 'out_of_moves'!
    p2.send({ type: 'PLAYER_HEART_UPDATE', hearts: 0, maxHearts: 5 });
    const endedMixed = await p1.waitFor(
      m =>
        m.type === 'FIGHT_ENDED' &&
        m.outcome === 'defeat' &&
        m.reason === 'out_of_moves' &&
        m.fight.fightId === 'w1-moves-2',
    );
    expect(endedMixed.type).toBe('FIGHT_ENDED');

    p1.close();
    p2.close();
    p3.close();
  });

  it('supports massive 4D/5D single hits up to 1e12 without truncation and clamps above 1e12', async () => {
    const { code } = await createAdventureRoom();
    const stub = env.COOP_ROOM.getByName(code);

    const p1 = await connectClient(code, 'p1', 'Tabby', { fighter: 'Orange Tabby' });
    await p1.nextMessage('SNAPSHOT');
    const p2 = await connectClient(code, 'p2', 'Tiger', { fighter: 'Ember Tiger' });
    await p2.nextMessage('SNAPSHOT');

    p1.send({ type: 'SELECT_ADVENTURE_LEVEL', levelId: '5-10', openPreview: false });
    const mapSel = await p2.waitFor(
      m => m.type === 'ADVENTURE_LEVEL_SELECTED' && m.levelId === '5-10' && m.phase === 'map',
    );
    expect(mapSel.type).toBe('ADVENTURE_LEVEL_SELECTED');

    // Launch directly from 'map' into a 5D 5-trillion HP boss
    const bossMaxHp = 5_000_000_000_000;
    p1.send({
      type: 'START_FIGHT',
      fightId: '5d-boss',
      nodeId: '5-10',
      levelId: '5-10',
      foeName: 'Hyperdimensional Leviathan',
      bossMaxHp,
      timerSec: 240,
    });
    await p2.waitFor(m => m.type === 'FIGHT_STARTED' && m.fight.bossMaxHp === bossMaxHp);

    // 420 billion single hit (4D/5D scaling) is applied with zero truncation!
    const hugeHit = 420_000_000_000;
    p1.send({ type: 'DEAL_DAMAGE', amount: hugeHit, combo: 8, isRainbow: true });
    const dmg1 = await p2.waitFor(
      m => m.type === 'BOSS_DAMAGED' && m.amount === hugeHit && m.bossHp === bossMaxHp - hugeHit,
    );
    expect(dmg1.type).toBe('BOSS_DAMAGED');

    // Bogus 2.5 trillion single hit is clamped safely to COOP_MAX_SINGLE_HIT_DAMAGE (1e12)
    p2.send({ type: 'DEAL_DAMAGE', amount: 2_500_000_000_000 });
    const dmg2 = await p1.waitFor(
      m =>
        m.type === 'BOSS_DAMAGED' &&
        m.amount === COOP_MAX_SINGLE_HIT_DAMAGE &&
        m.bossHp === bossMaxHp - hugeHit - COOP_MAX_SINGLE_HIT_DAMAGE,
    );
    expect(dmg2.type).toBe('BOSS_DAMAGED');

    // Retry from 'reward' after finishing a level works cleanly for Host
    p1.send({ type: 'DEAL_DAMAGE', amount: COOP_MAX_SINGLE_HIT_DAMAGE });
    p1.send({ type: 'DEAL_DAMAGE', amount: COOP_MAX_SINGLE_HIT_DAMAGE });
    p1.send({ type: 'DEAL_DAMAGE', amount: COOP_MAX_SINGLE_HIT_DAMAGE });
    p1.send({ type: 'DEAL_DAMAGE', amount: COOP_MAX_SINGLE_HIT_DAMAGE });
    await p2.waitFor(m => m.type === 'FIGHT_ENDED' && m.outcome === 'victory');
    expect((await getSnap(stub))?.phase).toBe('reward');

    p1.send({
      type: 'START_FIGHT',
      fightId: '5d-boss-retry',
      nodeId: '5-10',
      levelId: '5-10',
      foeName: 'Hyperdimensional Leviathan',
      bossMaxHp: 1_000_000,
      timerSec: 240,
    });
    const retried = await p2.waitFor(
      m => m.type === 'FIGHT_STARTED' && m.fight.fightId === '5d-boss-retry',
    );
    expect(retried.type).toBe('FIGHT_STARTED');
    expect((await getSnap(stub))?.fight?.bossHp).toBe(1_000_000);

    p1.close();
    p2.close();
  });

  it('does not hijack Adventure boss level reward PHASE_READY into Summit victory', async () => {
    const { code } = await createAdventureRoom();
    const stub = env.COOP_ROOM.getByName(code);

    const p1 = await connectClient(code, 'p1', 'Tabby', { fighter: 'Orange Tabby' });
    await p1.nextMessage('SNAPSHOT');
    const p2 = await connectClient(code, 'p2', 'Fox', { fighter: 'Sly Fox' });
    await p2.nextMessage('SNAPSHOT');

    p1.send({ type: 'SELECT_ADVENTURE_LEVEL', levelId: '1-boss' });
    await p2.waitFor(m => m.type === 'ADVENTURE_LEVEL_SELECTED' && m.levelId === '1-boss');

    p1.send({
      type: 'START_FIGHT',
      fightId: 'adv-w1-boss',
      nodeId: '1-boss',
      levelId: '1-boss',
      foeName: 'Meadow Sovereign',
      bossMaxHp: 500,
      timerSec: 180,
    });
    await p2.waitFor(m => m.type === 'FIGHT_STARTED');

    p1.send({ type: 'DEAL_DAMAGE', amount: 500 });
    await p2.waitFor(m => m.type === 'FIGHT_ENDED' && m.outcome === 'victory');

    // Both ready up in 'reward' -> should return cleanly to Adventure 'map' (NOT Summit 'victory'!)
    p1.send({ type: 'PHASE_READY', ready: true, nextPhase: 'map' });
    p2.send({ type: 'PHASE_READY', ready: true, nextPhase: 'map' });
    const toMap = await p1.waitFor(
      m => m.type === 'PHASE_ADVANCED' && m.fromPhase === 'reward' && m.toPhase === 'map',
    );
    expect(toMap.type).toBe('PHASE_ADVANCED');
    expect((await getSnap(stub))?.phase).toBe('map');

    p1.close();
    p2.close();
  });

  it('ends 2P Adventure Co-Op automatically in BOTH orders (out-of-moves -> out-of-hearts AND out-of-hearts -> out-of-moves) and resolves 15s disconnect grace via DO alarm', async () => {
    const { code } = await createAdventureRoom();
    const stub = env.COOP_ROOM.getByName(code);

    const p1 = await connectClient(code, 'p1', 'Nathan', { fighter: 'Sly Fox' });
    await p1.nextMessage('SNAPSHOT');
    const p2 = await connectClient(code, 'p2', 'Mom', { fighter: 'Orange Tabby' });
    await p2.nextMessage('SNAPSHOT');

    p1.send({ type: 'SELECT_ADVENTURE_LEVEL', levelId: '1-4' });
    await p2.waitFor(m => m.type === 'ADVENTURE_LEVEL_SELECTED' && m.levelId === '1-4');

    // Fight 1: Exact user repro — P1 exhausts moves, then P2 loses final heart -> MUST end automatically!
    p1.send({
      type: 'START_FIGHT',
      fightId: 'repro-moves-then-hearts',
      nodeId: '1-4',
      levelId: '1-4',
      foeName: 'Sunny Gecko',
      bossMaxHp: 3300,
      moveLimit: 11,
    });
    await p2.waitFor(m => m.type === 'FIGHT_STARTED' && m.fight.fightId === 'repro-moves-then-hearts');

    p1.send({ type: 'PLAYER_MOVES_EXHAUSTED', movesUsed: 11 });
    await p2.waitFor(
      m => m.type === 'PLAYER_MOVES_EXHAUSTED_SYNC' && m.movesExhaustedByPlayer.p1 === true,
    );
    expect((await getSnap(stub))?.phase).toBe('fight');

    p2.send({ type: 'PLAYER_HEART_UPDATE', hearts: 0, maxHearts: 3 });
    const ended1 = await p1.waitFor(
      m =>
        m.type === 'FIGHT_ENDED' &&
        m.outcome === 'defeat' &&
        m.reason === 'out_of_moves' &&
        m.fight.fightId === 'repro-moves-then-hearts',
    );
    expect(ended1.type).toBe('FIGHT_ENDED');
    expect((await getSnap(stub))?.phase).toBe('defeat');

    // Fight 2: Reverse order — P2 loses final heart first, then P1 exhausts moves -> MUST end automatically!
    p1.send({
      type: 'START_FIGHT',
      fightId: 'repro-hearts-then-moves',
      nodeId: '1-4',
      levelId: '1-4',
      foeName: 'Sunny Gecko',
      bossMaxHp: 3300,
      moveLimit: 11,
    });
    await p2.waitFor(m => m.type === 'FIGHT_STARTED' && m.fight.fightId === 'repro-hearts-then-moves');

    p2.send({ type: 'PLAYER_HEART_UPDATE', hearts: 0, maxHearts: 3 });
    await p1.waitFor(m => m.type === 'PLAYER_CAGED' && m.playerId === 'p2');
    expect((await getSnap(stub))?.phase).toBe('fight');

    p1.send({ type: 'PLAYER_MOVES_EXHAUSTED', movesUsed: 11 });
    const ended2 = await p2.waitFor(
      m =>
        m.type === 'FIGHT_ENDED' &&
        m.outcome === 'defeat' &&
        m.reason === 'out_of_moves' &&
        m.fight.fightId === 'repro-hearts-then-moves',
    );
    expect(ended2.type).toBe('FIGHT_ENDED');
    expect((await getSnap(stub))?.phase).toBe('defeat');

    // Fight 3: 15s disconnect grace deadlock fix — P3 disconnects (< 15s grace), P1 exhausts moves,
    // P2 hits 0 hearts -> deferred during grace, THEN DO alarm ends fight automatically once grace expires!
    const p3 = await connectClient(code, 'p3', 'Corgi', { fighter: 'Corgi' });
    await p3.nextMessage('SNAPSHOT');
    p1.send({
      type: 'START_FIGHT',
      fightId: 'repro-grace-alarm',
      nodeId: '1-4',
      levelId: '1-4',
      foeName: 'Sunny Gecko',
      bossMaxHp: 4950,
      moveLimit: 11,
    });
    await p3.waitFor(m => m.type === 'FIGHT_STARTED' && m.fight.fightId === 'repro-grace-alarm');

    p3.close();
    await p1.waitFor(
      m => m.type === 'PLAYER_PRESENCE' && m.player.playerId === 'p3' && m.event === 'disconnected',
    );
    p1.send({ type: 'PLAYER_MOVES_EXHAUSTED', movesUsed: 11 });
    await p2.waitFor(
      m => m.type === 'PLAYER_MOVES_EXHAUSTED_SYNC' && m.movesExhaustedByPlayer.p1 === true,
    );
    p2.send({ type: 'PLAYER_HEART_UPDATE', hearts: 0, maxHearts: 3 });
    await p1.waitFor(m => m.type === 'PLAYER_CAGED' && m.playerId === 'p2');
    // Still inside 15s reconnect grace window
    expect((await getSnap(stub))?.phase).toBe('fight');

    // Age P3's last_seen_at beyond the 15s active-fight grace window and run the scheduled DO alarm
    await runInDurableObject(stub, async (_instance, state) => {
      const alarm = await state.storage.getAlarm();
      expect(alarm).not.toBeNull();
      state.storage.sql.exec(
        `UPDATE players SET last_seen_at = ? WHERE player_id = 'p3'`,
        Date.now() - 20_000,
      );
    });
    await runDurableObjectAlarm(stub);

    const endedByAlarm = await p1.waitFor(
      m =>
        m.type === 'FIGHT_ENDED' &&
        m.outcome === 'defeat' &&
        m.reason === 'out_of_moves' &&
        m.fight.fightId === 'repro-grace-alarm',
    );
    expect(endedByAlarm.type).toBe('FIGHT_ENDED');
    expect((await getSnap(stub))?.phase).toBe('defeat');

    p1.close();
    p2.close();
  });
});
