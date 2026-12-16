import { SELF, evictDurableObject, runDurableObjectAlarm } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { COOP_FIGHTER_NAMES, COOP_MAX_SINGLE_HIT_DAMAGE, COOP_REVIVE_HEARTS, isStrictRoomCode } from '../../../src/coop/protocol';
import {
  closeAll, connectClient, createRoom, expectPhase, getSnap, inRoomDo, joinClient,
  joinParty, makePlayerBuild, playerOf, readyAndStartClimb, sendAll, setupSummitFight, waitAll,
} from './testHarness';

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
    const { code, wsPath, stub } = await createRoom({ checkCors: true });
    expect(code).toHaveLength(4);
    expect(isStrictRoomCode(code)).toBe(true);
    expect(code).not.toMatch(/[IO01]/);
    expect(wsPath).toBe(`/room/${code}/ws`);
    const snap = await getSnap(stub);
    expect(snap?.code).toBe(code);
    expect(snap?.phase).toBe('lobby');
  });
});

describe('CoopRoom lobby, join limits, map voting, and phase barriers', () => {
  it('joins up to 8 climbers (Host + 7 Guests), rejects 9th climber, enforces ready checks, and syncs map voting', async () => {
    const { code, stub } = await createRoom();
    const [host, guest] = await joinParty(code, [['p_host', 'Tabby', 'Orange Tabby'], ['p_guest', 'Penguin', 'Emperor Penguin']]);
    expect(host.initSnap.snapshot.players).toHaveLength(1);
    expect(host.initSnap.snapshot.players[0].role).toBe('host');
    expect(guest.initSnap.snapshot.players).toHaveLength(2);
    expect(guest.initSnap.snapshot.players[1].role).toBe('guest');
    guest.send({ type: 'START_CLIMB' });
    expect((await guest.nextMessage('ERROR')).code).toBe('NOT_HOST');
    host.send({ type: 'START_CLIMB' });
    expect((await host.nextMessage('ERROR')).code).toBe('NOT_READY');

    const { code: code8p } = await createRoom();
    const clients8p = await joinParty(code8p, Array.from({ length: 8 }, (_, i): [string, string, string?] => [`p${i + 1}`, `P${i + 1}`, i === 0 ? 'Orange Tabby' : undefined]));
    expect(clients8p[7].initSnap.snapshot.players).toHaveLength(8);
    expect(new Set(clients8p[7].initSnap.snapshot.players.map(p => p.fighter)).size).toBe(8);
    const ninth = await connectClient(code8p, 'p9', 'P9');
    const errMsg = await ninth.nextMessage('ERROR');
    expect(errMsg.code).toBe('ROOM_FULL');
    expect(errMsg.message).toContain('max 8 players');
    closeAll(ninth, ...clients8p);
    await readyAndStartClimb([host, guest], { seed: 9001, ascension: 3 });
    host.send({ type: 'VOTE_NODE', nodeId: 'r0-c0', nodeKind: 'shop' });
    guest.send({ type: 'VOTE_NODE', nodeId: 'r0-c2', nodeKind: 'campfire' });
    await host.waitType('VOTE_UPDATED', m => m.mapVotes.p_host === 'r0-c0' && m.mapVotes.p_guest === 'r0-c2');
    guest.send({ type: 'VOTE_NODE', nodeId: 'r0-c0', nodeKind: 'shop' });
    await host.waitType('NODE_SELECTED', m => m.nodeId === 'r0-c0' && m.nextPhase === 'shop');
    host.send({ type: 'PHASE_READY', ready: true });
    await guest.waitType('PHASE_READY_UPDATED', m => m.phaseReady.p_host === true && m.phaseReady.p_guest === false);
    guest.send({ type: 'PHASE_READY', ready: true });
    await host.waitType('PHASE_ADVANCED', m => m.fromPhase === 'shop' && m.toPhase === 'map');
    sendAll([host, guest], { type: 'VOTE_NODE', nodeId: 'r1-c0', nodeKind: 'skirmish' });
    await host.waitType('NODE_SELECTED', m => m.nodeId === 'r1-c0' && m.nextPhase === 'preview');
    guest.send({ type: 'CANCEL_PREVIEW' });
    await guest.waitType('ERROR', m => m.code === 'INVALID_PHASE');
    const lockedSnap = await getSnap(stub);
    expect(lockedSnap?.phase).toBe('preview');
    expect(lockedSnap?.currentNodeId).toBe('r1-c0');
    closeAll(host, guest);
  });
});

