import { runDurableObjectAlarm } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import {
  COOP_MAX_PLAYERS, COOP_MAX_SINGLE_HIT_DAMAGE, COOP_RECONNECT_GRACE_MS, COOP_REVIVE_HEARTS,
  COOP_ROOM_MODES, isCoopRoomMode, parseClientMessage, parseServerMessage,
} from '../../../src/coop/protocol';
import {
  backdatePlayer, closeAll, connectClient, createRoom, expectPhase, getSnap, inRoomDo,
  joinClient, playerOf, sendAll, setupAdventureRoom, type JoinedWsClient,
} from './testHarness';

const strict = { strictParse: true };

describe('Adventure Mode 2–8P Co-Op Protocol & Room Creation', () => {
  it('validates new Adventure protocol constants, client messages, and server messages', () => {
    expect(COOP_ROOM_MODES).toEqual(['summit', 'adventure', 'lab']);
    expect(isCoopRoomMode('adventure')).toBe(true);
    expect(isCoopRoomMode('summit')).toBe(true);
    expect(isCoopRoomMode('lab')).toBe(true);
    expect(isCoopRoomMode('invalid')).toBe(false);
    expect(COOP_MAX_SINGLE_HIT_DAMAGE).toBe(1_000_000_000_000);
    for (const msg of [
      { type: 'JOIN', playerId: 'p1', name: 'Tabby', mode: 'adventure' },
      { type: 'SELECT_ADVENTURE_LEVEL', levelId: '2-10', openPreview: true },
      { type: 'PLAYER_MOVES_EXHAUSTED', movesUsed: 12 },
      { type: 'RETURN_TO_ADVENTURE_MAP' },
      { type: 'START_FIGHT', nodeId: '2-10', levelId: '2-10', foeName: 'Venom Hydra', bossMaxHp: 600, totalWaves: 3, waveMaxHps: [600, 900, 1200], waveFoeNames: ['Head I', 'Head II', 'Alpha Head'], moveLimit: 15, timerSec: 0 },
    ]) expect(parseClientMessage(msg)).toEqual(msg);
    expect(parseClientMessage({ type: 'SELECT_ADVENTURE_LEVEL', levelId: '' })).toBeNull();
    expect(parseServerMessage({ type: 'WAVE_ADVANCED', waveIndex: 1, totalWaves: 3, foeName: 'Head II', bossHp: 900, bossMaxHp: 900, seq: 10 })).toMatchObject({ type: 'WAVE_ADVANCED', waveIndex: 1, bossHp: 900 });
    expect(parseServerMessage({ type: 'PLAYER_MOVES_EXHAUSTED_SYNC', playerId: 'p1', movesExhaustedByPlayer: { p1: true }, seq: 11 })).toMatchObject({ type: 'PLAYER_MOVES_EXHAUSTED_SYNC', playerId: 'p1' });
    expect(parseServerMessage({ type: 'ADVENTURE_LEVEL_SELECTED', levelId: '1-4', phase: 'preview', seq: 12 })).toMatchObject({ type: 'ADVENTURE_LEVEL_SELECTED', levelId: '1-4', phase: 'preview' });
  });

  it('creates adventure rooms via POST /room and POST /rooms, while empty POST /room defaults to summit', async () => {
    const adv1 = await createRoom({ mode: 'adventure', path: '/room' });
    expect(adv1.mode).toBe('adventure');
    const snap1 = await getSnap(adv1.stub);
    expect(snap1?.mode).toBe('adventure');
    expect(snap1?.adventureLevelId).toBeNull();
    expect(snap1?.phase).toBe('lobby');
    const adv2 = await createRoom({ mode: 'adventure', path: '/rooms' });
    expect(adv2.mode).toBe('adventure');
    expect((await getSnap(adv2.stub))?.mode).toBe('adventure');
    const summit = await createRoom();
    expect(summit.mode).toBe('summit');
    expect((await getSnap(summit.stub))?.mode).toBe('summit');
    const host = await joinClient(summit.code, 'p1', 'Host', undefined, strict);
    host.send({ type: 'JOIN', playerId: 'p1', name: 'Host', mode: 'adventure' });
    await host.waitType('SNAPSHOT', m => m.snapshot.mode === 'adventure');
    closeAll(host);
  });
});

