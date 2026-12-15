import { describe, expect, it } from 'vitest';
import type { ListItemFeedbackResponse, ListMyFeedbackResponse } from '../../../src/feedback/protocol';
import type { LeaderboardResponse } from '../../../src/social/protocol';
import {
  backdatePlayer, closeAll, createProfile, createRoom, execRoomSql, execSocialSql, expectFreshLobbySnap,
  getSnap, joinClient, joinParty, makePlayerBuild, patchFeedback, playerOf, setupSummitFight,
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

  it('BUG-NET-04 & BUG-NET-05: SYNC_PLAYER_STATE preserves maxHearts up to 50 and heal gift does not refresh offline target lastSeenAt', async () => {
    const { code, stub } = await createRoom();
    const [host, guest] = await joinParty(code, [['p_host', 'Tabby', 'Orange Tabby'], ['p_guest', 'Fox', 'Sly Fox']]);
    host.send({ type: 'SYNC_PLAYER_STATE', build: makePlayerBuild({ act: 4, floor: 28, hearts: 38, maxHearts: 42, coins: 500, weaponLevels: { 'blast-powder': 5 } }) });
    await new Promise(resolve => setTimeout(resolve, 25));
    const hostInfo = playerOf(await getSnap(stub), 'p_host');
    expect(hostInfo?.maxHearts).toBe(42);
    expect(hostInfo?.hearts).toBe(38);

    guest.send({ type: 'PLAYER_HEART_UPDATE', hearts: 2, maxHearts: 5 });
    await host.waitType('PLAYER_PRESENCE', m => m.player.playerId === 'p_guest' && m.player.hearts === 2);
    guest.close();
    await host.waitType('PLAYER_PRESENCE', m => m.player.playerId === 'p_guest' && m.event === 'disconnected');
    const staleTimestamp = await backdatePlayer(stub, 'p_guest', 30_000);
    host.send({ type: 'SEND_GIFT', kind: 'heal', targetPlayerId: 'p_guest' });
    const healed = await host.waitType('PLAYER_PRESENCE', m => m.player.playerId === 'p_guest' && m.player.hearts === 3);
    expect(healed.player.lastSeenAt).toBe(staleTimestamp);
    closeAll(host);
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

  it('BUG-NET-07, BUG-NET-08 & BUG-NET-09: feedback code->token migration avoids duplicates, preserves targetName/parentId, clears archived reply on reopen, and cascades history delete', async () => {
    const devCode = 'TRIO-MIGRATE1';
    const targetId = 'blast-powder:cluster-charge';
    const pre = await submitFeedback({
      targetType: 'evolution', targetId, targetName: 'Cluster Charge', parentId: 'blast-powder',
      playerCode: devCode, authorName: 'Tester', verdict: 'needs_work', tags: ['weak'], note: 'Initial pre-profile note',
    });
    const profile = await createProfile('Tester');
    const migrated = await submitFeedback(
      { targetType: 'evolution', targetId, playerCode: devCode, verdict: 'love', tags: ['great_fantasy'], note: 'Updated after profile mint' },
      { token: profile.token, status: 200 },
    );
    expect(migrated.created).toBe(false);
    expect(migrated.entry.id).toBe(pre.entry.id);
    expect(migrated.entry.targetName).toBe('Cluster Charge');
    expect(migrated.entry.parentId).toBe('blast-powder');

    const mine = await socialJson<ListMyFeedbackResponse>(`/feedback/mine?playerCode=${devCode}`, { token: profile.token });
    expect(mine.entries.filter(e => e.targetId === targetId)).toHaveLength(1);
    expect((await socialJson<ListItemFeedbackResponse>(`/feedback?targetId=${encodeURIComponent(targetId)}`)).aggregates[0]?.total).toBe(1);

    await patchFeedback(pre.entry.id, { status: 'addressed', agentReply: 'Buffed damage.', resolvedInVersion: '0.1.288' });
    await patchFeedback(pre.entry.id, { status: 'archived', agentReply: 'Archived after tune.', resolvedInVersion: '0.1.288' });
    const reopened = await submitFeedback(
      { targetType: 'evolution', targetId, playerCode: devCode, verdict: 'needs_work', note: 'Reopened from archived' },
      { token: profile.token, status: 200 },
    );
    expect(reopened.entry.status).toBe('open');
    expect(reopened.entry.agentReply).toBeUndefined();
    expect(reopened.entry.resolvedInVersion).toBeUndefined();

    const del = await socialJson<{ removed: boolean }>(`/feedback/evolution/${encodeURIComponent(targetId)}?playerCode=${devCode}`, {
      method: 'DELETE', token: profile.token, status: 200,
    });
    expect(del.removed).toBe(true);
    const orphans = await execSocialSql<{ c: number }>('global-social-hub', `SELECT COUNT(*) AS c FROM item_feedback_history WHERE feedback_id = ?`, pre.entry.id);
    expect(orphans[0]?.c).toBe(0);
  });
});