describe('CoopRoom authoritative combat, cross-parry, fairness stall, synergy, Golden Cage & gifts', () => {
  it('syncs authoritative Boss HP, clamps bogus single-hit damage, preserves HP on duplicate START_FIGHT, and handles KO -> reward', async () => {
    const startHp = COOP_MAX_SINGLE_HIT_DAMAGE * 2;
    const { stub, host, guest } = await setupSummitFight({ bossMaxHp: startHp });
    host.send({ type: 'DEAL_DAMAGE', amount: 120, combo: 2, label: 'Rainbow Set' });
    await guest.waitType('BOSS_DAMAGED', m => m.bossHp === startHp - 120 && m.amount === 120);
    guest.send({ type: 'START_FIGHT', fightId: 'fight-1', nodeId: 'r0-c1', foeName: 'Starlight Sentinel', bossMaxHp: startHp });
    const reSnap = await guest.waitType('SNAPSHOT', m => m.snapshot.fight?.bossHp === startHp - 120);
    expect(reSnap.snapshot.fight?.damageTimeline?.length).toBeGreaterThanOrEqual(2);
    guest.send({ type: 'DEAL_DAMAGE', amount: COOP_MAX_SINGLE_HIT_DAMAGE * 10 });
    const clamped = await host.waitType('BOSS_DAMAGED', m => m.amount === COOP_MAX_SINGLE_HIT_DAMAGE);
    expect(clamped.bossHp).toBe(startHp - 120 - COOP_MAX_SINGLE_HIT_DAMAGE);
    host.send({ type: 'DEAL_DAMAGE', amount: COOP_MAX_SINGLE_HIT_DAMAGE });
    await guest.waitType('FIGHT_ENDED', m => m.outcome === 'victory' && m.nextPhase === 'reward');
    const snap = await getSnap(stub);
    expect(snap?.fight?.endedAt).toBeGreaterThan(0);
    expect(snap?.fight?.damageTimeline?.length).toBeGreaterThanOrEqual(2);
    closeAll(host, guest);
  });

  it('keeps enemy counters player-specific (one player parrying never clears another player counter) and merges shared Synergy', async () => {
    const { stub, host, guest } = await setupSummitFight({ bossMaxHp: 400 });
    host.send({ type: 'PARRY_REPORT', kind: 'windup_start', durationMs: 5000 });
    await guest.waitType('PARRY_SYNC', m => m.fromPlayerId === 'p_host' && m.kind === 'windup_start' && m.playerSpecific === true);
    guest.send({ type: 'PARRY_REPORT', kind: 'perfect' });
    const guestParry = await host.waitType('PARRY_SYNC', m => m.fromPlayerId === 'p_guest' && m.kind === 'perfect' && m.playerSpecific === true);
    expect(guestParry.parryByPlayer?.p_guest).toBe('calm');
    expect(guestParry.parryByPlayer?.p_host).toBe('windup');
    expect(guestParry.totalParries).toBe(1);
    sendAll([host, guest], { type: 'BOARD_COUNTER_STATUS', hasCounter: false });
    const counterMsg = await host.waitType('PARRY_SYNC', m => m.kind === 'counter_status' && !m.boardHasCounter.p_host && !m.boardHasCounter.p_guest);
    expect(counterMsg.fairnessStalled).toBe(false);
    const snap = await getSnap(stub);
    expect(snap?.fight?.parryByPlayer?.p_host).toBe('windup');
    expect(snap?.fight?.parryByPlayer?.p_guest).toBe('calm');
    host.send({ type: 'SYNERGY_DELTA', deltas: { burn: 4, links: 2, holo: 1 } });
    guest.send({ type: 'SYNERGY_DELTA', deltas: { burn: 3, marks: 5, echoes: 2, parries: 1 } });
    await host.waitType('SYNERGY_SYNC', m => m.synergy.burn === 7 && m.synergy.links === 2 && m.synergy.marks === 5 && m.synergy.echoes === 2 && m.synergy.parries === 1);
    closeAll(host, guest);
  });

  it('keeps a KO’d player out for the fight (no mid-fight revives), revives survivors at 1 ♥ on win, and ends in defeat when ALL are KO’d', async () => {
    const { stub, host, guest } = await setupSummitFight({ bossMaxHp: 600 });
    guest.send({ type: 'PLAYER_HEART_UPDATE', hearts: 0 });
    await host.waitType('PLAYER_CAGED', m => m.playerId === 'p_guest' && m.rescueNeeded === 3);
    for (let i = 0; i < 3; i++) host.send({ type: 'DEAL_DAMAGE', amount: 25 });
    host.send({ type: 'PARRY_REPORT', kind: 'parry' });
    await guest.waitType('PARRY_SYNC', m => m.kind === 'parry' && m.parryPhase === 'calm');
    const guestMid = playerOf(await getSnap(stub), 'p_guest');
    expect(guestMid?.caged).toBe(true);
    expect(guestMid?.hearts).toBe(0);
    host.send({ type: 'DEAL_DAMAGE', amount: 525 });
    await guest.waitType('PLAYER_REVIVED', m => m.playerId === 'p_guest' && m.reason === 'fight_won' && m.hearts === COOP_REVIVE_HEARTS);
    expect(COOP_REVIVE_HEARTS).toBe(1);
    await host.waitType('FIGHT_ENDED', m => m.outcome === 'victory' && m.nextPhase === 'reward');
    const guestAfterWin = playerOf(await getSnap(stub), 'p_guest');
    expect(guestAfterWin?.caged).toBe(false);
    expect(guestAfterWin?.hearts).toBe(1);
    closeAll(host, guest);
    const f2 = await setupSummitFight({ bossMaxHp: 600 });
    f2.host.send({ type: 'PLAYER_HEART_UPDATE', hearts: 0 });
    await f2.guest.waitType('PLAYER_CAGED', m => m.playerId === 'p_host');
    f2.guest.send({ type: 'PLAYER_HEART_UPDATE', hearts: 0 });
    await f2.host.waitType('FIGHT_ENDED', m => m.outcome === 'defeat' && m.reason === 'both_caged' && m.nextPhase === 'defeat');
    closeAll(f2.host, f2.guest);
  });

  it('delivers Ally Gifts (wild_card, heal, cleanse, shop_gift) and Emotes', async () => {
    const { host, guest } = await setupSummitFight({ bossMaxHp: 300 });
    guest.send({ type: 'PLAYER_HEART_UPDATE', hearts: 3 });
    await host.waitType('PLAYER_PRESENCE', m => m.player.playerId === 'p_guest' && m.player.hearts === 3);
    host.send({ type: 'SEND_GIFT', kind: 'wild_card', label: 'Tabby sent a Wild Card!' });
    await guest.waitType('GIFT_RECEIVED', m => m.kind === 'wild_card' && m.toPlayerId === 'p_guest');
    host.send({ type: 'SEND_GIFT', kind: 'heal' });
    await guest.waitType('GIFT_RECEIVED', m => m.kind === 'heal' && m.toPlayerId === 'p_guest');
    await guest.waitType('PLAYER_PRESENCE', m => m.player.playerId === 'p_guest' && m.player.hearts === 4);
    // shop_gift is rejected during fight phase (#11)
    host.send({ type: 'SEND_GIFT', kind: 'shop_gift', shopGift: { giftType: 'weapon', weaponId: 'blast-powder', weaponLevel: 2 } });
    await host.waitType('ERROR', m => m.code === 'INVALID_PHASE');
    guest.send({ type: 'EMOTE', emote: 'cheer', text: 'You got this!' });
    await host.waitType('EMOTE_RECEIVED', m => m.fromPlayerId === 'p_guest' && m.emote === 'cheer');
    // Finish fight -> reward -> map -> shop, then verify shop_gift succeeds in shop phase with clamped level
    host.send({ type: 'DEAL_DAMAGE', amount: 300 });
    await guest.waitType('FIGHT_ENDED', m => m.outcome === 'victory');
    sendAll([host, guest], { type: 'PHASE_READY', ready: true, nextPhase: 'map' });
    await host.waitType('PHASE_ADVANCED', m => m.toPhase === 'map');
    sendAll([host, guest], { type: 'VOTE_NODE', nodeId: 'r1-c0', nodeKind: 'shop' });
    await guest.waitType('NODE_SELECTED', m => m.nextPhase === 'shop');
    host.send({ type: 'SEND_GIFT', kind: 'shop_gift', shopGift: { giftType: 'weapon', weaponId: 'blast-powder', weaponLevel: 2 } });
    await guest.waitType('GIFT_RECEIVED', m => m.kind === 'shop_gift' && m.shopGift?.weaponId === 'blast-powder' && m.shopGift?.weaponLevel === 2);
    closeAll(host, guest);
  });
});

