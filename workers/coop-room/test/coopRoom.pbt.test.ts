import { runDurableObjectAlarm } from 'cloudflare:test';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  COOP_FIGHTER_NAMES, COOP_MAX_FIGHT_TIMER_MS, COOP_MAX_PLAYERS,
  COOP_RECONNECT_GRACE_MS, COOP_REVIVE_HEARTS, type CoopPhase, type CoopRoomSnapshot,
} from '../../../src/coop/protocol';
import {
  backdatePlayer, closeAll, createRoom, execRoomSql, expectFreshLobbySnap, expectPhase,
  getSnap, inRoomDo, joinClient, makePlayerBuild, playerOf, type JoinedWsClient,
} from './testHarness';

const NON_FIGHT_CLEAR_PHASES: ReadonlySet<CoopPhase> = new Set([
  'lobby', 'map', 'preview', 'shop', 'campfire', 'event', 'treasure',
]);

function assertCoopRoomInvariants(snap: CoopRoomSnapshot, prevSeq: number, ctx: string): void {
  expect(snap.seq, `${ctx}: monotonic seq`).toBeGreaterThanOrEqual(prevSeq);
  expect(snap.players.length, `${ctx}: player count bounds`).toBeGreaterThanOrEqual(1);
  expect(snap.players.length, `${ctx}: player cap`).toBeLessThanOrEqual(COOP_MAX_PLAYERS);
  expect(new Set(snap.players.map(p => p.playerId)).size, `${ctx}: unique playerIds`).toBe(snap.players.length);

  const activeFight = snap.phase === 'fight' && snap.fight !== null && snap.fight.outcome === 'active';
  if (NON_FIGHT_CLEAR_PHASES.has(snap.phase)) {
    if (snap.mode === 'lab' && snap.phase === 'shop' && snap.fight !== null) {
      // In Summit Peak (`mode: 'lab'`), winning a floor advances directly to 'shop' while retaining the completed victory fight summary for recap.
      expect(snap.fight.outcome, `${ctx}: lab shop fight recap must be completed victory`).toBe('victory');
      expect(snap.fight.bossHp, `${ctx}: lab shop fight recap bossHp === 0`).toBe(0);
    } else {
      expect(snap.fight, `${ctx}: no stale fight on '${snap.phase}'`).toBeNull();
    }
  }
  if (snap.fight) {
    expect(snap.fight.bossHp, `${ctx}: bossHp >= 0`).toBeGreaterThanOrEqual(0);
    expect(snap.fight.bossHp, `${ctx}: bossHp <= bossMaxHp`).toBeLessThanOrEqual(snap.fight.bossMaxHp);
    if (snap.fight.timerRemainingMs !== undefined) {
      expect(snap.fight.timerRemainingMs, `${ctx}: timer >= 0`).toBeGreaterThanOrEqual(0);
      expect(snap.fight.timerRemainingMs, `${ctx}: timer <= max`).toBeLessThanOrEqual(COOP_MAX_FIGHT_TIMER_MS);
    }
  }
  for (const p of snap.players) {
    expect(p.maxHearts, `${ctx}: ${p.playerId} maxHearts >= 1`).toBeGreaterThanOrEqual(1);
    expect(p.hearts, `${ctx}: ${p.playerId} hearts >= 0`).toBeGreaterThanOrEqual(0);
    expect(p.hearts, `${ctx}: ${p.playerId} hearts <= maxHearts`).toBeLessThanOrEqual(p.maxHearts);
    if (activeFight) {
      expect(p.caged, `${ctx}: active fight caged === (hearts === 0) for ${p.playerId}`).toBe(p.hearts === 0);
    } else if (snap.phase !== 'fight' && snap.phase !== 'defeat') {
      expect(p.caged, `${ctx}: living '${snap.phase}' !caged for ${p.playerId}`).toBe(false);
      expect(p.hearts, `${ctx}: living '${snap.phase}' hearts >= 1 for ${p.playerId}`).toBeGreaterThanOrEqual(1);
    }
  }
}

