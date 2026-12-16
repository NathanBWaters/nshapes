import { SELF } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import type { ListItemFeedbackResponse, ListMyFeedbackResponse } from '../../../src/feedback/protocol';
import type { LeaderboardResponse } from '../../../src/social/protocol';
import {
  TEST_ADMIN_KEY, backdatePlayer, closeAll, connectClient, createProfile, createRoom, execRoomSql, execSocialSql, expectFreshLobbySnap,
  getSnap, joinClient, joinParty, makePlayerBuild, patchFeedback, playerOf, roomStub, setupSummitFight,
  socialFetch, socialJson, submitFeedback,
} from './testHarness';

describe('CoopRoom & Worker regression fixes', () => {
  it('BUG-NET-01: buildSnapshot updates timerUpdatedAt to match serverNow so remaining time is never double-subtracted', async () => {
    const { stub, host, guest } = await setupSummitFight({
      nodeId: 'r0-c0', fightId: 'f-timer', foeName: 'Clock Slime', bossMaxHp: 400, timerSec: 120, hostLobby: {}, confirmHostOnly: true,
    });
    await new Promise(resolve => setTimeout(resolve, 40));
    const snap = await getSnap(stub);
    expect(snap?.fight).toBeTruthy();
    expect(snap!.fight!.serverNow).toBeGreaterThan(snap!.fight!.startedAt);
    expect(snap!.fight!.timerUpdatedAt).toBe(snap!.fight!.serverNow);
    expect(snap!.fight!.timerRemainingMs).toBeLessThan(120_000);
    closeAll(host, guest);
  });

  it('BUG-NET-02: initRoom resets stale room state when reusing an emptied room code', async () => {
    const { code, stub } = await createRoom();
    const host = await joinClient(code, 'p_host', 'Tabby', { fighter: 'Orange Tabby' });
    host.send({ type: 'UPDATE_LOBBY', ready: true, ascension: 4, themePacks: ['pyro_blasts'] });
    await host.waitType('SNAPSHOT', m => m.snapshot.ascension === 4);
    host.send({ type: 'SET_PHASE', phase: 'map', act: 2, floor: 5, currentNodeId: 'a2-r1-c0' });
    await host.waitType('SNAPSHOT', m => m.snapshot.phase === 'map');
    host.close();
    await execRoomSql(stub, `DELETE FROM players`);
    await execRoomSql(stub, `UPDATE room_state SET node_challenges_json = '{"p_host:n1":[1]}' WHERE id = 1`);

    expect((await stub.initRoom(code)).initialized).toBe(true);
    const snap = await getSnap(stub);
    expectFreshLobbySnap(snap);
    expect(snap?.ascension).toBe(0);
    expect(snap?.themePacks).toEqual([]);
    expect(snap?.lockedNodeChallenges).toBeUndefined();
  });

  it('BUG-NET-03: onSetPhase preserves fight stats on victory/defeat and resets hearts & combo when returning to lobby', async () => {
    const { host, guest } = await setupSummitFight({
      nodeId: 'a3-boss', nodeKind: 'boss', fightId: 'f-boss', foeName: 'Sovereign', bossMaxHp: 500, hostLobby: {}, confirmHostOnly: true,
    });
    host.send({ type: 'DEAL_DAMAGE', amount: 120, combo: 5 });
    guest.send({ type: 'PLAYER_HEART_UPDATE', hearts: 0, maxHearts: 5 });
    await host.waitType('PLAYER_CAGED', m => m.playerId === 'p_guest');
    host.send({ type: 'SET_PHASE', phase: 'victory' });
    const victorySnap = await host.waitType('SNAPSHOT', m => m.snapshot.phase === 'victory');
    expect(victorySnap.snapshot.fight?.fightId).toBe('f-boss');
    expect(victorySnap.snapshot.fight?.damageByPlayer.p_host).toBe(120);

    host.send({ type: 'SET_PHASE', phase: 'lobby' });
    const lobbySnap = await host.waitType('SNAPSHOT', m => m.snapshot.phase === 'lobby' && m.snapshot.seq > victorySnap.snapshot.seq);
    expect(lobbySnap.snapshot.fight).toBeNull();
    expect(playerOf(lobbySnap.snapshot, 'p_host')?.combo).toBe(0);
    const guestInfo = playerOf(lobbySnap.snapshot, 'p_guest');
    expect(guestInfo?.hearts).toBe(guestInfo?.maxHearts);
    expect(guestInfo?.caged).toBe(false);
    closeAll(host, guest);
  });

  it('BUG-NET-04 & BUG-NET-05: SYNC_PLAYER_STATE preserves maxHearts up to 50, rejects lobby gifts, and active-fight heal gift does not refresh offline target lastSeenAt', async () => {
    const { stub, host, guest } = await setupSummitFight({ nodeId: 'a1-r0-c0', foeName: 'Guard', bossMaxHp: 400, hostLobby: {} });
    host.send({ type: 'SYNC_PLAYER_STATE', build: makePlayerBuild({ act: 4, floor: 28, hearts: 38, maxHearts: 42, coins: 500, weaponLevels: { 'blast-powder': 5 } }) });
    await new Promise(resolve => setTimeout(resolve, 25));
    const hostInfo = playerOf(await getSnap(stub), 'p_host');
    expect(hostInfo?.build?.maxHearts).toBe(42);
    expect(hostInfo?.build?.hearts).toBe(38);

    guest.send({ type: 'PLAYER_HEART_UPDATE', hearts: 2, maxHearts: 5 });
    await host.waitType('PLAYER_PRESENCE', m => m.player.playerId === 'p_guest' && m.player.hearts === 2);
    guest.close();
    await host.waitType('PLAYER_PRESENCE', m => m.player.playerId === 'p_guest' && m.event === 'disconnected');
    const staleTimestamp = await backdatePlayer(stub, 'p_guest', 30_000);
    host.send({ type: 'SEND_GIFT', kind: 'heal', targetPlayerId: 'p_guest' });
    const healed = await host.waitType('PLAYER_PRESENCE', m => m.player.playerId === 'p_guest' && m.player.hearts === 3);
    expect(healed.player.lastSeenAt).toBe(staleTimestamp);
    closeAll(host);

    // Lobby gifts must be rejected with INVALID_PHASE (#11)
    const { code: lobCode, stub: lobStub } = await createRoom();
    const [lh, lg] = await joinParty(lobCode, [['p_host', 'Tabby', 'Orange Tabby'], ['p_guest', 'Fox', 'Sly Fox']]);
    lh.send({ type: 'SYNC_PLAYER_STATE', build: makePlayerBuild({ act: 4, floor: 28, hearts: 38, maxHearts: 42, coins: 500, weaponLevels: { 'blast-powder': 5 } }) });
    await new Promise(resolve => setTimeout(resolve, 25));
    expect(playerOf(await getSnap(lobStub), 'p_host')?.maxHearts).toBe(42);
    lh.send({ type: 'SEND_GIFT', kind: 'heal', targetPlayerId: 'p_guest' });
    await lh.waitType('ERROR', m => m.code === 'INVALID_PHASE');
    closeAll(lh, lg);
  });

  it('BUG-NET-06: malformed percent-encoding returns 400 (never 500) and ?limit=abc defaults to 25 (not 1)', async () => {
    for (const [method, path] of [
      ['GET', '/room/%ZZ/ws'], ['GET', '/social/replay/%ZZ'], ['GET', '/og/%ZZ'], ['GET', '/r/%ZZ'],
      ['DELETE', '/social/friends/%ZZ'], ['DELETE', '/feedback/weapon/%ZZ'], ['PATCH', '/feedback/%ZZ'],
    ] as const) {
      expect((await socialFetch(path, { method, host: 'coop.test' })).status, `${method} https://coop.test${path}`).toBe(400);
    }
    for (let i = 1; i <= 3; i++) {
      const p = await createProfile(`Runner${i}`);
      await socialJson('/social/runs', {
        token: p.token, status: 201,
        body: {
          scope: 'adventure:1-9', mode: 'adventure', fighter: 'Orange Tabby',
          stats: { dpm: 100 * i, clearMs: 30_000 + i * 1000, biggestHit: 50 * i, totalDamage: 300, sets: 8, mistakes: 0, stars: 3, victory: true },
          build: { fighter: 'Orange Tabby', weapons: [] },
        },
      });
    }
    const lb = await socialJson<LeaderboardResponse>('/social/leaderboard?scope=adventure:1-9&limit=abc', { status: 200 });
    expect(lb.entries.length).toBeGreaterThanOrEqual(3);
  });

  it('BUG-NET-07, BUG-NET-08 & BUG-NET-09: authenticated feedback upsert avoids duplicates, preserves targetName/parentId, clears archived reply on reopen, requires admin key on GET /feedback, and cascades history delete', async () => {
    const targetId = 'blast-powder:cluster-charge';
    const profile = await createProfile('Tester');
    const pre = await submitFeedback({
      targetType: 'evolution', targetId, targetName: 'Cluster Charge', parentId: 'blast-powder',
      authorName: 'Tester', verdict: 'needs_work', tags: ['weak'], note: 'Initial note',
    }, { token: profile.token });
    const updated = await submitFeedback(
      { targetType: 'evolution', targetId, verdict: 'love', tags: ['great_fantasy'], note: 'Updated note' },
      { token: profile.token, status: 200 },
    );
    expect(updated.created).toBe(false);
    expect(updated.entry.id).toBe(pre.entry.id);
    expect(updated.entry.targetName).toBe('Cluster Charge');
    expect(updated.entry.parentId).toBe('blast-powder');

    const mine = await socialJson<ListMyFeedbackResponse>('/feedback/mine', { token: profile.token });
    expect(mine.entries.filter(e => e.targetId === targetId)).toHaveLength(1);
    expect((await socialFetch(`/feedback?targetId=${encodeURIComponent(targetId)}`)).status).toBe(401);
    expect((await socialJson<ListItemFeedbackResponse>(`/feedback?targetId=${encodeURIComponent(targetId)}`, { adminKey: TEST_ADMIN_KEY })).aggregates[0]?.total).toBe(1);

    await patchFeedback(pre.entry.id, { status: 'addressed', agentReply: 'Buffed damage.', resolvedInVersion: '0.1.288' });
    await patchFeedback(pre.entry.id, { status: 'archived', agentReply: 'Archived after tune.', resolvedInVersion: '0.1.288' });
    const reopened = await submitFeedback(
      { targetType: 'evolution', targetId, verdict: 'needs_work', note: 'Reopened from archived' },
      { token: profile.token, status: 200 },
    );
    expect(reopened.entry.status).toBe('open');
    expect(reopened.entry.agentReply).toBeUndefined();
    expect(reopened.entry.resolvedInVersion).toBeUndefined();

    const del = await socialJson<{ removed: boolean }>(`/feedback/evolution/${encodeURIComponent(targetId)}`, {
      method: 'DELETE', token: profile.token, status: 200,
    });
    expect(del.removed).toBe(true);
    const orphans = await execSocialSql<{ c: number }>('global-social-hub', `SELECT COUNT(*) AS c FROM item_feedback_history WHERE feedback_id = ?`, pre.entry.id);
    expect(orphans[0]?.c).toBe(0);
  });

  it('INV-038..INV-041 & 5-star Social OG: rejects move-exhausted damage, bounds START_FIGHT timer top-up, drops stale waveIndex hits, guards SET_PHASE transitions, and preserves 5-star runs', async () => {
    // INV-038: move-exhausted player cannot deal damage, adjust timer, add synergy, or land parries
    const { code: advCode, stub: advStub } = await createRoom({ mode: 'adventure' });
    const [advHost, advGuest] = await joinParty(advCode, [['p_h', 'Host', 'Orange Tabby'], ['p_g', 'Guest', 'Corgi']]);
    advHost.send({ type: 'SELECT_ADVENTURE_LEVEL', levelId: '1-2', openPreview: true });
    await advGuest.waitType('ADVENTURE_LEVEL_SELECTED', m => m.levelId === '1-2');
    advHost.send({ type: 'START_FIGHT', nodeId: '1-2', foeName: 'Wave1', bossMaxHp: 100, totalWaves: 2, waveMaxHps: [100, 200], waveFoeNames: ['Wave1', 'Wave2'], moveLimit: 5 });
    await advGuest.waitType('FIGHT_STARTED', m => m.fight.totalWaves === 2);

    advGuest.send({ type: 'PLAYER_MOVES_EXHAUSTED', movesUsed: 5 });
    await advHost.waitType('PLAYER_MOVES_EXHAUSTED_SYNC', m => m.playerId === 'p_g');
    advGuest.send({ type: 'DEAL_DAMAGE', amount: 100, waveIndex: 0 });
    advGuest.send({ type: 'SYNERGY_DELTA', deltas: { destruction: 3 } });
    advGuest.send({ type: 'PARRY_REPORT', kind: 'parry' });
    await new Promise(resolve => setTimeout(resolve, 25));
    const afterExhaust = await getSnap(advStub);
    expect(afterExhaust?.fight?.bossHp).toBe(100);
    expect(afterExhaust?.fight?.damageByPlayer.p_g).toBeUndefined();
    expect(afterExhaust?.fight?.synergy.destruction).toBe(0);
    expect(afterExhaust?.fight?.totalParries).toBe(0);

    // INV-040: host kills wave 0 -> wave 1 (200 HP); stale waveIndex=0 damage is dropped with resync SNAPSHOT
    advHost.send({ type: 'DEAL_DAMAGE', amount: 100, waveIndex: 0 });
    await advHost.waitType('WAVE_ADVANCED', m => m.waveIndex === 1 && m.bossHp === 200);
    advHost.send({ type: 'DEAL_DAMAGE', amount: 80, waveIndex: 0 });
    const resync = await advHost.waitType('SNAPSHOT', m => m.snapshot.fight?.waveIndex === 1);
    expect(resync.snapshot.fight?.bossHp).toBe(200);
    closeAll(advHost, advGuest);

    // INV-039: repeated START_FIGHT timerSec inflation is strictly capped at initialTimerSec + 60s
    const { stub: timStub, host: timHost, guest: timGuest } = await setupSummitFight({
      nodeId: 'a1-r0-c0', fightId: 'f-inv039', foeName: 'Clock Guard', bossMaxHp: 300, timerSec: 120, hostLobby: {}, confirmHostOnly: true,
    });
    for (const sec of [240, 360, 480, 600, 720, 840, 900]) {
      timGuest.send({ type: 'START_FIGHT', nodeId: 'a1-r0-c0', foeName: 'Clock Guard', bossMaxHp: 300, timerSec: sec });
    }
    await new Promise(resolve => setTimeout(resolve, 30));
    const timSnap = await getSnap(timStub);
    expect(timSnap?.fight?.timerSec).toBe(180);
    expect(timSnap?.fight?.timerRemainingMs ?? 0).toBeLessThanOrEqual(180_000);
    closeAll(timHost, timGuest);

    // INV-041: SET_PHASE rejects illegal lobby -> victory jump with INVALID_PHASE
    const { code: jmpCode, stub: jmpStub } = await createRoom({ mode: 'summit' });
    const jmpHost = await joinClient(jmpCode, 'p_jmp', 'Alice', { fighter: 'Orange Tabby' });
    jmpHost.send({ type: 'SET_PHASE', phase: 'victory' });
    const err = await jmpHost.waitType('ERROR', m => m.code === 'INVALID_PHASE');
    expect(err.code).toBe('INVALID_PHASE');
    expect((await getSnap(jmpStub))?.phase).toBe('lobby');
    closeAll(jmpHost);

    // 5-star Adventure run submission preserves 5★ in leaderboard & OG SVG card
    const ace = await createProfile('StarAce');
    const submitted = await socialJson<{ replayId: string }>('/social/runs', {
      token: ace.token, status: 201,
      body: {
        scope: 'adventure:2-4', mode: 'adventure', fighter: 'Monkey',
        stats: { dpm: 950, clearMs: 28_000, biggestHit: 220, totalDamage: 900, matches: 10, mistakes: 0, stars: 5, victory: true },
        build: { fighter: 'Monkey', weapons: [{ id: 'bounty-poster', level: 3 }], levelId: '2-4', levelName: 'Vault', stars: 5 },
      },
    });
    const replayRes = await socialJson<{ stats: { stars: number }; build: { stars?: number } }>(`/social/replay/${submitted.replayId}`, { status: 200 });
    expect(replayRes.stats.stars).toBe(5);
    expect(replayRes.build.stars).toBe(5);
    const ogPngRes = await socialFetch(`/og/${submitted.replayId}`);
    expect(ogPngRes.status).toBe(200);
    expect(ogPngRes.headers.get('Content-Type')).toContain('image/png');
    const ogPngBytes = new Uint8Array(await ogPngRes.arrayBuffer());
    expect(Array.from(ogPngBytes.slice(0, 4))).toEqual([0x89, 0x50, 0x4e, 0x47]);
    const ogSvg = await (await socialFetch(`/og/${submitted.replayId}.svg`)).text();
    expect(ogSvg).toContain('★★★★★');

    // joinOnly=1 rejects mistyped/nonexistent codes without creating a phantom room, succeeds on live rooms, and rejects emptied lobbies
    const typoClient = await connectClient('ZZZZ', 'p_typo', 'Typo', { joinOnly: '1' });
    const notFoundErr = await typoClient.waitType('ERROR', m => m.code === 'ROOM_NOT_FOUND');
    expect(notFoundErr.message).toContain('Room ZZZZ not found');
    expect(await getSnap(roomStub('ZZZZ'))).toBeNull();
    closeAll(typoClient);

    const { code: liveCode } = await createRoom({ mode: 'summit' });
    const liveHost = await joinClient(liveCode, 'p_lh', 'Host', { fighter: 'Orange Tabby' });
    const liveGuest = await connectClient(liveCode, 'p_lg', 'Guest', { joinOnly: '1', fighter: 'Sly Fox' });
    const guestSnap = await liveGuest.waitType('SNAPSHOT', m => m.yourPlayerId === 'p_lg');
    expect(guestSnap.snapshot.players.find(p => p.playerId === 'p_lg')?.role).toBe('guest');
    liveGuest.send({ type: 'LEAVE_LOBBY' });
    liveHost.send({ type: 'LEAVE_LOBBY' });
    await new Promise(resolve => setTimeout(resolve, 25));
    closeAll(liveHost, liveGuest);

    const lateClient = await connectClient(liveCode, 'p_late', 'Late', { joinOnly: '1' });
    const closedErr = await lateClient.waitType('ERROR', m => m.code === 'ROOM_NOT_FOUND');
    expect(closedErr.message).toContain(`Room ${liveCode} not found`);
    closeAll(lateClient);

    // Lowercase/whitespace code with joinOnly=1 normalizes & rejects cleanly; expired Adventure room also returns ROOM_NOT_FOUND
    const lowerTypo = await connectClient(encodeURIComponent(' zzzz '), 'p_ltypo', 'Lower', { joinOnly: '1' });
    const lowerErr = await lowerTypo.waitType('ERROR', m => m.code === 'ROOM_NOT_FOUND');
    expect(lowerErr.message).toContain('Room ZZZZ not found');
    closeAll(lowerTypo);

    // Even WITHOUT joinOnly=1, mistyped/nonexistent codes never auto-create phantom host lobbies (#64)
    const plainTypo = await connectClient('K7NP', 'p_plain_typo', 'PlainTypo');
    const plainErr = await plainTypo.waitType('ERROR', m => m.code === 'ROOM_NOT_FOUND');
    expect(plainErr.message).toContain('Room K7NP not found');
    expect(await getSnap(roomStub('K7NP'))).toBeNull();
    closeAll(plainTypo);

    // Explicit ?create=1 still permits opt-in creation when requested
    const optInCreate = await joinClient('M8PQ', 'p_opt_in', 'OptInHost', { create: '1' });
    expect(optInCreate.initSnap.snapshot.code).toBe('M8PQ');
    expect(optInCreate.initSnap.snapshot.players[0]?.role).toBe('host');
    closeAll(optInCreate);

    // Ambiguous 0/1/I/O codes return HTTP 400 consistently (#64)
    for (const badCode of ['FOX7', 'ASH1', 'I234', '0ABC']) {
      const badWsRes = await SELF.fetch(`https://coop.test/room/${badCode}/ws?playerId=p1&name=Bad`, { headers: { Upgrade: 'websocket' } });
      expect(badWsRes.status).toBe(400);
    }

    const { code: expAdvCode, stub: expAdvStub } = await createRoom({ mode: 'adventure' });
    const expAdvHost = await joinClient(expAdvCode, 'p_exp_h', 'Host', { fighter: 'Orange Tabby' });
    expAdvHost.ws.close(1001, 'dropped');
    await new Promise(resolve => setTimeout(resolve, 25));
    await backdatePlayer(expAdvStub, 'p_exp_h', 120_000);
    const staleAdvJoin = await connectClient(expAdvCode, 'p_exp_g', 'Guest', { joinOnly: '1' });
    const staleAdvErr = await staleAdvJoin.waitType('ERROR', m => m.code === 'ROOM_NOT_FOUND');
    expect(staleAdvErr.message).toContain(`Room ${expAdvCode} not found`);
    closeAll(staleAdvJoin);
  });
});