describe('Adventure Mode 2–8P Drop-In/Out, Host Migration & Mid-Fight Spectating', () => {
  it('allows up to 8P drop-in across map/preview/reward/defeat, reclaims slots on LEAVE_LOBBY & grace expiry, and migrates Host', async () => {
    const { code, stub, p1, p2 } = await setupAdventureRoom([['p1', 'HostTabby', 'Orange Tabby'], ['p2', 'Fox', 'Sly Fox']]);
    p1.send({ type: 'RETURN_TO_ADVENTURE_MAP' });
    await p2.waitType('PHASE_ADVANCED', m => m.toPhase === 'map');
    p2.send({ type: 'SELECT_ADVENTURE_LEVEL', levelId: '1-2' });
    await p2.waitType('ERROR', m => m.code === 'NOT_HOST');

    const clients: JoinedWsClient[] = [p1, p2];
    for (let i = 3; i <= 5; i++) {
      const c = await joinClient(code, `p${i}`, `Hero${i}`, undefined, strict);
      expect(c.initSnap.snapshot.phase).toBe('map');
      expect(c.initSnap.snapshot.players).toHaveLength(i);
      clients.push(c);
    }
    p1.send({ type: 'SELECT_ADVENTURE_LEVEL', levelId: '1-4', openPreview: true });
    await p2.waitType('ADVENTURE_LEVEL_SELECTED', m => m.levelId === '1-4' && m.phase === 'preview');
    for (let i = 6; i <= COOP_MAX_PLAYERS; i++) {
      const c = await joinClient(code, `p${i}`, `Hero${i}`, undefined, strict);
      expect(c.initSnap.snapshot.phase).toBe('preview');
      expect(c.initSnap.snapshot.adventureLevelId).toBe('1-4');
      expect(c.initSnap.snapshot.players).toHaveLength(i);
      clients.push(c);
    }
    const p9Rejected = await connectClient(code, 'p9', 'Overflow9', undefined, strict);
    expect((await p9Rejected.nextMessage('ERROR')).code).toBe('ROOM_FULL');
    p9Rejected.close();

    const hostLeaveStart = p2.messages.length;
    p1.send({ type: 'LEAVE_LOBBY' });
    await p2.waitType('PLAYER_PRESENCE', m => m.players.some(pl => pl.playerId === 'p2' && pl.role === 'host') && !m.players.some(pl => pl.playerId === 'p1'), { afterIdx: hostLeaveStart });
    p1.close();
    p2.send({ type: 'RETURN_TO_ADVENTURE_MAP' });
    await p2.waitType('PHASE_ADVANCED', m => m.toPhase === 'map');
    const p9 = await joinClient(code, 'p9', 'Hero9', undefined, strict);
    expect(p9.initSnap.snapshot.players).toHaveLength(8);
    expect(playerOf(p9.initSnap.snapshot, 'p9')?.role).toBe('guest');
    expect(playerOf(p9.initSnap.snapshot, 'p2')?.role).toBe('host');

    p2.close(1000, 'network_drop');
    await clients[2].waitType('PLAYER_PRESENCE', m => m.player.playerId === 'p2' && m.event === 'disconnected');
    await backdatePlayer(stub, 'p2', COOP_RECONNECT_GRACE_MS + 10_000, true);
    const p3MsgIdx = clients[2].messages.length;
    const p10 = await joinClient(code, 'p10', 'Hero10', undefined, strict);
    expect(p10.initSnap.snapshot.players).toHaveLength(8);
    expect(playerOf(p10.initSnap.snapshot, 'p2')).toBeUndefined();
    expect(playerOf(p10.initSnap.snapshot, 'p3')?.role).toBe('host');
    expect(playerOf(p10.initSnap.snapshot, 'p10')?.role).toBe('guest');
    await clients[2].waitType('PLAYER_PRESENCE', m => m.player.playerId === 'p3' && m.player.role === 'host', { afterIdx: p3MsgIdx });
    closeAll(...clients.slice(2), p9, p10);
  });

  it('marks mid-fight drop-in joiners as spectatingFight, isolates them from fight HP/caging, and activates them next fight', async () => {
    const { code, stub, p1, p2 } = await setupAdventureRoom(undefined, '1-5');
    p1.send({ type: 'START_FIGHT', fightId: 'adv-f1', nodeId: '1-5', levelId: '1-5', foeName: 'Bramble Boar', bossMaxHp: 400, timerSec: 120 });
    expect((await p2.waitType('FIGHT_STARTED', m => m.fight.fightId === 'adv-f1')).fight.activeFighterIds).toEqual(['p1', 'p2']);

    const p3 = await joinClient(code, 'p3', 'Penguin', { fighter: 'Emperor Penguin' }, strict);
    expect(p3.initSnap.snapshot.phase).toBe('fight');
    expect(p3.initSnap.snapshot.fight?.bossHp).toBe(400);
    expect(p3.initSnap.snapshot.fight?.activeFighterIds).toEqual(['p1', 'p2']);
    expect(playerOf(p3.initSnap.snapshot, 'p3')?.spectatingFight).toBe(true);
    expect(playerOf(p3.initSnap.snapshot, 'p1')?.spectatingFight).toBe(false);
    p3.send({ type: 'DEAL_DAMAGE', amount: 400 });
    p3.send({ type: 'PLAYER_HEART_UPDATE', hearts: 0, maxHearts: 5 });
    p1.send({ type: 'DEAL_DAMAGE', amount: 50, combo: 1 });
    await p2.waitType('BOSS_DAMAGED', m => m.bossHp === 350);
    const midSnap = await getSnap(stub);
    expect(midSnap?.fight?.bossHp).toBe(350);
    expect(playerOf(midSnap, 'p3')?.caged).toBe(false);

    p1.send({ type: 'PLAYER_HEART_UPDATE', hearts: 0, maxHearts: 5 });
    await p2.waitType('PLAYER_CAGED', m => m.playerId === 'p1');
    p2.send({ type: 'PLAYER_HEART_UPDATE', hearts: 0, maxHearts: 5 });
    await p3.waitType('FIGHT_ENDED', m => m.outcome === 'defeat' && m.reason === 'both_caged');
    expect(playerOf(await getSnap(stub), 'p3')?.spectatingFight).toBe(false);
    p1.send({ type: 'START_FIGHT', fightId: 'adv-f1-retry', nodeId: '1-5', levelId: '1-5', foeName: 'Bramble Boar', bossMaxHp: 600, timerSec: 120 });
    expect((await p3.waitType('FIGHT_STARTED', m => m.fight.fightId === 'adv-f1-retry')).fight.activeFighterIds).toEqual(['p1', 'p2', 'p3']);
    p3.send({ type: 'DEAL_DAMAGE', amount: 200, combo: 2 });
    await p1.waitType('BOSS_DAMAGED', m => m.fromPlayerId === 'p3' && m.bossHp === 400);
    closeAll(p1, p2, p3);
  });
});