describe('CoopRoom reconnect SNAPSHOT resilience & SQLite alarm cleanup', () => {
  it('hydrates full authoritative SNAPSHOT on reconnect within grace window and cleans up via alarm()', async () => {
    const { code, stub, host, guest } = await setupSummitFight({ bossMaxHp: 400 });
    guest.close();
    await host.waitType('PLAYER_PRESENCE', m => m.player.playerId === 'p_guest' && m.event === 'disconnected');
    host.send({ type: 'DEAL_DAMAGE', amount: 90, combo: 3 });
    host.send({ type: 'SYNERGY_DELTA', deltas: { burn: 5 } });
    await host.waitType('SYNERGY_SYNC', m => m.synergy.burn === 5);

    const guestRejoined = await joinClient(code, 'p_guest', 'Fox', { sessionToken: guest.sessionToken });
    expect(guestRejoined.initSnap.snapshot.phase).toBe('fight');
    expect(guestRejoined.initSnap.snapshot.fight?.bossHp).toBe(310);
    expect(guestRejoined.initSnap.snapshot.fight?.synergy.burn).toBe(5);
    expect(playerOf(guestRejoined.initSnap.snapshot, 'p_guest')?.connected).toBe(true);
    await host.waitType('PLAYER_PRESENCE', m => m.player.playerId === 'p_guest' && m.event === 'reconnected');
    await inRoomDo(stub, async (_inst, state) => {
      expect(await state.storage.getAlarm()).not.toBeNull();
      expect(state.storage.sql.exec<{ phase: string }>(`SELECT phase FROM room_state WHERE id = 1`).toArray()[0]?.phase).toBe('fight');
    });
    await evictDurableObject(stub, { webSockets: 'hibernate' });
    guestRejoined.send({ type: 'DEAL_DAMAGE', amount: 30, combo: 1 });
    await host.waitType('BOSS_DAMAGED', m => m.fromPlayerId === 'p_guest' && m.bossHp === 280);
    expect(await runDurableObjectAlarm(stub)).toBe(true);
    expect((await getSnap(stub))?.fight?.bossHp).toBe(280);
    closeAll(host, guestRejoined);
    await new Promise(resolve => setTimeout(resolve, 50));
    expect(await runDurableObjectAlarm(stub)).toBe(true);
    expect(await getSnap(stub)).toBeNull();
  });

  it('handles ping/pong heartbeat, fight timeout defeat, and host-confirmed map vote + cancel preview', async () => {
    const { code, stub } = await createRoom();
    const host = await joinClient(code, 'p_host', 'Tabby', { fighter: 'Orange Tabby' });
    const pongReceived = new Promise<string>((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('pong timeout')), 1500);
      host.ws.addEventListener('message', (ev: MessageEvent) => { if (ev.data === 'pong') { clearTimeout(t); resolve('pong'); } });
    });
    host.sendRaw('ping');
    expect(await pongReceived).toBe('pong');
    const guest = await joinClient(code, 'p_guest', 'Fox', { fighter: 'Sly Fox' });
    await readyAndStartClimb([host, guest]);
    host.send({ type: 'VOTE_NODE', nodeId: 'r0-c2', nodeKind: 'elite', confirm: true });
    await guest.waitType('NODE_SELECTED', m => m.nodeId === 'r0-c2' && m.nextPhase === 'preview');
    host.send({ type: 'CANCEL_PREVIEW' });
    await host.waitType('ERROR', m => m.code === 'INVALID_PHASE');
    await expectPhase(stub, 'preview');
    sendAll([host, guest], { type: 'PHASE_READY', ready: true });
    await guest.waitType('PHASE_ADVANCED', m => m.fromPhase === 'preview' && m.toPhase === 'fight');
    host.send({ type: 'START_FIGHT', nodeId: 'r0-c2', foeName: 'Clock Wraith', bossMaxHp: 250, timerSec: 15 });
    await guest.waitType('FIGHT_STARTED', m => m.fight.foeName === 'Clock Wraith');
    host.send({ type: 'FIGHT_TIMEOUT' });
    await host.waitType('TIME_SYNC', m => m.timerRemainingMs > 0);
    await expectPhase(stub, 'fight');
    host.send({ type: 'TIME_DELTA', deltaSec: -20 });
    await guest.waitType('FIGHT_ENDED', m => m.outcome === 'defeat' && m.reason === 'timeout' && m.nextPhase === 'defeat');
    closeAll(host, guest);
  });

  it('supports all 14+ fighters and completes full 3-Act multi-battle runs without stale fight leaks or INVALID_PHASE Continue locks', async () => {
    const { code, stub } = await createRoom();
    const pair = await joinParty(code, [['p_host', 'Tiger', 'Cinder Drake'], ['p_guest', 'Axi', 'Pelican']]);
    const [host, guest] = pair;
    expect(host.initSnap.snapshot.players[0].fighter).toBe('Ember Tiger');
    expect(guest.initSnap.snapshot.players[1].fighter).toBe('Axolotl');
    for (const fighter of COOP_FIGHTER_NAMES) {
      host.send({ type: 'UPDATE_LOBBY', fighter });
      await host.waitType('SNAPSHOT', m => m.snapshot.players[0]?.fighter === fighter);
    }
    guest.send({ type: 'UPDATE_LOBBY', fighter: 'Moon Owl' as unknown as (typeof COOP_FIGHTER_NAMES)[number] });
    await guest.waitType('SNAPSHOT', m => m.snapshot.players[1]?.fighter === ('Moon Owl' as unknown as string));
    host.send({ type: 'UPDATE_LOBBY', fighter: 'Ember Tiger', ready: true });
    guest.send({ type: 'UPDATE_LOBBY', fighter: 'March Hare', ready: true });
    await host.waitType('SNAPSHOT', m => m.snapshot.players[0]?.fighter === 'Ember Tiger' && m.snapshot.players[1]?.fighter === 'March Hare' && m.snapshot.players.every(p => p.ready));
    host.send({ type: 'START_CLIMB', seed: 4242, ascension: 0 });
    await waitAll(pair, 'PHASE_ADVANCED', m => m.toPhase === 'map');

    const playCombat = async (nodeId: string, kind: 'skirmish' | 'elite' | 'boss', bossMaxHp: number, act: number, floor: number, nextPhase: 'map' | 'victory', nextAct: number) => {
      sendAll(pair, { type: 'VOTE_NODE', nodeId, nodeKind: kind, nextPhase: 'fight' });
      expect((await host.waitType('SNAPSHOT', m => m.snapshot.currentNodeId === nodeId && m.snapshot.phase === 'fight')).snapshot.fight).toBeNull();
      sendAll(pair, { type: 'START_FIGHT', fightId: `f-${act}-${floor}`, nodeId, foeName: `Foe ${act}-${floor}`, bossMaxHp });
      await waitAll(pair, 'FIGHT_STARTED', m => m.fight.nodeId === nodeId && m.fight.bossHp === bossMaxHp);
      host.send({ type: 'DEAL_DAMAGE', amount: Math.ceil(bossMaxHp / 2), combo: 1 });
      guest.send({ type: 'DEAL_DAMAGE', amount: bossMaxHp, combo: 2 });
      await waitAll(pair, 'FIGHT_ENDED', m => m.fight.nodeId === nodeId && m.outcome === 'victory');
      guest.send({ type: 'START_FIGHT', fightId: `f-${act}-${floor}`, nodeId, foeName: `Foe ${act}-${floor}`, bossMaxHp });
      await expectPhase(stub, 'reward');
      sendAll(pair, { type: 'PHASE_READY', ready: true, nextPhase, act: nextAct, floor });
      await waitAll(pair, 'SNAPSHOT', m => m.snapshot.phase === nextPhase && m.snapshot.act === nextAct && (nextPhase === 'map' ? m.snapshot.fight === null : m.snapshot.fight !== null));
    };
    const visitNode = async (nodeId: string, kind: 'shop' | 'campfire' | 'event' | 'treasure', floor: number) => {
      sendAll(pair, { type: 'VOTE_NODE', nodeId, nodeKind: kind });
      await host.waitType('NODE_SELECTED', m => m.nodeId === nodeId && m.nextPhase === kind);
      sendAll(pair, { type: 'PHASE_READY', ready: true, nextPhase: 'map', floor });
      await waitAll(pair, 'PHASE_ADVANCED', m => m.fromPhase === kind && m.toPhase === 'map');
    };
    const expectNewAct = async (act: number) => {
      const s = await getSnap(stub);
      expect(s?.act).toBe(act);
      expect(s?.currentNodeId).toBeNull();
      expect(s?.fight).toBeNull();
    };

    await playCombat('a1-r0-c0', 'skirmish', 188, 1, 1, 'map', 1);
    await playCombat('a1-r1-c1', 'skirmish', 312, 1, 2, 'map', 1);
    await playCombat('a1-r2-c1', 'elite', 532, 1, 3, 'map', 1);
    await visitNode('a1-r3-c1', 'campfire', 4);
    await visitNode('a1-r4-c1', 'event', 5);
    await visitNode('a1-r5-c1', 'shop', 6);
    await playCombat('a1-r6-c1', 'boss', 1380, 1, 7, 'map', 2);
    await expectNewAct(2);
    await playCombat('a2-r0-c0', 'skirmish', 796, 2, 8, 'map', 2);
    await visitNode('a2-r3-c0', 'treasure', 9);
    await playCombat('a2-r6-c1', 'boss', 2940, 2, 10, 'map', 3);
    await expectNewAct(3);
    await playCombat('a3-r0-c0', 'skirmish', 1960, 3, 11, 'map', 3);
    await playCombat('a3-r6-c1', 'boss', 5163, 3, 12, 'victory', 3);
    await expectPhase(stub, 'victory');
    expect([...host.messages, ...guest.messages].filter(m => m.type === 'ERROR')).toEqual([]);
    closeAll(host, guest);
  });

  it('orchestrates a 4-Player Co-Op Party: unanimous map vote, 4× Boss HP, targeted/lowest-HP gifts, and partial vs full Cage wipe', async () => {
    const { code, stub } = await createRoom();
    const party = await joinParty(code, [['p1', 'Tabby', 'Orange Tabby'], ['p2', 'Fox', 'Sly Fox'], ['p3', 'Penguin', 'Emperor Penguin'], ['p4', 'Panda', 'Panda']]);
    const [p1, p2, p3, p4] = party;
    await readyAndStartClimb(party, {}, { seed: 4444, ascension: 0 });
    sendAll([p1, p2, p3], { type: 'VOTE_NODE', nodeId: 'a1-r0-c0', nodeKind: 'skirmish' });
    await p1.waitType('VOTE_UPDATED', m => Object.values(m.mapVotes).filter(Boolean).length === 3);
    p4.send({ type: 'VOTE_NODE', nodeId: 'a1-r0-c0', nodeKind: 'skirmish' });
    await p1.waitType('NODE_SELECTED', m => m.nodeId === 'a1-r0-c0');
    p1.send({ type: 'START_FIGHT', nodeId: 'a1-r0-c0', foeName: 'Meadow Pack', bossMaxHp: 376 });
    await p4.waitType('FIGHT_STARTED', m => m.fight.bossMaxHp === 376);
    p1.send({ type: 'SEND_GIFT', kind: 'wild_card', targetPlayerId: 'p3' });
    await p3.waitType('GIFT_RECEIVED', m => m.toPlayerId === 'p3');
    p4.send({ type: 'PLAYER_HEART_UPDATE', hearts: 1, maxHearts: 5 });
    await p1.waitType('PLAYER_PRESENCE', m => m.player.playerId === 'p4' && m.player.hearts === 1);
    p1.send({ type: 'SEND_GIFT', kind: 'heal' });
    expect((await p4.waitType('GIFT_RECEIVED', m => m.kind === 'heal')).toPlayerId).toBe('p4');
    p2.send({ type: 'PLAYER_HEART_UPDATE', hearts: 0, maxHearts: 5 });
    await p1.waitType('PLAYER_CAGED', m => m.playerId === 'p2');
    p3.send({ type: 'PARRY_REPORT', kind: 'parry' });
    await p1.waitType('PARRY_SYNC', m => m.kind === 'parry' && m.parryPhase === 'calm');
    const snap4Mid = await getSnap(stub);
    expect(snap4Mid?.phase).toBe('fight');
    expect(playerOf(snap4Mid, 'p2')?.caged).toBe(true);
    sendAll([p1, p3, p4], { type: 'PLAYER_HEART_UPDATE', hearts: 0, maxHearts: 5 });
    await p1.waitType('FIGHT_ENDED', m => m.outcome === 'defeat');
    closeAll(...party);
  });

  it('removes lobby leavers cleanly on LEAVE_LOBBY, promotes next host if host leaves, and blocks stale 3P/4P parry windup races', async () => {
    const { code, stub } = await createRoom();
    const [p1, p2, p3] = await joinParty(code, [['p1', 'Host Tabby', 'Orange Tabby'], ['p2', 'Guest Fox', 'Sly Fox'], ['p3', 'Guest Penguin', 'Emperor Penguin']]);
    p3.send({ type: 'LEAVE_LOBBY' });
    await p1.waitType('SNAPSHOT', m => m.snapshot.players.length === 2);
    p3.close();
    p1.send({ type: 'LEAVE_LOBBY' });
    await p2.waitType('SNAPSHOT', m => m.snapshot.players.length === 1 && m.snapshot.players[0].playerId === 'p2' && m.snapshot.players[0].role === 'host');
    p1.close();
    const p4 = await joinClient(code, 'p4', 'Replacement Panda', { fighter: 'Panda' });
    await readyAndStartClimb([p2, p4]);
    sendAll([p2, p4], { type: 'VOTE_NODE', nodeId: 'a1-r0-c0', nodeKind: 'skirmish', nextPhase: 'fight' });
    await p2.waitType('NODE_SELECTED');
    p2.send({ type: 'START_FIGHT', nodeId: 'a1-r0-c0', foeName: 'Meadow Slime', bossMaxHp: 282 });
    await p2.waitType('FIGHT_STARTED');
    p2.send({ type: 'PARRY_REPORT', kind: 'windup_start', durationMs: 5000 });
    await p4.waitType('PARRY_SYNC', m => m.fromPlayerId === 'p2' && m.parryPhase === 'windup');
    p4.send({ type: 'PARRY_REPORT', kind: 'parry' });
    await p2.waitType('PARRY_SYNC', m => m.fromPlayerId === 'p4' && m.kind === 'parry' && m.parryPhase === 'calm');
    p2.send({ type: 'PARRY_REPORT', kind: 'windup_expired', durationMs: 8000 });
    await new Promise(resolve => setTimeout(resolve, 30));
    const snap = await getSnap(stub);
    expect(snap?.fight?.parryByPlayer?.p4).toBe('calm');
    expect(snap?.fight?.parryByPlayer?.p2).toBe('calm');
    expect(snap?.fight?.totalParries).toBe(1);
    closeAll(p2, p4);
  });

  it('unblocks offline teammates on PHASE_READY force, fails over leader if host drops, and preserves <15s reload grace on Golden Cage', async () => {
    const { code, stub, clients: [p1, p2, p3] } = await setupSummitFight({
      players: [['p1', 'Tabby', 'Orange Tabby'], ['p2', 'Fox', 'Sly Fox'], ['p3', 'Penguin', 'Emperor Penguin']],
      nodeId: 'a1-r0-c0', foeName: 'Meadow Slime', bossMaxHp: 282, hostLobby: {}, viaPreview: false,
    });
    p3.close();
    await p1.waitType('PLAYER_PRESENCE', m => m.player.playerId === 'p3' && m.event === 'disconnected');
    sendAll([p1, p2], { type: 'PLAYER_HEART_UPDATE', hearts: 0, maxHearts: 5 });
    await p1.waitType('PLAYER_PRESENCE', m => m.player.playerId === 'p2' && m.player.caged);
    await expectPhase(stub, 'fight');
    const p3b = await joinClient(code, 'p3', 'Penguin', { fighter: 'Emperor Penguin', sessionToken: p3.sessionToken });
    p3b.send({ type: 'DEAL_DAMAGE', amount: 282, combo: 1 });
    await p1.waitType('FIGHT_ENDED', m => m.outcome === 'victory');
    p3b.close();
    await p1.waitType('PLAYER_PRESENCE', m => m.player.playerId === 'p3' && m.event === 'disconnected');
    p2.send({ type: 'PHASE_READY', ready: true, nextPhase: 'map' });
    await p1.waitType('PHASE_READY_UPDATED', m => m.phaseReady.p2 === true);
    p1.send({ type: 'PHASE_READY', ready: true, nextPhase: 'map', force: true });
    await p1.waitType('PHASE_ADVANCED', m => m.toPhase === 'map');
    p1.close();
    await p2.waitType('PLAYER_PRESENCE', m => m.player.playerId === 'p1' && m.event === 'disconnected');
    p2.send({ type: 'VOTE_NODE', nodeId: 'a1-r1-c0', nodeKind: 'shop', nextPhase: 'shop', confirm: true });
    await p2.waitType('NODE_SELECTED', m => m.nodeId === 'a1-r1-c0' && m.nextPhase === 'shop');
    closeAll(p2);
  });

  it('REGRESSION (Ash bugs): preserves Corgi build/fighter across exit & rejoin and prevents stuck Ready button after battle', async () => {
    const { code, stub } = await createRoom();
    const [jared, ash] = await joinParty(code, [['p_jared', 'Jared', 'Orange Tabby'], ['p_ash', 'Ash', 'Corgi']]);
    expect(playerOf(ash.initSnap.snapshot, 'p_ash')?.fighter).toBe('Corgi');
    await readyAndStartClimb([jared, ash], {}, { seed: 7777, ascension: 0 });

    const ashBuild = makePlayerBuild({
      fighter: 'Corgi', floor: 6, hearts: 4, maxHearts: 6, coins: 345,
      weapons: ['twin-seed', 'blast-powder', 'pinata', 'echo-stone'],
      weaponLevels: { 'twin-seed': 3, 'blast-powder': 2, pinata: 2, 'echo-stone': 1 },
      equippedEvolutions: { 'twin-seed': 'twin-seed-evo-1' }, unlockedEvolutions: ['twin-seed-evo-1'],
      upgrades: { 'sharp-eye': 2 }, lastChallengeKinds: ['colorSets'],
    });
    const originalChallenges = [{ id: 'c1', label: 'Land 3 Rainbow matches', coins: 35, challenge: { kind: 'rainbow', n: 3 } }];
    ash.send({ type: 'SYNC_PLAYER_STATE', build: ashBuild, lockedNodeId: 'a1-r5-c1', lockedChallenges: originalChallenges });
    sendAll([jared, ash], { type: 'VOTE_NODE', nodeId: 'a1-r5-c1', nodeKind: 'elite' });
    await ash.waitType('NODE_SELECTED', m => m.nextPhase === 'preview');
    sendAll([jared, ash], { type: 'PHASE_READY', ready: true });
    await ash.waitType('PHASE_ADVANCED', m => m.toPhase === 'fight');
    jared.send({ type: 'START_FIGHT', fightId: 'fight-ash-1', nodeId: 'a1-r5-c1', foeName: 'Prism Golem', bossMaxHp: 400, timerSec: 150 });
    await ash.waitType('FIGHT_STARTED', m => m.fight.fightId === 'fight-ash-1');
    jared.send({ type: 'TIME_DELTA', deltaSec: 15 });
    expect((await ash.waitType('TIME_SYNC', m => m.deltaSec === 15 && m.fromPlayerId === 'p_jared')).timerRemainingMs).toBeGreaterThan(150_000);
    jared.send({ type: 'DEAL_DAMAGE', amount: 220, combo: 2 });
    ash.send({ type: 'DEAL_DAMAGE', amount: 180, combo: 3 });
    await ash.waitType('FIGHT_ENDED', m => m.outcome === 'victory');
    ash.send({
      type: 'SUBMIT_FIGHT_BREAKDOWN', fightId: 'fight-ash-1',
      breakdown: {
        totalDamage: 180, durationMs: 95_000, xAxisMode: 'time', headline: 'Twin Seed led the way (62%)',
        sources: [{ id: 'weapon:twin-seed', name: 'Twin Seed', kind: 'weapon', weaponId: 'twin-seed', icon: 'lorc/sprout', color: '#22C55E', totalDamage: 112, share: 0.62, hits: 14, biggestHit: 24, cumulative: [0, 40, 112] }],
        points: [{ tMs: 0, label: '0s', totalCumulative: 0, stepDamage: 0, peakSourceId: null }],
        crescendoBeats: [], weaponLevels: ashBuild.weaponLevels, equippedEvolutions: ashBuild.equippedEvolutions,
      },
    });
    await jared.waitType('FIGHT_BREAKDOWN_UPDATED', m => m.playerId === 'p_ash');
    ash.close();
    await jared.waitType('PLAYER_PRESENCE', m => m.player.playerId === 'p_ash' && m.event === 'disconnected');
    const ashRejoined = await joinClient(code, 'p_fresh_random_id', 'Ash', { fighter: 'Orange Tabby', sessionToken: ash.sessionToken });
    expect(ashRejoined.initSnap.yourPlayerId).toBe('p_ash');
    expect(ashRejoined.initSnap.snapshot.players).toHaveLength(2);
    const restoredAsh = playerOf(ashRejoined.initSnap.snapshot, 'p_ash');
    expect(restoredAsh?.fighter).toBe('Corgi');
    expect(restoredAsh?.build?.weapons).toEqual(ashBuild.weapons);
    expect(restoredAsh?.build?.weaponLevels).toEqual(ashBuild.weaponLevels);
    expect(restoredAsh?.build?.equippedEvolutions).toEqual(ashBuild.equippedEvolutions);
    expect(restoredAsh?.build?.coins).toBe(345);
    expect('skillNodes' in (restoredAsh?.build ?? {})).toBe(false);
    expect(ashRejoined.initSnap.snapshot.fight?.breakdownByPlayer?.p_ash?.totalDamage).toBe(180);
    ashRejoined.send({ type: 'JOIN', playerId: 'p_ash', name: 'Ash', fighter: 'Orange Tabby', sessionToken: ash.sessionToken });
    expect(playerOf((await ashRejoined.nextMessage('SNAPSHOT')).snapshot, 'p_ash')?.fighter).toBe('Corgi');
    ashRejoined.send({ type: 'SYNC_PLAYER_STATE', build: ashBuild, lockedNodeId: 'a1-r5-c1', lockedChallenges: [{ id: 'rerolled', label: 'Easier reroll' }] });
    expect((await getSnap(stub))?.lockedNodeChallenges?.['p_ash:a1-r5-c1']).toEqual(originalChallenges);
    ashRejoined.send({ type: 'PHASE_READY', ready: true, nextPhase: 'map', act: 1, floor: 6 });
    await jared.waitType('PHASE_READY_UPDATED', m => m.phaseReady.p_ash === true);
    jared.send({ type: 'PHASE_READY', ready: true, nextPhase: 'map', act: 1, floor: 6 });
    await ashRejoined.waitType('PHASE_ADVANCED', m => m.fromPhase === 'reward' && m.toPhase === 'map');
    ashRejoined.send({ type: 'PHASE_READY', ready: true, nextPhase: 'map', act: 1, floor: 6 });
    await ashRejoined.waitType('SNAPSHOT', m => m.snapshot.phase === 'map');
    closeAll(jared, ashRejoined);
  });

  it('rejects illegal PHASE_READY transitions (e.g. reward -> fight) with reconciling SNAPSHOT instead of soft-locking fight_json = null', async () => {
    const { stub, host, guest } = await setupSummitFight({ bossMaxHp: 200 });
    host.send({ type: 'DEAL_DAMAGE', amount: 200, combo: 2 });
    await guest.waitType('FIGHT_ENDED', m => m.outcome === 'victory');
    host.send({ type: 'PHASE_READY', ready: true, nextPhase: 'fight' });
    await host.waitType('SNAPSHOT', m => m.snapshot.phase === 'reward' && !m.snapshot.phaseReady.p_host);
    const snap = await getSnap(stub);
    expect(snap?.phase).toBe('reward');
    expect(snap?.fight?.outcome).toBe('victory');
    expect(snap?.phaseReady.p_host).toBeFalsy();
    sendAll([host, guest], { type: 'PHASE_READY', ready: true, nextPhase: 'map', act: 1, floor: 2 });
    await host.waitType('PHASE_ADVANCED', m => m.fromPhase === 'reward' && m.toPhase === 'map');
    closeAll(host, guest);
  });

  it('forbids inserting new player slots when room.phase !== lobby (even if 2+ players disconnect) while allowing sessionToken reclaim', async () => {
    const { code, stub } = await createRoom();
    const [host, guest] = await joinParty(code, [['p_host', 'Host', 'Orange Tabby'], ['p_guest', 'Guest', 'Orange Tabby']]);
    await readyAndStartClimb([host, guest], { seed: 4242, ascension: 0 });
    closeAll(host, guest);
    await new Promise(resolve => setTimeout(resolve, 40));

    const intruder = await connectClient(code, 'p_fresh_intruder', 'FreshTab', { fighter: 'Orange Tabby' });
    await intruder.waitType('ERROR', m => m.code === 'INVALID_PHASE');
    expect((await getSnap(stub))?.players).toHaveLength(2);
    intruder.close();

    // Tokenless seat-hijack attempt using an existing playerId is rejected without leaking sessionToken (#10)
    const hijacker = await connectClient(code, 'p_host', 'Host', { fighter: 'Orange Tabby' });
    await hijacker.waitType('ERROR', m => m.code === 'INVALID_MESSAGE');
    expect(hijacker.messages.some(m => m.type === 'SNAPSHOT')).toBe(false);
    hijacker.close();

    // Wrong token on existing playerId is also rejected (#10)
    const wrongTok = await connectClient(code, 'p_host', 'Host', { fighter: 'Orange Tabby', sessionToken: 'wrong-token' });
    await wrongTok.waitType('ERROR', m => m.code === 'INVALID_MESSAGE');
    expect(wrongTok.messages.some(m => m.type === 'SNAPSHOT')).toBe(false);
    wrongTok.close();

    const hostRejoin = await joinClient(code, 'p_new_tab_id', 'Host', { fighter: 'Orange Tabby', sessionToken: host.sessionToken });
    expect(hostRejoin.initSnap.yourPlayerId).toBe('p_host');
    expect(hostRejoin.initSnap.snapshot.players).toHaveLength(2);
    const guestRejoin = await joinClient(code, 'p_new_tab_id_2', 'Guest', { fighter: 'Orange Tabby', sessionToken: guest.sessionToken });
    expect(guestRejoin.initSnap.yourPlayerId).toBe('p_guest');
    expect(guestRejoin.initSnap.snapshot.players).toHaveLength(2);
    closeAll(hostRejoin, guestRejoin);
  });

  it('enforces host-only START_FIGHT, min boss HP, bounded TIME_DELTA, and kicked player room bans (#10, #11, #65)', async () => {
    const { code, stub } = await createRoom();
    const [host, guest] = await joinParty(code, [['p_host', 'Host', 'Orange Tabby'], ['p_guest', 'Guest', 'Sly Fox']]);
    await readyAndStartClimb([host, guest]);
    sendAll([host, guest], { type: 'VOTE_NODE', nodeId: 'a1-r0-c0', nodeKind: 'skirmish' });
    await guest.waitType('NODE_SELECTED', m => m.nextPhase === 'preview');
    sendAll([host, guest], { type: 'PHASE_READY', ready: true });
    await guest.waitType('PHASE_ADVANCED', m => m.toPhase === 'fight');

    // Guest cannot hijack fight initialization with 1-HP boss (#11)
    guest.send({ type: 'START_FIGHT', nodeId: 'a1-r0-c0', foeName: 'Cheese Boss', bossMaxHp: 1, timerSec: 60 });
    await guest.waitType('ERROR', m => m.code === 'NOT_HOST');

    // Host cannot start a < 50 HP boss (#11)
    host.send({ type: 'START_FIGHT', nodeId: 'a1-r0-c0', foeName: 'Tiny Boss', bossMaxHp: 10, timerSec: 60 });
    await host.waitType('ERROR', m => m.code === 'INVALID_MESSAGE');

    // Valid host START_FIGHT starts cleanly; repeated positive TIME_DELTA is capped at initial + 120s (#11)
    host.send({ type: 'START_FIGHT', nodeId: 'a1-r0-c0', foeName: 'Real Boss', bossMaxHp: 300, timerSec: 60 });
    await guest.waitType('FIGHT_STARTED', m => m.fight.bossMaxHp === 300);
    for (let i = 0; i < 6; i++) host.send({ type: 'TIME_DELTA', deltaSec: 60 });
    await new Promise(resolve => setTimeout(resolve, 35));
    const cappedSnap = await getSnap(stub);
    expect(cappedSnap?.fight?.timerRemainingMs ?? 0).toBeLessThanOrEqual(180_000);

    // Kicked player is banned from rejoining the same room (#65)
    const kickedToken = guest.sessionToken;
    host.send({ type: 'KICK_PLAYER', targetPlayerId: 'p_guest' });
    await guest.waitType('ERROR', m => m.code === 'KICKED_BY_HOST');
    const bannedById = await connectClient(code, 'p_guest', 'Troll');
    await bannedById.waitType('ERROR', m => m.code === 'KICKED_BY_HOST');
    const bannedByTok = await connectClient(code, 'p_alt_id', 'TrollAlt', { sessionToken: kickedToken });
    await bannedByTok.waitType('ERROR', m => m.code === 'KICKED_BY_HOST');
    closeAll(host, guest, bannedById, bannedByTok);
  });

  it('reconciles racing FIGHT_TIMEOUT after lethal Boss KO, tops up Hourglass timer on duplicate START_FIGHT, avoids double-counting synergy.parries, and skips 1-HP Glass Cannon allies for heal gifts', async () => {
    const { stub, clients: [p1, p2, p3] } = await setupSummitFight({
      players: [['p1', 'Host', 'Orange Tabby'], ['p2', 'GlassAlly', 'Sly Fox'], ['p3', 'HurtAlly', 'Panda']],
      nodeId: 'r0-c0', foeName: 'Chrono Wolf', bossMaxHp: 300, timerSec: 120, hostLobby: { seed: 5151, ascension: 0 },
    });
    p2.send({ type: 'START_FIGHT', nodeId: 'r0-c0', foeName: 'Chrono Wolf', bossMaxHp: 300, timerSec: 136 });
    expect((await p1.waitType('TIME_SYNC', m => m.timerSec === 136)).timerRemainingMs).toBeGreaterThan(130_000);
    p1.send({ type: 'PARRY_REPORT', kind: 'parry' });
    await p2.waitType('PARRY_SYNC', m => m.fromPlayerId === 'p1' && m.kind === 'parry');
    const afterParryOnly = await getSnap(stub);
    expect(afterParryOnly?.fight?.totalParries).toBe(1);
    expect(afterParryOnly?.fight?.synergy.parries).toBe(0);
    p1.send({ type: 'SYNERGY_DELTA', deltas: { parries: 1 } });
    await p2.waitType('SYNERGY_SYNC', m => m.synergy.parries === 1);
    p2.send({ type: 'PLAYER_HEART_UPDATE', hearts: 1, maxHearts: 1 });
    p3.send({ type: 'PLAYER_HEART_UPDATE', hearts: 3, maxHearts: 6 });
    await p1.waitType('PLAYER_PRESENCE', m => m.players.some(p => p.playerId === 'p2' && p.maxHearts === 1) && m.players.some(p => p.playerId === 'p3' && p.hearts === 3));
    p1.send({ type: 'SEND_GIFT', kind: 'heal' });
    await p3.waitType('GIFT_RECEIVED', m => m.kind === 'heal' && m.toPlayerId === 'p3');
    p1.send({ type: 'DEAL_DAMAGE', amount: 300, combo: 3 });
    await p1.waitType('FIGHT_ENDED', m => m.outcome === 'victory');
    p2.send({ type: 'FIGHT_TIMEOUT' });
    await p2.waitType('SNAPSHOT', m => m.snapshot.phase === 'reward' && m.snapshot.fight?.outcome === 'victory');
    await expectPhase(stub, 'reward');
    closeAll(p1, p2, p3);
  });

  it('orchestrates full 8-player Co-Op raids: unanimous 8P vote, 8× Boss HP combat, targeted & lowest-HP gifts, and 8P cage wipe', async () => {
    const { code, stub } = await createRoom();
    const party = await joinParty(code, Array.from({ length: 8 }, (_, i): [string, string] => [`r${i + 1}`, `Raider${i + 1}`]));
    await readyAndStartClimb(party, { seed: 8888, ascension: 1 });
    sendAll(party.slice(0, 7), { type: 'VOTE_NODE', nodeId: 'a1-r0-c0', nodeKind: 'skirmish' });
    await party[7].waitType('VOTE_UPDATED', m => Object.values(m.mapVotes).filter(Boolean).length === 7);
    await expectPhase(stub, 'map');
    party[7].send({ type: 'VOTE_NODE', nodeId: 'a1-r0-c0', nodeKind: 'skirmish' });
    await party[0].waitType('NODE_SELECTED', m => m.nodeId === 'a1-r0-c0' && m.nextPhase === 'preview');
    sendAll(party, { type: 'PHASE_READY', ready: true });
    await party[0].waitType('PHASE_ADVANCED', m => m.fromPhase === 'preview' && m.toPhase === 'fight');
    party[0].send({ type: 'START_FIGHT', fightId: 'raid-8p-f1', nodeId: 'a1-r0-c0', foeName: 'Meadow Slime', bossMaxHp: 752, timerSec: 120 });
    await party[7].waitType('FIGHT_STARTED', m => m.fight.bossMaxHp === 752);
    party[0].send({ type: 'SEND_GIFT', kind: 'wild_card', targetPlayerId: 'r8' });
    await party[7].waitType('GIFT_RECEIVED', m => m.fromPlayerId === 'r1' && m.toPlayerId === 'r8' && m.kind === 'wild_card');
    party[5].send({ type: 'PLAYER_HEART_UPDATE', hearts: 1, maxHearts: 6 });
    await party[0].waitType('PLAYER_PRESENCE', m => m.players.some(p => p.playerId === 'r6' && p.hearts === 1));
    party[0].send({ type: 'SEND_GIFT', kind: 'heal' });
    await party[5].waitType('GIFT_RECEIVED', m => m.toPlayerId === 'r6' && m.kind === 'heal');
    party.forEach((c, i) => c.send({ type: 'DEAL_DAMAGE', amount: 50, combo: i + 1 }));
    await party[0].waitType('BOSS_DAMAGED', m => m.bossHp === 752 - 400);
    sendAll(party.slice(0, 7), { type: 'PLAYER_HEART_UPDATE', hearts: 0, maxHearts: 6 });
    await party[7].waitType('PLAYER_CAGED', m => m.playerId === 'r7');
    await expectPhase(stub, 'fight');
    party[7].send({ type: 'PLAYER_HEART_UPDATE', hearts: 0, maxHearts: 6 });
    await party[0].waitType('FIGHT_ENDED', m => m.outcome === 'defeat' && m.reason === 'both_caged');
    closeAll(...party);
  });

  it('auto-readies Host on START_CLIMB, supports Host KICK_PLAYER in lobby, and cleanly removes mid-climb LEAVE_LOBBY with HP rescale', async () => {
    const { code, stub } = await createRoom();
    const [host, guest1, guest2] = await joinParty(code, [
      ['h1', 'HostTabby', 'Orange Tabby'],
      ['g1', 'GuestFox', 'Sly Fox'],
      ['g2', 'GuestCorgi', 'Corgi'],
    ]);

    // Host kicks guest2 from lobby before climb starts
    host.send({ type: 'KICK_PLAYER', targetPlayerId: 'g2' });
    const kickErr = await guest2.waitType('ERROR', m => m.code === 'KICKED_BY_HOST');
    expect(kickErr.message).toMatch(/removed from the party/i);
    await guest1.waitType('SNAPSHOT', m => m.snapshot.players.length === 2 && !m.snapshot.players.some(p => p.playerId === 'g2'));

    // Host forgets to tap Ready, Guest IS ready -> START_CLIMB auto-readies Host and starts cleanly!
    guest1.send({ type: 'UPDATE_LOBBY', ready: true });
    await host.waitType('SNAPSHOT', m => playerOf(m.snapshot, 'g1')?.ready === true);
    expect(playerOf(await getSnap(stub), 'h1')?.ready).toBe(false);
    host.send({ type: 'START_CLIMB', seed: 4242, ascension: 0 });
    await guest1.waitType('PHASE_ADVANCED', m => m.fromPhase === 'lobby' && m.toPhase === 'map');
    await expectPhase(stub, 'map');

    // Enter a 2P Summit fight at 400 HP, deal 100 damage -> 300/400 HP
    sendAll([host, guest1], { type: 'VOTE_NODE', nodeId: 'a1-r0-c0', nodeKind: 'skirmish' });
    await host.waitType('NODE_SELECTED', m => m.nodeId === 'a1-r0-c0' && m.nextPhase === 'preview');
    sendAll([host, guest1], { type: 'PHASE_READY', ready: true });
    await host.waitType('PHASE_ADVANCED', m => m.toPhase === 'fight');
    host.send({ type: 'START_FIGHT', fightId: 'summit-leave-f1', nodeId: 'a1-r0-c0', foeName: 'Starlight Sentinel', bossMaxHp: 400, timerSec: 120 });
    await guest1.waitType('FIGHT_STARTED', m => m.fight.bossMaxHp === 400);
    host.send({ type: 'DEAL_DAMAGE', amount: 100, combo: 1 });
    await guest1.waitType('BOSS_DAMAGED', m => m.bossHp === 300);

    // Host voluntarily leaves mid-fight via LEAVE_LOBBY -> removed cleanly (zero ghost), Guest promoted to Host, HP rescaled 400/300 -> 200/150
    const g1Idx = guest1.messages.length;
    host.send({ type: 'LEAVE_LOBBY' });
    const afterLeave = await guest1.waitType(
      'SNAPSHOT',
      m => m.snapshot.players.length === 1 && m.snapshot.players[0].playerId === 'g1' && m.snapshot.players[0].role === 'host',
      { afterIdx: g1Idx },
    );
    expect(afterLeave.snapshot.fight?.bossMaxHp).toBe(200);
    expect(afterLeave.snapshot.fight?.bossHp).toBe(150);

    closeAll(host, guest1, guest2);
  });

  it('auto-advances Summit ready barriers when an unready player is kicked (3P preview -> fight) or leaves (2P boss reward -> victory)', async () => {
    const { code, stub } = await createRoom();
    const [p1, p2, p3] = await joinParty(code, [
      ['b1', 'HostTabby', 'Orange Tabby'],
      ['b2', 'AllyFox', 'Sly Fox'],
      ['b3', 'AllyCorgi', 'Corgi'],
    ]);
    await readyAndStartClimb([p1, p2, p3], { seed: 7777, ascension: 0 });

    // Enter preview barrier on Act 1 boss node
    sendAll([p1, p2, p3], { type: 'VOTE_NODE', nodeId: 'a1-r8-c0', nodeKind: 'boss' });
    await p1.waitType('NODE_SELECTED', m => m.nodeId === 'a1-r8-c0' && m.nextPhase === 'preview');

    // p1 & p2 ready up; p3 does NOT ready up -> Host kicks p3 -> immediately advances preview -> fight!
    sendAll([p1, p2], { type: 'PHASE_READY', ready: true });
    await p1.waitType('PHASE_READY_UPDATED', m => m.phaseReady.b1 === true && m.phaseReady.b2 === true && m.phaseReady.b3 === false);
    const p2BeforeKick = p2.messages.length;
    p1.send({ type: 'KICK_PLAYER', targetPlayerId: 'b3' });
    await p3.waitType('ERROR', m => m.code === 'KICKED_BY_HOST');
    await p2.waitType('PHASE_ADVANCED', m => m.fromPhase === 'preview' && m.toPhase === 'fight', { afterIdx: p2BeforeKick });
    await expectPhase(stub, 'fight');

    // Beat the Act 1 Boss -> reward barrier
    p1.send({ type: 'START_FIGHT', fightId: 'boss-barrier-f1', nodeId: 'a1-r8-c0', foeName: 'Summit Warden', bossMaxHp: 200, timerSec: 120 });
    await p2.waitType('FIGHT_STARTED', m => m.fight.fightId === 'boss-barrier-f1');
    p1.send({ type: 'DEAL_DAMAGE', amount: 200, combo: 2 });
    await p2.waitType('FIGHT_ENDED', m => m.outcome === 'victory' && m.nextPhase === 'reward');

    // p1 marks PHASE_READY in Act 1 Boss reward; p2 voluntarily leaves -> immediately advances reward -> victory!
    p1.send({ type: 'PHASE_READY', ready: true });
    await p2.waitType('PHASE_READY_UPDATED', m => m.phaseReady.b1 === true && m.phaseReady.b2 === false);
    const p1BeforeLeave = p1.messages.length;
    p2.send({ type: 'LEAVE_LOBBY' });
    await p1.waitType('PHASE_ADVANCED', m => m.fromPhase === 'reward' && m.toPhase === 'victory', { afterIdx: p1BeforeLeave });
    await expectPhase(stub, 'victory');

    closeAll(p1, p2, p3);
  });
});