const actorIdx = fc.integer({ min: 0, max: 7 });
const arbStatefulOp = fc.oneof(
  { weight: 4, arbitrary: fc.record({ kind: fc.constant('voteValid' as const), actorIdx, nodeId: fc.constantFrom('a1-r0-c0', 'a1-r1-c1', 'a1-r3-c0', 'a1-r8-c1'), nodeKind: fc.constantFrom('skirmish' as const, 'elite' as const, 'shop' as const, 'campfire' as const, 'boss' as const), confirm: fc.boolean() }) },
  { weight: 2, arbitrary: fc.record({ kind: fc.constant('voteIllegalPhase' as const), actorIdx, badPhase: fc.constantFrom('victory' as const, 'defeat' as const, 'reward' as const, 'act_clear' as const, 'lobby' as const, 'map' as const) }) },
  { weight: 4, arbitrary: fc.record({ kind: fc.constant('startFight' as const), actorIdx, useMatchingNode: fc.boolean(), bossMaxHp: fc.integer({ min: 150, max: 1200 }), timerSec: fc.constantFrom(120, 300, 720, 880) }) },
  { weight: 5, arbitrary: fc.record({ kind: fc.constant('dealDamage' as const), actorIdx, amount: fc.integer({ min: 25, max: 600 }) }) },
  { weight: 5, arbitrary: fc.record({ kind: fc.constant('heartUpdate' as const), actorIdx, hearts: fc.integer({ min: 0, max: 6 }), maxHearts: fc.integer({ min: 1, max: 8 }) }) },
  { weight: 3, arbitrary: fc.record({ kind: fc.constant('timeDelta' as const), actorIdx, deltaSec: fc.constantFrom(-15, -5, 10, 30, 60) }) },
  { weight: 3, arbitrary: fc.record({ kind: fc.constant('syncBuild' as const), actorIdx, hearts: fc.integer({ min: 0, max: 8 }), maxHearts: fc.integer({ min: 1, max: 10 }) }) },
  { weight: 4, arbitrary: fc.record({ kind: fc.constant('phaseReady' as const), actorIdx, ready: fc.boolean(), nextPhase: fc.option(fc.constantFrom<CoopPhase>('map', 'fight', 'victory'), { nil: undefined }), act: fc.option(fc.integer({ min: 1, max: 2 }), { nil: undefined }) }) },
  { weight: 2, arbitrary: fc.record({ kind: fc.constant('setPhase' as const), actorIdx, phase: fc.constantFrom<CoopPhase>('map', 'shop', 'preview', 'victory', 'lobby') }) },
  { weight: 1, arbitrary: fc.record({ kind: fc.constant('disconnectReconnect' as const), actorIdx }) },
);

async function syncLaunch2P(
  fighters: [string, string], seed: number, nodeId: string, nodeKind: 'skirmish' | 'boss',
  foeName: string, bossMaxHp: number, timerSec?: number,
) {
  const { code, stub } = await createRoom();
  const p1 = await joinClient(code, 'p1', 'Host', { fighter: fighters[0] });
  const p2 = await joinClient(code, 'p2', 'Guest', { fighter: fighters[1] });
  await p1.syncSend({ type: 'UPDATE_LOBBY', ready: true });
  await p2.syncSend({ type: 'UPDATE_LOBBY', ready: true });
  await p1.syncSend({ type: 'START_CLIMB', seed });
  await p1.syncSend({ type: 'VOTE_NODE', nodeId, nodeKind, confirm: true });
  await p1.syncSend({ type: 'START_FIGHT', nodeId, foeName, bossMaxHp, ...(timerSec !== undefined ? { timerSec } : {}) });
  return { code, stub, p1, p2 };
}