describe('Adventure Mode Multi-Wave Bosses, Move-Limited Levels, 4D/5D Hits & Map Loop', () => {
  it('synchronizes a 3-Head Hydra multi-wave fight, preserves movesExhausted across waves, and revives caged allies on final wave KO', async () => {
    const { stub, p1, p2 } = await setupAdventureRoom([['p1', 'Tabby', 'Orange Tabby'], ['p2', 'Corgi', 'Corgi']], '2-10');
    p1.send({
      type: 'START_FIGHT', fightId: 'hydra-3w', nodeId: '2-10', levelId: '2-10', foeName: 'Venom Hydra — Head I',
      bossMaxHp: 600, totalWaves: 3, waveMaxHps: [600, 900, 1200],
      waveFoeNames: ['Venom Hydra — Head I', 'Venom Hydra — Head II', 'Venom Hydra — Alpha Head'], timerSec: 180,
    });
    await p2.waitType('FIGHT_STARTED', m => m.fight.totalWaves === 3);
    p1.send({ type: 'PARRY_REPORT', kind: 'windup_start', durationMs: 5000 });
    await p2.waitType('PARRY_SYNC', m => m.parryPhase === 'windup');
    p2.send({ type: 'PLAYER_MOVES_EXHAUSTED', movesUsed: 12 });
    await p1.waitType('PLAYER_MOVES_EXHAUSTED_SYNC', m => m.movesExhaustedByPlayer.p2 === true);

    p1.send({ type: 'DEAL_DAMAGE', amount: 650, combo: 4 });
    await p2.waitType('BOSS_DAMAGED', m => m.bossHp === 0 && m.lethal === false);
    await p2.waitType('WAVE_ADVANCED', m => m.waveIndex === 1 && m.totalWaves === 3 && m.foeName === 'Venom Hydra — Head II' && m.bossHp === 900 && m.bossMaxHp === 900);
    const snapW1 = await getSnap(stub);
    expect(snapW1?.phase).toBe('fight');
    expect(snapW1?.fight?.waveIndex).toBe(1);
    expect(snapW1?.fight?.bossHp).toBe(900);
    expect(snapW1?.fight?.bossMaxHp).toBe(900);
    expect(snapW1?.fight?.parryPhase).toBe('calm');
    expect(snapW1?.fight?.parryByPlayer).toEqual({});
    expect(snapW1?.fight?.movesExhaustedByPlayer).toEqual({ p2: true });

    p2.send({ type: 'PLAYER_HEART_UPDATE', hearts: 0, maxHearts: 5 });
    await p1.waitType('PLAYER_CAGED', m => m.playerId === 'p2');
    p1.send({ type: 'DEAL_DAMAGE', amount: 900, combo: 5 });
    await p2.waitType('WAVE_ADVANCED', m => m.waveIndex === 2 && m.foeName === 'Venom Hydra — Alpha Head' && m.bossHp === 1200 && m.bossMaxHp === 1200);
    p1.send({ type: 'DEAL_DAMAGE', amount: 1200, combo: 6 });
    await p2.waitType('BOSS_DAMAGED', m => m.bossHp === 0 && m.lethal === true);
    await p2.waitType('PLAYER_REVIVED', m => m.playerId === 'p2' && m.reason === 'fight_won' && m.hearts === COOP_REVIVE_HEARTS);
    await p1.waitType('FIGHT_ENDED', m => m.outcome === 'victory' && m.reason === 'boss_ko' && m.nextPhase === 'reward');
    p2.send({ type: 'START_FIGHT', fightId: 'hydra-3w-stale', nodeId: '2-10', foeName: 'Venom Hydra — Head I', bossMaxHp: 600 });
    await p2.waitType('SNAPSHOT', m => m.snapshot.phase === 'reward');
    await expectPhase(stub, 'reward');

    p1.send({ type: 'RETURN_TO_ADVENTURE_MAP' });
    await p2.waitType('PHASE_ADVANCED', m => m.fromPhase === 'reward' && m.toPhase === 'map');
    const mapSnap = await getSnap(stub);
    expect(mapSnap?.phase).toBe('map');
    expect(mapSnap?.fight).toBeNull();
    expect(mapSnap?.players.every(p => !p.caged && !p.phaseReady && !p.spectatingFight)).toBe(true);
    closeAll(p1, p2);
  });

  it('handles untimed World 1 move-limited levels (PLAYER_MOVES_EXHAUSTED, mixed cage+exhausted, and spectator exclusion)', async () => {
    const { code, stub, p1, p2 } = await setupAdventureRoom(undefined, '1-3');
    const launchSlime = (fightId: string, bossMaxHp: number) =>
      p1.send({ type: 'START_FIGHT', fightId, nodeId: '1-3', levelId: '1-3', foeName: 'Meadow Slime', bossMaxHp, moveLimit: 10 });
    launchSlime('w1-moves-1', 300);
    expect((await p2.waitType('FIGHT_STARTED', m => m.fight.moveLimit === 10)).fight.timerSec).toBe(0);
    p1.send({ type: 'FIGHT_TIMEOUT' });
    await p1.waitType('SNAPSHOT', m => m.snapshot.phase === 'fight');
    await expectPhase(stub, 'fight');

    const p3 = await joinClient(code, 'p3', 'Panda', { fighter: 'Panda' }, strict);
    expect(playerOf(p3.initSnap.snapshot, 'p3')?.spectatingFight).toBe(true);
    p1.send({ type: 'PLAYER_MOVES_EXHAUSTED', movesUsed: 10 });
    await p2.waitType('PLAYER_MOVES_EXHAUSTED_SYNC', m => m.playerId === 'p1' && m.movesExhaustedByPlayer.p1 === true);
    await expectPhase(stub, 'fight');
    p2.send({ type: 'PLAYER_MOVES_EXHAUSTED', movesUsed: 10 });
    await p1.waitType('FIGHT_ENDED', m => m.outcome === 'defeat' && m.reason === 'out_of_moves' && m.nextPhase === 'defeat');
    expect((await getSnap(stub))?.fight?.defeatReason).toBe('out_of_moves');

    launchSlime('w1-moves-2', 450);
    await p3.waitType('FIGHT_STARTED', m => m.fight.fightId === 'w1-moves-2');
    sendAll([p1, p3], { type: 'PLAYER_MOVES_EXHAUSTED', movesUsed: 10 });
    await p2.waitType('PLAYER_MOVES_EXHAUSTED_SYNC', m => m.movesExhaustedByPlayer.p1 === true && m.movesExhaustedByPlayer.p3 === true);
    p2.send({ type: 'PLAYER_HEART_UPDATE', hearts: 0, maxHearts: 5 });
    await p1.waitType('FIGHT_ENDED', m => m.outcome === 'defeat' && m.reason === 'out_of_moves' && m.fight.fightId === 'w1-moves-2');
    closeAll(p1, p2, p3);
  });

  it('supports massive 4D/5D single hits up to 1e12 without truncation and clamps above 1e12', async () => {
    const { stub, p1, p2 } = await setupAdventureRoom([['p1', 'Tabby', 'Orange Tabby'], ['p2', 'Tiger', 'Ember Tiger']]);
    p1.send({ type: 'SELECT_ADVENTURE_LEVEL', levelId: '5-10', openPreview: false });
    await p2.waitType('ADVENTURE_LEVEL_SELECTED', m => m.levelId === '5-10' && m.phase === 'map');
    const bossMaxHp = 5_000_000_000_000;
    const hugeHit = 420_000_000_000;
    p1.send({ type: 'START_FIGHT', fightId: '5d-boss', nodeId: '5-10', levelId: '5-10', foeName: 'Hyperdimensional Leviathan', bossMaxHp, timerSec: 240 });
    await p2.waitType('FIGHT_STARTED', m => m.fight.bossMaxHp === bossMaxHp);
    p1.send({ type: 'DEAL_DAMAGE', amount: hugeHit, combo: 8, isRainbow: true });
    await p2.waitType('BOSS_DAMAGED', m => m.amount === hugeHit && m.bossHp === bossMaxHp - hugeHit);
    p2.send({ type: 'DEAL_DAMAGE', amount: 2_500_000_000_000 });
    await p1.waitType('BOSS_DAMAGED', m => m.amount === COOP_MAX_SINGLE_HIT_DAMAGE && m.bossHp === bossMaxHp - hugeHit - COOP_MAX_SINGLE_HIT_DAMAGE);
    for (let i = 0; i < 4; i++) p1.send({ type: 'DEAL_DAMAGE', amount: COOP_MAX_SINGLE_HIT_DAMAGE });
    await p2.waitType('FIGHT_ENDED', m => m.outcome === 'victory');
    await expectPhase(stub, 'reward');
    p1.send({ type: 'START_FIGHT', fightId: '5d-boss-retry', nodeId: '5-10', levelId: '5-10', foeName: 'Hyperdimensional Leviathan', bossMaxHp: 1_000_000, timerSec: 240 });
    await p2.waitType('FIGHT_STARTED', m => m.fight.fightId === '5d-boss-retry');
    expect((await getSnap(stub))?.fight?.bossHp).toBe(1_000_000);
    closeAll(p1, p2);
  });

  it('does not hijack Adventure boss level reward PHASE_READY into Summit victory', async () => {
    const { stub, p1, p2 } = await setupAdventureRoom(undefined, '1-boss');
    p1.send({ type: 'START_FIGHT', fightId: 'adv-w1-boss', nodeId: '1-boss', levelId: '1-boss', foeName: 'Meadow Sovereign', bossMaxHp: 500, timerSec: 180 });
    await p2.waitType('FIGHT_STARTED');
    p1.send({ type: 'DEAL_DAMAGE', amount: 500 });
    await p2.waitType('FIGHT_ENDED', m => m.outcome === 'victory');
    sendAll([p1, p2], { type: 'PHASE_READY', ready: true, nextPhase: 'map' });
    await p1.waitType('PHASE_ADVANCED', m => m.fromPhase === 'reward' && m.toPhase === 'map');
    await expectPhase(stub, 'map');
    closeAll(p1, p2);
  });

  it('ends 2P Adventure Co-Op automatically in BOTH orders (out-of-moves -> out-of-hearts AND out-of-hearts -> out-of-moves) and resolves unified 60s disconnect grace via DO alarm', async () => {
    const { code, stub, p1, p2 } = await setupAdventureRoom([['p1', 'Nathan', 'Sly Fox'], ['p2', 'Mom', 'Orange Tabby']], '1-4');
    const launchGecko = (fightId: string, bossMaxHp: number) =>
      p1.send({ type: 'START_FIGHT', fightId, nodeId: '1-4', levelId: '1-4', foeName: 'Sunny Gecko', bossMaxHp, moveLimit: 11 });

    launchGecko('repro-moves-then-hearts', 3300);
    await p2.waitType('FIGHT_STARTED', m => m.fight.fightId === 'repro-moves-then-hearts');
    p1.send({ type: 'PLAYER_MOVES_EXHAUSTED', movesUsed: 11 });
    await p2.waitType('PLAYER_MOVES_EXHAUSTED_SYNC', m => m.movesExhaustedByPlayer.p1 === true);
    await expectPhase(stub, 'fight');
    p2.send({ type: 'PLAYER_HEART_UPDATE', hearts: 0, maxHearts: 3 });
    await p1.waitType('FIGHT_ENDED', m => m.outcome === 'defeat' && m.reason === 'out_of_moves' && m.fight.fightId === 'repro-moves-then-hearts');
    await expectPhase(stub, 'defeat');

    launchGecko('repro-hearts-then-moves', 3300);
    await p2.waitType('FIGHT_STARTED', m => m.fight.fightId === 'repro-hearts-then-moves');
    p2.send({ type: 'PLAYER_HEART_UPDATE', hearts: 0, maxHearts: 3 });
    await p1.waitType('PLAYER_CAGED', m => m.playerId === 'p2');
    await expectPhase(stub, 'fight');
    p1.send({ type: 'PLAYER_MOVES_EXHAUSTED', movesUsed: 11 });
    await p2.waitType('FIGHT_ENDED', m => m.outcome === 'defeat' && m.reason === 'out_of_moves' && m.fight.fightId === 'repro-hearts-then-moves');
    await expectPhase(stub, 'defeat');

    const p3 = await joinClient(code, 'p3', 'Corgi', { fighter: 'Corgi' }, strict);
    launchGecko('repro-grace-alarm', 4950);
    await p3.waitType('FIGHT_STARTED', m => m.fight.fightId === 'repro-grace-alarm');
    p3.close();
    await p1.waitType('PLAYER_PRESENCE', m => m.player.playerId === 'p3' && m.event === 'disconnected');
    p1.send({ type: 'PLAYER_MOVES_EXHAUSTED', movesUsed: 11 });
    await p2.waitType('PLAYER_MOVES_EXHAUSTED_SYNC', m => m.movesExhaustedByPlayer.p1 === true);
    p2.send({ type: 'PLAYER_HEART_UPDATE', hearts: 0, maxHearts: 3 });
    await p1.waitType('PLAYER_CAGED', m => m.playerId === 'p2');
    await expectPhase(stub, 'fight');
    await inRoomDo(stub, async (_inst, state) => {
      expect(await state.storage.getAlarm()).not.toBeNull();
      // At 20s (< 60s unified grace window), party must NOT wipe yet
      state.storage.sql.exec(`UPDATE players SET last_seen_at = ? WHERE player_id = 'p3'`, Date.now() - 20_000);
    });
    await runDurableObjectAlarm(stub);
    await expectPhase(stub, 'fight');
    await inRoomDo(stub, async (_inst, state) => {
      state.storage.sql.exec(`UPDATE players SET last_seen_at = ? WHERE player_id = 'p3'`, Date.now() - (COOP_RECONNECT_GRACE_MS + 5_000));
    });
    await runDurableObjectAlarm(stub);
    await p1.waitType('FIGHT_ENDED', m => m.outcome === 'defeat' && m.reason === 'out_of_moves' && m.fight.fightId === 'repro-grace-alarm');
    await expectPhase(stub, 'defeat');
    closeAll(p1, p2);
  });

  it('handles Guest LEAVE_FIGHT mid-battle by moving them to spectatingFight and rescaling remaining boss HP (#63)', async () => {
    const { stub, p1, p2 } = await setupAdventureRoom([['p1', 'Host', 'Orange Tabby'], ['p2', 'Guest', 'Sly Fox']], '1-5');
    p1.send({ type: 'START_FIGHT', fightId: 'f-leave-1', nodeId: '1-5', levelId: '1-5', foeName: 'Boulder Beetle', bossMaxHp: 600, waveMaxHps: [600, 800], totalWaves: 2, timerSec: 90 });
    await p2.waitType('FIGHT_STARTED', m => m.fight.fightId === 'f-leave-1');
    p1.send({ type: 'DEAL_DAMAGE', amount: 200, waveIndex: 0 });
    await p2.waitType('BOSS_DAMAGED', m => m.bossHp === 400);

    // Guest quits mid-fight without leaving the party room
    p2.send({ type: 'LEAVE_FIGHT' });
    const rescaledSnap = await p1.waitType('SNAPSHOT', m => m.snapshot.players.find(p => p.playerId === 'p2')?.spectatingFight === true);
    expect(rescaledSnap.snapshot.players).toHaveLength(2);
    expect(rescaledSnap.snapshot.fight?.bossMaxHp).toBe(300);
    expect(rescaledSnap.snapshot.fight?.bossHp).toBe(200);
    expect(rescaledSnap.snapshot.fight?.waveMaxHps).toEqual([300, 400]);
    expect(rescaledSnap.snapshot.fight?.activeFighterIds).toEqual(['p1']);
    await expectPhase(stub, 'fight');
    closeAll(p1, p2);
  });

  it('supports host-only KICK_PLAYER in lobby and mid-fight (rescaling active boss HP and ignoring spectators) with friendly errors', async () => {
    expect(parseClientMessage({ type: 'KICK_PLAYER', targetPlayerId: 'p2' })).toEqual({ type: 'KICK_PLAYER', targetPlayerId: 'p2' });
    expect(parseClientMessage({ type: 'KICK_PLAYER', targetPlayerId: '' })).toBeNull();

    const { code, stub, p1, p2 } = await setupAdventureRoom([['p1', 'HostTabby', 'Orange Tabby'], ['p2', 'Fox', 'Sly Fox']], '1-5');
    const p3 = await joinClient(code, 'p3', 'Corgi', { fighter: 'Corgi' }, strict);

    // Guest cannot kick Host
    p2.send({ type: 'KICK_PLAYER', targetPlayerId: 'p1' });
    const notHostErr = await p2.waitType('ERROR', m => m.code === 'NOT_HOST');
    expect(notHostErr.message).not.toMatch(/malformed|payload/i);

    // Host cannot kick self
    p1.send({ type: 'KICK_PLAYER', targetPlayerId: 'p1' });
    await p1.waitType('ERROR', m => m.code === 'INVALID_MESSAGE');

    // Malformed payload returns friendly error (no "Malformed" jargon)
    p1.ws.send('not-valid-json{{{');
    const badPayloadErr = await p1.waitType('ERROR', m => m.code === 'INVALID_MESSAGE' && /sync|party/i.test(m.message));
    expect(badPayloadErr.message).not.toMatch(/malformed|payload/i);

    // Start 3P fight at 600 HP (200 HP per player), deal 300 dmg -> 300/600 HP
    p1.send({ type: 'START_FIGHT', fightId: 'kick-rescale-f1', nodeId: '1-5', levelId: '1-5', foeName: 'Bramble Boar', bossMaxHp: 600, waveMaxHps: [600, 900], totalWaves: 2, timerSec: 120 });
    await p3.waitType('FIGHT_STARTED', m => m.fight.fightId === 'kick-rescale-f1');
    p1.send({ type: 'DEAL_DAMAGE', amount: 300, combo: 2 });
    await p2.waitType('BOSS_DAMAGED', m => m.bossHp === 300);

    // Mid-fight spectator joins and gets kicked — HP must NOT rescale for a spectator!
    const p4Spec = await joinClient(code, 'p4', 'SpecPanda', { fighter: 'Panda' }, strict);
    expect(playerOf(p4Spec.initSnap.snapshot, 'p4')?.spectatingFight).toBe(true);
    p1.send({ type: 'KICK_PLAYER', targetPlayerId: 'p4' });
    const specKickErr = await p4Spec.waitType('ERROR', m => m.code === 'KICKED_BY_HOST');
    expect(specKickErr.message).toMatch(/removed from the party/i);
    await p2.waitType('SNAPSHOT', m => !m.snapshot.players.some(p => p.playerId === 'p4'));
    expect((await getSnap(stub))?.fight?.bossMaxHp).toBe(600);
    expect((await getSnap(stub))?.fight?.bossHp).toBe(300);

    // Kick active participant p3 mid-fight: 3P -> 2P rescales 600/300 -> 400/200 and wave 2 900 -> 600
    const p1SnapIdx = p1.messages.length;
    p1.send({ type: 'KICK_PLAYER', targetPlayerId: 'p3' });
    const p3KickErr = await p3.waitType('ERROR', m => m.code === 'KICKED_BY_HOST');
    expect(p3KickErr.message).toMatch(/removed from the party/i);
    const rescaled = await p1.waitType('SNAPSHOT', m => m.snapshot.players.length === 2 && m.snapshot.fight?.bossMaxHp === 400, { afterIdx: p1SnapIdx });
    expect(rescaled.snapshot.fight?.bossHp).toBe(200);
    expect(rescaled.snapshot.fight?.waveMaxHps).toEqual([400, 600]);
    expect(rescaled.snapshot.fight?.activeFighterIds).toEqual(['p1', 'p2']);

    closeAll(p1, p2, p3, p4Spec);
  });
});