describe('PBT 4.0 L2 — Real Miniflare SQLite CoopRoom Durable Object Soundness', () => {
  it('maintains every cage/heart/phase/timer/auth invariant across randomized 2P–8P multi-phase traces (incl. 8P full rooms)', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.constantFrom(2, 3, 4, 8), fc.integer({ min: 1, max: 99_999 }), fc.array(arbStatefulOp, { minLength: 10, maxLength: 16 }),
        async (partySize, seed, ops) => {
          const { code, stub } = await createRoom();
          const clients: JoinedWsClient[] = [];
          try {
            for (let i = 0; i < partySize; i++) {
              clients.push(await joinClient(code, `p${i}`, `Climber${i}`, { fighter: COOP_FIGHTER_NAMES[(seed + i) % COOP_FIGHTER_NAMES.length] }));
            }
            for (let i = 0; i < partySize; i++) {
              await clients[i].syncSend({ type: 'UPDATE_LOBBY', ready: true, ...(i === 0 ? { seed, ascension: seed % 5 } : {}) });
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
              const actorInfo = playerOf(prevSnap, actor.playerId)!;
              const ctx = `p=${partySize} step=${step} op=${op.kind}`;
              const activeBefore = prevSnap.phase === 'fight' && prevSnap.fight?.outcome === 'active';

              switch (op.kind) {
                case 'voteValid':
                  await actor.syncSend({ type: 'VOTE_NODE', nodeId: op.nodeId, nodeKind: op.nodeKind, confirm: op.confirm });
                  break;
                case 'voteIllegalPhase': {
                  const replies = await actor.syncSend({ type: 'VOTE_NODE', nodeId: 'a1-r0-c0', nextPhase: op.badPhase, confirm: true } as Record<string, unknown>);
                  if (prevSnap.phase === 'map') {
                    expect(replies.some(m => m.type === 'ERROR')).toBe(true);
                    await expectPhase(stub, 'map');
                  }
                  break;
                }
                case 'startFight': {
                  const nodeId = op.useMatchingNode ? (prevSnap.currentNodeId ?? 'a1-r0-c0') : 'mismatched-bogus-node';
                  const hostConnected = prevSnap.players.some(p => p.role === 'host' && p.connected);
                  const isLeader = actorInfo.role === 'host' || (!hostConnected && prevSnap.players.find(p => p.connected)?.playerId === actorInfo.playerId);
                  const replies = await actor.syncSend({ type: 'START_FIGHT', nodeId, foeName: 'Starlight Sentinel', bossMaxHp: op.bossMaxHp, timerSec: op.timerSec });
                  const isRunningSameNode = prevSnap.phase === 'fight' && prevSnap.fight?.outcome === 'active' && prevSnap.fight.nodeId === nodeId;
                  const isZombie =
                    (prevSnap.fight && prevSnap.fight.nodeId === nodeId && prevSnap.fight.outcome !== 'active') ||
                    ((prevSnap.phase === 'reward' || prevSnap.phase === 'defeat' || prevSnap.phase === 'victory') && prevSnap.currentNodeId === nodeId);
                  const allowed = (prevSnap.phase === 'preview' || prevSnap.phase === 'fight') && (prevSnap.currentNodeId === null || nodeId === prevSnap.currentNodeId);
                  if (!isRunningSameNode && !isZombie && !isLeader) {
                    expect(replies.some(m => m.type === 'ERROR' && m.code === 'NOT_HOST'), `${ctx}: non-leader START_FIGHT`).toBe(true);
                  } else if (!isRunningSameNode && !isZombie && !allowed) {
                    expect(replies.some(m => m.type === 'ERROR' && m.code === 'INVALID_PHASE'), `${ctx}: illegal START_FIGHT`).toBe(true);
                  }
                  break;
                }
                case 'dealDamage': {
                  const hpBefore = prevSnap.fight?.bossHp ?? 0;
                  await actor.syncSend({ type: 'DEAL_DAMAGE', amount: op.amount, combo: 1 });
                  if (activeBefore && actorInfo.caged) expect((await getSnap(stub))!.fight?.bossHp, `${ctx}: caged dealDamage`).toBe(hpBefore);
                  break;
                }
                case 'heartUpdate':
                  await actor.syncSend({ type: 'PLAYER_HEART_UPDATE', hearts: op.hearts, maxHearts: op.maxHearts });
                  break;
                case 'timeDelta': {
                  const beforeRem = prevSnap.fight?.timerRemainingMs ?? 0;
                  await actor.syncSend({ type: 'TIME_DELTA', deltaSec: op.deltaSec });
                  const after = (await getSnap(stub))!;
                  if (activeBefore && !actorInfo.caged && op.deltaSec > 0 && after.fight?.outcome === 'active' && beforeRem > 610_000) {
                    expect(after.fight.timerRemainingMs ?? 0).toBeGreaterThan(605_000);
                  }
                  break;
                }
                case 'syncBuild':
                  await actor.syncSend({ type: 'SYNC_PLAYER_STATE', build: makePlayerBuild({ fighter: actorInfo.fighter, act: prevSnap.act, floor: prevSnap.floor, hearts: op.hearts, maxHearts: op.maxHearts }) });
                  break;
                case 'phaseReady':
                  await actor.syncSend({ type: 'PHASE_READY', ready: op.ready, ...(op.nextPhase ? { nextPhase: op.nextPhase } : {}), ...(op.act !== undefined ? { act: op.act } : {}) });
                  break;
                case 'setPhase': {
                  const hostConnected = prevSnap.players.some(p => p.role === 'host' && p.connected);
                  const isLeader = actorInfo.role === 'host' || (!hostConnected && prevSnap.players.find(p => p.connected)?.playerId === actorInfo.playerId);
                  const replies = await actor.syncSend({ type: 'SET_PHASE', phase: op.phase });
                  if (!isLeader) expect(replies.some(m => m.type === 'ERROR' && m.code === 'NOT_HOST'), `${ctx}: non-leader SET_PHASE`).toBe(true);
                  break;
                }
                case 'disconnectReconnect': {
                  const other = clients.find(c => c !== actor && c.connected);
                  if (other) {
                    const afterIdx = other.messages.length;
                    actor.close();
                    await other.waitType('PLAYER_PRESENCE', m => m.player.playerId === actor.playerId && m.event === 'disconnected', { afterIdx });
                    const duringDisconnect = (await getSnap(stub))!;
                    assertCoopRoomInvariants(duringDisconnect, prevSnap.seq, `${ctx}:disconnected`);
                    prevSnap = duringDisconnect;
                    const rejoined = await joinClient(code, `re_${actor.playerId}_${step}`, `Climber${idx}`, { sessionToken: actor.sessionToken });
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
            closeAll(...clients);
          }
        },
      ),
      { seed: 20260417, numRuns: 25 },
    );
  }, 15_000);

  it('enforces 900_000ms timer cap (positive TIME_DELTA never shrinks >600s clocks) & ignores caged TIME_DELTA and non-zero heart heals', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 650, max: 890 }), fc.integer({ min: 5, max: 60 }), fc.integer({ min: 1, max: 5 }),
        async (initialTimerSec, deltaSec, bogusHealHearts) => {
          const { stub, p1, p2 } = await syncLaunch2P(['Orange Tabby', 'Sly Fox'], 101, 'a1-r0-c0', 'skirmish', 'Chrono Titan', 1000, initialTimerSec);
          try {
            await p1.syncSend({ type: 'TIME_DELTA', deltaSec });
            const afterBoost = (await getSnap(stub))!;
            const expectedMin = Math.min(COOP_MAX_FIGHT_TIMER_MS, initialTimerSec * 1000 + deltaSec * 1000) - 5_000;
            expect(afterBoost.fight!.timerRemainingMs!).toBeGreaterThanOrEqual(expectedMin);
            expect(afterBoost.fight!.timerRemainingMs!).toBeLessThanOrEqual(COOP_MAX_FIGHT_TIMER_MS);

            await p2.syncSend({ type: 'PLAYER_HEART_UPDATE', hearts: 0, maxHearts: 5 });
            const cagedP2 = playerOf(await getSnap(stub), 'p2');
            expect(cagedP2?.caged).toBe(true);
            expect(cagedP2?.hearts).toBe(0);

            await p2.syncSend({ type: 'PLAYER_HEART_UPDATE', hearts: bogusHealHearts, maxHearts: 5 });
            const timeBefore = (await getSnap(stub))!.fight!.timerRemainingMs!;
            await p2.syncSend({ type: 'TIME_DELTA', deltaSec: -60 });
            const afterSpam = (await getSnap(stub))!;
            expect(playerOf(afterSpam, 'p2')?.caged).toBe(true);
            expect(playerOf(afterSpam, 'p2')?.hearts).toBe(0);
            expect(afterSpam.fight!.timerRemainingMs!).toBeGreaterThan(timeBefore - 5_000);
          } finally {
            closeAll(p1, p2);
          }
        },
      ),
      { seed: 20260418, numRuns: 10 },
    );
  }, 10_000);

  it('prevents Boss reward map softlock, revives caged climbers on fight->reward self-heal, handles last-uncaged disconnect, promotes lowest joined_order on expired host, and resets empty room cleanly', async () => {
    const r1 = await syncLaunch2P(['Orange Tabby', 'Corgi'], 777, 'a1-r8-c1', 'boss', 'Starfall Sovereign', 500);
    try {
      await r1.p2.syncSend({ type: 'PLAYER_HEART_UPDATE', hearts: 0, maxHearts: 5 });
      await inRoomDo(r1.stub, (_inst, state) => {
        const row = state.storage.sql.exec<{ fight_json: string }>(`SELECT fight_json FROM room_state WHERE id = 1`).toArray()[0];
        state.storage.sql.exec(`UPDATE room_state SET fight_json = ? WHERE id = 1`, JSON.stringify({ ...JSON.parse(row.fight_json), bossHp: 0, outcome: 'victory' }));
        state.storage.sql.exec(`UPDATE players SET phase_ready = 1 WHERE player_id = 'p2'`);
      });

      await r1.p1.syncSend({ type: 'PHASE_READY', ready: true, nextPhase: 'map', act: 1, floor: 9 });
      const healedSnap = (await getSnap(r1.stub))!;
      expect(healedSnap.phase).toBe('reward');
      expect(playerOf(healedSnap, 'p2')?.caged).toBe(false);
      expect(playerOf(healedSnap, 'p2')?.hearts).toBe(COOP_REVIVE_HEARTS);
      expect(healedSnap.phaseReady.p2).toBe(false);
      expect(healedSnap.phaseReady.p1).toBe(true);

      await r1.p2.syncSend({ type: 'PLAYER_HEART_UPDATE', hearts: 0, maxHearts: 5 });
      await r1.p2.syncSend({ type: 'SYNC_PLAYER_STATE', build: makePlayerBuild({ fighter: 'Corgi', floor: 9, hearts: 0, maxHearts: 9, coins: 200, weapons: ['twin-seed'], weaponLevels: { 'twin-seed': 3 } }) });
      expect(playerOf(await getSnap(r1.stub), 'p2')?.hearts).toBeGreaterThanOrEqual(1);

      await r1.p2.syncSend({ type: 'PHASE_READY', ready: true, nextPhase: 'map', act: 1, floor: 9 });
      const bossCleared = (await getSnap(r1.stub))!;
      expect(bossCleared.phase).toBe('victory');
      expect(bossCleared.fight).not.toBeNull();

      await r1.p1.syncSend({ type: 'SET_PHASE', phase: 'map', act: 2, floor: 10, currentNodeId: null });
      await r1.p1.syncSend({ type: 'VOTE_NODE', nodeId: 'a2-r8-c1', nodeKind: 'boss', confirm: true });
      await r1.p1.syncSend({ type: 'START_FIGHT', nodeId: 'a2-r8-c1', foeName: 'Endless Titan', bossMaxHp: 600 });
      await r1.p1.syncSend({ type: 'DEAL_DAMAGE', amount: 600, combo: 2 });
      await expectPhase(r1.stub, 'reward');
      await r1.p1.syncSend({ type: 'PHASE_READY', ready: true, nextPhase: 'map', act: 2, floor: 18 });
      await r1.p2.syncSend({ type: 'PHASE_READY', ready: true, nextPhase: 'map', act: 2, floor: 18 });
      const endlessAct3 = (await getSnap(r1.stub))!;
      expect(endlessAct3.phase).toBe('map');
      expect(endlessAct3.act).toBe(3);
      expect(endlessAct3.currentNodeId).toBeNull();
      expect(endlessAct3.fight).toBeNull();
    } finally {
      closeAll(r1.p1, r1.p2);
    }

    const r2 = await syncLaunch2P(['Orange Tabby', 'Sly Fox'], 222, 'a1-r0-c0', 'skirmish', 'Wild Goose', 400);
    try {
      await r2.p1.syncSend({ type: 'PLAYER_HEART_UPDATE', hearts: 0, maxHearts: 5 });
      expect(playerOf(await getSnap(r2.stub), 'p1')?.caged).toBe(true);
      // Disconnecting the last uncaged ally preserves the 60s reconnect grace window (no 0ms party wipe, #12)
      r2.p2.close();
      await r2.p1.waitType('PLAYER_PRESENCE', m => m.player.playerId === 'p2' && m.event === 'disconnected');
      await expectPhase(r2.stub, 'fight');
      // After grace expires and alarm fires, the fight resolves as defeat
      await backdatePlayer(r2.stub, 'p2', COOP_RECONNECT_GRACE_MS + 5_000, true);
      const defeatP = r2.p1.waitType('FIGHT_ENDED', m => m.outcome === 'defeat');
      await runDurableObjectAlarm(r2.stub);
      await defeatP;
      await expectPhase(r2.stub, 'defeat');
    } finally {
      closeAll(r2.p1, r2.p2);
    }

    const { code, stub } = await createRoom();
    const lobby: JoinedWsClient[] = [];
    let p9: JoinedWsClient | null = null;
    try {
      for (let i = 1; i <= 8; i++) lobby.push(await joinClient(code, `p${i}`, `Player${i}`));
      lobby[0].close();
      await lobby[1].waitType('PLAYER_PRESENCE', m => m.player.playerId === 'p1' && m.event === 'disconnected');
      await backdatePlayer(stub, 'p1', COOP_RECONNECT_GRACE_MS + 10_000, true);
      p9 = await joinClient(code, 'p9', 'Newcomer9');
      const snap = (await getSnap(stub))!;
      expect(snap.players).toHaveLength(8);
      expect(playerOf(snap, 'p1')).toBeUndefined();
      expect(playerOf(snap, 'p2')?.role).toBe('host');
      expect(playerOf(snap, 'p9')?.role).toBe('guest');
    } finally {
      closeAll(...lobby, p9);
    }
    await execRoomSql(stub, `DELETE FROM players`);
    expect((await stub.initRoom(code)).initialized).toBe(true);
    expectFreshLobbySnap(await getSnap(stub));
  }, 10_000);

  it('maintains every Summit Peak (mode: "lab") 2P–8P invariant: direct fight start, multi-floor Shop Ready-Up, weaponSlots sync, cages, stale-fight damage rejection & Peak Boss victory/Endless', async () => {
    const arbLabOp = fc.oneof(
      { weight: 5, arbitrary: fc.record({ kind: fc.constant('dealDamage' as const), actorIdx, amount: fc.integer({ min: 40, max: 500 }), staleFight: fc.boolean() }) },
      { weight: 3, arbitrary: fc.record({ kind: fc.constant('heartUpdate' as const), actorIdx, hearts: fc.integer({ min: 0, max: 8 }), maxHearts: fc.integer({ min: 2, max: 10 }) }) },
      { weight: 3, arbitrary: fc.record({ kind: fc.constant('timeDelta' as const), actorIdx, deltaSec: fc.constantFrom(-12, -9, 5, 15) }) },
      { weight: 3, arbitrary: fc.record({ kind: fc.constant('syncLabBuild' as const), actorIdx, hearts: fc.integer({ min: 0, max: 8 }), maxHearts: fc.integer({ min: 2, max: 10 }) }) },
      { weight: 5, arbitrary: fc.record({ kind: fc.constant('shopReadyAll' as const), actorIdx }) },
      { weight: 4, arbitrary: fc.record({ kind: fc.constant('startLabFloorFight' as const), bossMaxHp: fc.integer({ min: 200, max: 900 }), timerSec: fc.constantFrom(90, 120, 180) }) },
      { weight: 2, arbitrary: fc.record({ kind: fc.constant('disconnectReconnect' as const), actorIdx }) },
    );

    await fc.assert(
      fc.asyncProperty(
        fc.constantFrom(2, 3, 4, 8),
        fc.integer({ min: 1, max: 99_999 }),
        fc.array(arbLabOp, { minLength: 10, maxLength: 16 }),
        async (partySize, seed, ops) => {
          const { code, stub } = await createRoom({ mode: 'lab' });
          const clients: JoinedWsClient[] = [];
          try {
            for (let i = 0; i < partySize; i++) {
              clients.push(
                await joinClient(code, `lp${i}`, `LabClimber${i}`, {
                  fighter: COOP_FIGHTER_NAMES[(seed + i) % COOP_FIGHTER_NAMES.length],
                }),
              );
            }
            for (let i = 0; i < partySize; i++) {
              await clients[i].syncSend({
                type: 'UPDATE_LOBBY',
                ready: true,
                ...(i === 0 ? { seed, ascension: seed % 3 } : {}),
              });
            }
            await clients[0].syncSend({ type: 'START_CLIMB', seed });

            let prevSnap = (await getSnap(stub))!;
            // Summit Peak (mode: 'lab') launches straight into Floor 1 fight (no Spire map!)
            expect(prevSnap.mode).toBe('lab');
            expect(prevSnap.phase).toBe('fight');
            expect(prevSnap.floor).toBe(1);
            expect(prevSnap.currentNodeId).toBe('lab-f1');
            assertCoopRoomInvariants(prevSnap, 0, `lab-init(${partySize}P)`);

            // Host starts Floor 1 fight
            await clients[0].syncSend({
              type: 'START_FIGHT',
              fightId: `lab-f1-${seed}`,
              nodeId: 'lab-f1',
              foeName: 'Snooze Jar',
              bossMaxHp: 400,
              timerSec: 120,
            });
            prevSnap = (await getSnap(stub))!;
            expect(prevSnap.fight?.bossHp).toBe(400);

            for (let step = 0; step < ops.length; step++) {
              const op = ops[step];
              const idx = op.actorIdx !== undefined ? op.actorIdx % partySize : 0;
              const actor = clients[idx];
              if (!actor.connected) continue;
              const actorInfo = playerOf(prevSnap, actor.playerId)!;
              const ctx = `lab(p=${partySize} step=${step} op=${op.kind} f=${prevSnap.floor} ph=${prevSnap.phase})`;
              const activeBefore = prevSnap.phase === 'fight' && prevSnap.fight?.outcome === 'active';

              switch (op.kind) {
                case 'dealDamage': {
                  const hpBefore = prevSnap.fight?.bossHp ?? 0;
                  const waveIndex = op.staleFight ? 99 : prevSnap.fight?.waveIndex;
                  await actor.syncSend({ type: 'DEAL_DAMAGE', amount: op.amount, combo: 1, ...(waveIndex !== undefined ? { waveIndex } : {}) });
                  const after = (await getSnap(stub))!;
                  if (activeBefore && actorInfo.caged) {
                    expect(after.fight?.bossHp, `${ctx}: caged dealDamage ignored`).toBe(hpBefore);
                  }
                  if (activeBefore && op.staleFight && prevSnap.fight) {
                    expect(after.fight?.bossHp, `${ctx}: stale waveIndex damage ignored`).toBe(hpBefore);
                  }
                  break;
                }
                case 'heartUpdate':
                  await actor.syncSend({ type: 'PLAYER_HEART_UPDATE', hearts: op.hearts, maxHearts: op.maxHearts });
                  break;
                case 'timeDelta':
                  await actor.syncSend({ type: 'TIME_DELTA', deltaSec: op.deltaSec });
                  break;
                case 'syncLabBuild':
                  await actor.syncSend({
                    type: 'SYNC_PLAYER_STATE',
                    build: makePlayerBuild({
                      fighter: actorInfo.fighter,
                      act: 1,
                      floor: prevSnap.floor,
                      hearts: op.hearts,
                      maxHearts: op.maxHearts,
                      weapons: ['blast-powder', 'snowball'],
                    }),
                  });
                  break;
                case 'shopReadyAll': {
                  if (prevSnap.phase === 'shop') {
                    for (const c of clients) {
                      if (c.connected) {
                        await c.syncSend({ type: 'PHASE_READY', ready: true, nextPhase: 'fight' });
                      }
                    }
                    const afterShop = (await getSnap(stub))!;
                    if (clients.every(c => c.connected)) {
                      expect(afterShop.phase, `${ctx}: lab shop barrier transitions straight to fight`).toBe('fight');
                    }
                  }
                  break;
                }
                case 'startLabFloorFight': {
                  if (prevSnap.phase === 'fight' && !prevSnap.fight) {
                    const leader = clients.find(c => c.connected && playerOf(prevSnap, c.playerId)?.role === 'host') ?? clients.find(c => c.connected)!;
                    const nodeId = prevSnap.currentNodeId ?? `lab-f${prevSnap.floor}`;
                    await leader.syncSend({
                      type: 'START_FIGHT',
                      fightId: `lab-f${prevSnap.floor}-s${step}`,
                      nodeId,
                      foeName: prevSnap.floor === 6 ? 'Peak Boss' : `Floor ${prevSnap.floor} Foe`,
                      bossMaxHp: op.bossMaxHp,
                      timerSec: op.timerSec,
                    });
                  }
                  break;
                }
                case 'disconnectReconnect': {
                  const other = clients.find(c => c !== actor && c.connected);
                  if (other) {
                    const afterIdx = other.messages.length;
                    actor.close();
                    await other.waitType('PLAYER_PRESENCE', m => m.player.playerId === actor.playerId && m.event === 'disconnected', { afterIdx });
                    const duringDisc = (await getSnap(stub))!;
                    assertCoopRoomInvariants(duringDisc, prevSnap.seq, `${ctx}:disc`);
                    prevSnap = duringDisc;
                    const rejoined = await joinClient(code, `lab_re_${actor.playerId}_${step}`, `LabClimber${idx}`, { sessionToken: actor.sessionToken });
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
            closeAll(...clients);
          }
        },
      ),
      { seed: 20260429, numRuns: 16 },
    );
  }, 15_000);
});
