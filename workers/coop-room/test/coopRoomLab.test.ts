import { describe, expect, it } from 'vitest';
import {
  COOP_CHRONO_CYCLE_MS, COOP_CHRONO_FAST_MS, COOP_LAB_MAX_HINTS, COOP_REVIVE_HEARTS,
  COOP_ROOM_MODES, computeCoopChronoState, computeCoopPartyRequiredTraits,
  computeCoopViceroyQuillBurst, isCoopRoomMode, parseClientMessage, parseServerMessage,
  scaleCoopPartyTimeDelta,
} from '../../../src/coop/protocol';
import {
  closeAll, connectClient, createRoom, expectPhase, getSnap, joinClient, joinParty,
  playerOf, sendAll, waitAll, type JoinedWsClient,
} from './testHarness';

const strict = { strictParse: true };

async function setupLabRoom(
  specs: Array<[string, string, string?]> = [['p1', 'Tabby', 'Orange Tabby'], ['p2', 'Fox', 'Sly Fox']],
) {
  const { code, mode, stub } = await createRoom({ mode: 'lab' });
  expect(mode).toBe('lab');
  const clients = await joinParty(code, specs, strict);
  const [p1, p2] = clients;
  return { code, stub, clients, p1, p2 };
}

async function readyAndStartLabClimb(clients: JoinedWsClient[], seed = 4242) {
  sendAll(clients, { type: 'UPDATE_LOBBY', ready: true });
  await clients[0].waitType(
    'SNAPSHOT',
    m => m.snapshot.players.length === clients.length && m.snapshot.players.every(p => p.ready),
  );
  clients[0].send({ type: 'START_CLIMB', seed });
  await waitAll(clients, 'PHASE_ADVANCED', m => m.fromPhase === 'lobby' && m.toPhase === 'fight' && m.floor === 1);
}

describe('Summit Peak (mode: lab) 2–8P Co-Op Protocol & Room Loop', () => {
  it('validates lab room mode, creates a lab room, and transitions lobby -> fight (floor 1, lab-f1) on START_CLIMB', async () => {
    expect(COOP_ROOM_MODES).toContain('lab');
    expect(isCoopRoomMode('lab')).toBe(true);
    expect(parseClientMessage({ type: 'JOIN', playerId: 'p1', name: 'Tabby', mode: 'lab' })).toEqual({
      type: 'JOIN', playerId: 'p1', name: 'Tabby', mode: 'lab',
    });

    const { stub, clients, p1, p2 } = await setupLabRoom();
    const lobbySnap = await getSnap(stub);
    expect(lobbySnap?.mode).toBe('lab');
    expect(lobbySnap?.phase).toBe('lobby');
    expect(lobbySnap?.floor).toBe(1);

    await readyAndStartLabClimb(clients, 7771);
    const fightSnap = await getSnap(stub);
    expect(fightSnap?.mode).toBe('lab');
    expect(fightSnap?.phase).toBe('fight');
    expect(fightSnap?.act).toBe(1);
    expect(fightSnap?.floor).toBe(1);
    expect(fightSnap?.currentNodeId).toBe('lab-f1');
    expect(fightSnap?.players.every(p => !p.phaseReady && !p.caged && p.hearts === p.maxHearts)).toBe(true);

    // Non-host cannot start a fight
    p2.send({ type: 'START_FIGHT', nodeId: 'lab-f1', foeName: 'Sneak Boss', bossMaxHp: 300, timerSec: 90 });
    await p2.waitType('ERROR', m => m.code === 'NOT_HOST');

    closeAll(p1, p2);
  });

  it('runs Floor 1 fight -> lethal KO -> Shop (floor 2) with caged revive, shop/combat gifts, Shop Ready-Up barrier, and preserved roguelite hearts', async () => {
    const { stub, clients, p1, p2 } = await setupLabRoom();
    await readyAndStartLabClimb(clients, 8080);

    // Floor 1 fight starts
    p1.send({ type: 'START_FIGHT', fightId: 'peak-f1', nodeId: 'lab-f1', foeName: 'Sparkling Hopper', bossMaxHp: 300, timerSec: 90 });
    await waitAll(clients, 'FIGHT_STARTED', m => m.fight.nodeId === 'lab-f1' && m.fight.bossMaxHp === 300);

    // Combat gifts work during lab fight; shop_gift is rejected during fight
    p1.send({ type: 'SEND_GIFT', kind: 'wild_card', targetPlayerId: 'p2', label: 'Wild drop!' });
    await p2.waitType('GIFT_RECEIVED', m => m.kind === 'wild_card' && m.toPlayerId === 'p2');
    p1.send({ type: 'SEND_GIFT', kind: 'shop_gift', shopGift: { giftType: 'weapon', weaponId: 'blast-powder', weaponLevel: 1 } });
    await p1.waitType('ERROR', m => m.code === 'INVALID_PHASE');

    // Both players deal damage; P1 drops to 3/5 hearts and P2 gets caged at 0 hearts before P1 lands the lethal blow
    p2.send({ type: 'DEAL_DAMAGE', amount: 100, combo: 1 });
    await p1.waitType('BOSS_DAMAGED', m => m.fromPlayerId === 'p2' && m.bossHp === 200 && m.lethal === false);
    p1.send({ type: 'PLAYER_HEART_UPDATE', hearts: 3, maxHearts: 5 });
    p2.send({ type: 'PLAYER_HEART_UPDATE', hearts: 0, maxHearts: 5 });
    await p1.waitType('PLAYER_CAGED', m => m.playerId === 'p2');

    p1.send({ type: 'DEAL_DAMAGE', amount: 200, combo: 3 });

    await waitAll(clients, 'BOSS_DAMAGED', m => m.bossHp === 0 && m.lethal === true);
    await p2.waitType('PLAYER_REVIVED', m => m.playerId === 'p2' && m.hearts === COOP_REVIVE_HEARTS && m.reason === 'fight_won');
    await waitAll(clients, 'FIGHT_ENDED', m => m.outcome === 'victory' && m.nextPhase === 'shop');

    const shopSnap = await getSnap(stub);
    expect(shopSnap?.phase).toBe('shop');
    expect(shopSnap?.floor).toBe(2);
    expect(playerOf(shopSnap, 'p1')?.hearts).toBe(3);
    expect(playerOf(shopSnap, 'p2')?.caged).toBe(false);
    expect(playerOf(shopSnap, 'p2')?.hearts).toBe(COOP_REVIVE_HEARTS);
    expect(shopSnap?.players.every(p => !p.phaseReady)).toBe(true);

    // shop_gift is allowed in lab shop phase
    p1.send({ type: 'SEND_GIFT', kind: 'shop_gift', targetPlayerId: 'p2', shopGift: { giftType: 'weapon', weaponId: 'blast-powder', weaponLevel: 2 } });
    await p2.waitType('GIFT_RECEIVED', m => m.kind === 'shop_gift' && m.shopGift?.weaponId === 'blast-powder' && m.shopGift?.weaponLevel === 2);

    // Shop Ready-Up barrier: P1 ready -> still shop; P2 ready -> fight (floor 2)
    p1.send({ type: 'PHASE_READY', ready: true, nextPhase: 'fight' });
    await p2.waitType('PHASE_READY_UPDATED', m => m.phase === 'shop' && m.phaseReady.p1 === true && m.phaseReady.p2 === false);
    await expectPhase(stub, 'shop');

    p2.send({ type: 'PHASE_READY', ready: true, nextPhase: 'fight' });
    await waitAll(clients, 'PHASE_ADVANCED', m => m.fromPhase === 'shop' && m.toPhase === 'fight' && m.floor === 2);
    const f2PreSnap = await getSnap(stub);
    expect(f2PreSnap?.phase).toBe('fight');
    expect(f2PreSnap?.floor).toBe(2);
    expect(f2PreSnap?.currentNodeId).toBe('lab-f2');
    expect(f2PreSnap?.players.every(p => !p.phaseReady)).toBe(true);

    // Starting Floor 2 preserves roguelite hearts (3 and 1, not reset to max)
    p1.send({ type: 'START_FIGHT', fightId: 'peak-f2', nodeId: 'lab-f2', foeName: 'Prism Crab', bossMaxHp: 450, timerSec: 90 });
    await waitAll(clients, 'FIGHT_STARTED', m => m.fight.fightId === 'peak-f2' && m.fight.bossMaxHp === 450);
    const f2Snap = await getSnap(stub);
    expect(f2Snap?.floor).toBe(2);
    expect(playerOf(f2Snap, 'p1')?.hearts).toBe(3);
    expect(playerOf(f2Snap, 'p2')?.hearts).toBe(1);

    closeAll(p1, p2);
  });

  it('handles Floor 6 Peak Boss victory -> Endless Floor 7 SET_PHASE(shop) -> Floor 7 clear -> Shop (floor 8)', async () => {
    const { stub, clients, p1, p2 } = await setupLabRoom();
    await readyAndStartLabClimb(clients, 9090);

    // Launch Floor 6 Peak Boss (nodeId syncs room floor -> 6)
    p1.send({ type: 'START_FIGHT', fightId: 'peak-f6', nodeId: 'lab-f6', foeName: 'Summit Peak Overlord', bossMaxHp: 600, timerSec: 120 });
    await waitAll(clients, 'FIGHT_STARTED', m => m.fight.fightId === 'peak-f6');
    expect((await getSnap(stub))?.floor).toBe(6);

    // Deal lethal damage on Floor 6 -> victory (not shop)
    p1.send({ type: 'DEAL_DAMAGE', amount: 300, combo: 2 });
    p2.send({ type: 'DEAL_DAMAGE', amount: 300, combo: 2 });
    await waitAll(clients, 'FIGHT_ENDED', m => m.outcome === 'victory' && m.nextPhase === 'victory');
    const victorySnap = await getSnap(stub);
    expect(victorySnap?.phase).toBe('victory');
    expect(victorySnap?.floor).toBe(6);

    // Host continues into Endless Floor 7 via SET_PHASE('shop', { floor: 7 })
    p1.send({ type: 'SET_PHASE', phase: 'shop', floor: 7 });
    await waitAll(clients, 'PHASE_ADVANCED', m => m.fromPhase === 'victory' && m.toPhase === 'shop' && m.floor === 7);
    const f7ShopSnap = await getSnap(stub);
    expect(f7ShopSnap?.phase).toBe('shop');
    expect(f7ShopSnap?.floor).toBe(7);
    expect(f7ShopSnap?.fight).toBeNull();

    // Ready up in Shop -> fight (floor 7)
    sendAll(clients, { type: 'PHASE_READY', ready: true, nextPhase: 'fight' });
    await waitAll(clients, 'PHASE_ADVANCED', m => m.fromPhase === 'shop' && m.toPhase === 'fight' && m.floor === 7);

    // Start & clear Endless Floor 7 -> returns to 'shop' at floor 8!
    p1.send({ type: 'START_FIGHT', fightId: 'peak-f7', nodeId: 'lab-f7', foeName: 'Endless Sentinel', bossMaxHp: 800, timerSec: 120 });
    await waitAll(clients, 'FIGHT_STARTED', m => m.fight.fightId === 'peak-f7');
    p1.send({ type: 'DEAL_DAMAGE', amount: 500, combo: 4 });
    p2.send({ type: 'DEAL_DAMAGE', amount: 300, combo: 3 });
    await waitAll(clients, 'FIGHT_ENDED', m => m.outcome === 'victory' && m.nextPhase === 'shop');

    const f8ShopSnap = await getSnap(stub);
    expect(f8ShopSnap?.phase).toBe('shop');
    expect(f8ShopSnap?.floor).toBe(8);
    closeAll(p1, p2);
  });

  it('ends in defeat when all players are caged, blocks mid-run stranger joins, allows sessionToken reconnect, and supports leader force-advance in Shop', async () => {
    const { code, stub, clients, p1, p2 } = await setupLabRoom();
    await readyAndStartLabClimb(clients, 5151);

    // Mid-run stranger join rejected with INVALID_PHASE
    const intruder = await connectClient(code, 'p_intruder', 'Stranger', { fighter: 'Panda' }, strict);
    await intruder.waitType('ERROR', m => m.code === 'INVALID_PHASE');
    expect((await getSnap(stub))?.players).toHaveLength(2);
    intruder.close();

    // Start Floor 1 fight, disconnect P2, and verify sessionToken reconnect restores P2 cleanly
    p1.send({ type: 'START_FIGHT', fightId: 'peak-f1-defeat', nodeId: 'lab-f1', foeName: 'Spire Brute', bossMaxHp: 400, timerSec: 120 });
    await waitAll(clients, 'FIGHT_STARTED', m => m.fight.fightId === 'peak-f1-defeat');

    p2.close();
    await p1.waitType('PLAYER_PRESENCE', m => m.player.playerId === 'p2' && m.event === 'disconnected');
    const p2Rejoined = await joinClient(code, 'p2_new_tab', 'Fox', { fighter: 'Sly Fox', sessionToken: p2.sessionToken }, strict);
    expect(p2Rejoined.playerId).toBe('p2');
    expect(p2Rejoined.initSnap.snapshot.phase).toBe('fight');
    expect(p2Rejoined.initSnap.snapshot.fight?.bossHp).toBe(400);
    await p1.waitType('PLAYER_PRESENCE', m => m.player.playerId === 'p2' && m.event === 'reconnected');

    // Both players caged -> defeat
    p1.send({ type: 'PLAYER_HEART_UPDATE', hearts: 0, maxHearts: 5 });
    await p2Rejoined.waitType('PLAYER_CAGED', m => m.playerId === 'p1');
    p2Rejoined.send({ type: 'PLAYER_HEART_UPDATE', hearts: 0, maxHearts: 5 });
    await p1.waitType('FIGHT_ENDED', m => m.outcome === 'defeat' && m.reason === 'both_caged' && m.nextPhase === 'defeat');
    await expectPhase(stub, 'defeat');

    // Leader restarts a fight directly from defeat, wins -> Shop (floor 2)
    p1.send({ type: 'START_FIGHT', fightId: 'peak-f1-retry', nodeId: 'lab-f1', foeName: 'Spire Brute', bossMaxHp: 200, timerSec: 120 });
    await p2Rejoined.waitType('FIGHT_STARTED', m => m.fight.fightId === 'peak-f1-retry');
    p1.send({ type: 'DEAL_DAMAGE', amount: 200, combo: 2 });
    await p1.waitType('FIGHT_ENDED', m => m.outcome === 'victory' && m.nextPhase === 'shop');
    expect((await getSnap(stub))?.floor).toBe(2);

    // Guest disconnects in Shop -> leader force: true advances Shop -> fight
    p2Rejoined.close();
    await p1.waitType('PLAYER_PRESENCE', m => m.player.playerId === 'p2' && m.event === 'disconnected');
    p1.send({ type: 'PHASE_READY', ready: true, nextPhase: 'fight', force: true });
    await p1.waitType('PHASE_ADVANCED', m => m.fromPhase === 'shop' && m.toPhase === 'fight' && m.floor === 2);
    const forcedSnap = await getSnap(stub);
    expect(forcedSnap?.phase).toBe('fight');
    expect(forcedSnap?.floor).toBe(2);
    expect(forcedSnap?.currentNodeId).toBe('lab-f2');

    closeAll(p1, p2Rejoined);
  });

  it('rejects cross-mode room joins with a clear mode error and protects fresh rooms from code collision', async () => {
    const summitRoom = await createRoom({ mode: 'summit' });
    const advRoom = await createRoom({ mode: 'adventure' });
    const labRoom = await createRoom({ mode: 'lab' });

    // Fresh unoccupied room cannot be overwritten by a colliding initRoom call within the join window
    const collision = await labRoom.stub.initRoom(labRoom.code, 'summit');
    expect(collision.initialized).toBe(false);
    expect(collision.mode).toBe('lab');

    // Summit Peak client trying to join a Starfall Summit room gets a clear mode error without flipping room mode
    const wrongSummit = await connectClient(
      summitRoom.code,
      'p_guest_lab',
      'Tabby',
      { fighter: 'Orange Tabby', mode: 'lab', joinOnly: '1' },
      strict,
    );
    const summitErr = await wrongSummit.waitType('ERROR', m => m.code === 'INVALID_PHASE');
    expect(summitErr.message).toContain('Starfall Summit');
    expect((await getSnap(summitRoom.stub))?.mode).toBe('summit');
    wrongSummit.close();

    // Summit Peak client trying to join an Adventure Mode room gets a clear mode error
    const wrongAdv = await connectClient(
      advRoom.code,
      'p_guest_lab2',
      'Tabby',
      { fighter: 'Orange Tabby', mode: 'lab', joinOnly: '1' },
      strict,
    );
    const advErr = await wrongAdv.waitType('ERROR', m => m.code === 'INVALID_PHASE');
    expect(advErr.message).toContain('Adventure Mode');
    expect((await getSnap(advRoom.stub))?.mode).toBe('adventure');
    wrongAdv.close();
  });

  it('treats fresh Host double-tap START_CLIMB idempotently and supports full Victory/Defeat -> Lobby Rematch', async () => {
    const { stub, clients, p1, p2 } = await setupLabRoom([
      ['p1', 'Tabby Host', 'Orange Tabby'],
      ['p2', 'Tabby Guest', 'Orange Tabby'],
    ]);
    await readyAndStartLabClimb(clients, 3141);
    const firstSeed = (await getSnap(stub))?.seed;

    // Duplicate START_CLIMB from host right after launching returns SNAPSHOT cleanly (ZERO "already started" error!)
    p1.send({ type: 'START_CLIMB', seed: 9999 });
    const dupSnap = await p1.waitType('SNAPSHOT', m => m.snapshot.phase === 'fight' && m.snapshot.floor === 1);
    expect(dupSnap.snapshot.phase).toBe('fight');
    expect(p1.messages.some(m => m.type === 'ERROR')).toBe(false);

    // Run Floor 1 to Defeat (timeout or both caged)
    p1.send({ type: 'START_FIGHT', fightId: 'peak-rematch-f1', nodeId: 'lab-f1', foeName: 'Scout Bloop', bossMaxHp: 300, timerSec: 75 });
    await waitAll(clients, 'FIGHT_STARTED', m => m.fight.fightId === 'peak-rematch-f1');
    p1.send({ type: 'PLAYER_HEART_UPDATE', hearts: 0, maxHearts: 8 });
    p2.send({ type: 'PLAYER_HEART_UPDATE', hearts: 0, maxHearts: 8 });
    await waitAll(clients, 'FIGHT_ENDED', m => m.outcome === 'defeat' && m.nextPhase === 'defeat');

    // Host returns the whole party to Lobby for a clean Rematch!
    p1.send({ type: 'SET_PHASE', phase: 'lobby', act: 1, floor: 1, currentNodeId: null });
    await waitAll(clients, 'PHASE_ADVANCED', m => m.fromPhase === 'defeat' && m.toPhase === 'lobby' && m.floor === 1);
    const rematchLobby = await getSnap(stub);
    expect(rematchLobby?.phase).toBe('lobby');
    expect(rematchLobby?.floor).toBe(1);
    expect(rematchLobby?.fight).toBeNull();
    expect(rematchLobby?.seed).not.toBe(firstSeed);
    expect(rematchLobby?.players.every(p => !p.ready && !p.caged && p.hearts === p.maxHearts)).toBe(true);

    // Ready up again and start a fresh Rematch climb cleanly!
    p1.messages.length = 0;
    p2.messages.length = 0;
    await readyAndStartLabClimb(clients, 6282);
    expect((await getSnap(stub))?.phase).toBe('fight');
    expect((await getSnap(stub))?.floor).toBe(1);

    closeAll(p1, p2);
  });

  it('supports Master Plan v3 §8.3: weaponSlots[], 22s Chrono epoch, Viceroy Quill scaling, requiredTrait union, zero Hint leak & personal Lethal Trap cage (100% backward compatible)', async () => {
    // 1. Pure protocol math & backward-compatibility checks
    expect(computeCoopPartyRequiredTraits(['Emperor Penguin', 'Chill Capybara'])).toEqual(['color', 'shape']);
    expect(computeCoopPartyRequiredTraits(['Ember Tiger', 'Emperor Penguin', 'Orange Tabby'])).toEqual(['color']);
    expect(computeCoopPartyRequiredTraits(['Orange Tabby', 'Monkey'])).toEqual([]);

    expect(computeCoopChronoState(1000, 1000)).toEqual({
      cycleMs: COOP_CHRONO_CYCLE_MS, phase: 'fast', epochMs: 0, phaseRemainingMs: COOP_CHRONO_FAST_MS,
    });
    expect(computeCoopChronoState(1000, 15_500)).toEqual({
      cycleMs: COOP_CHRONO_CYCLE_MS, phase: 'freeze', epochMs: 14_500, phaseRemainingMs: 7_500,
    });
    expect(computeCoopChronoState(1000, 23_500)).toEqual({
      cycleMs: COOP_CHRONO_CYCLE_MS, phase: 'fast', epochMs: 500, phaseRemainingMs: 13_500,
    });

    expect(computeCoopViceroyQuillBurst(112_000, 1)).toBe(11_200);
    expect(computeCoopViceroyQuillBurst(224_000, 2)).toBe(11_200);
    expect(computeCoopViceroyQuillBurst(448_000, 4)).toBe(11_200);
    expect(scaleCoopPartyTimeDelta(3, 4)).toBe(0.8);
    expect(scaleCoopPartyTimeDelta(-12, 3)).toBe(-4);

    // Rejects unknown/hint gift kinds (zero Hint leak on wire)
    expect(parseClientMessage({ type: 'SEND_GIFT', kind: 'hint' })).toBeNull();

    // Older clients without weaponSlots/caged/cageReason still parse identically
    expect(parseClientMessage({ type: 'PLAYER_HEART_UPDATE', hearts: 4, maxHearts: 8 })).toEqual({
      type: 'PLAYER_HEART_UPDATE', hearts: 4, maxHearts: 8,
    });
    const legacyServerSnap = parseServerMessage({
      type: 'TIME_SYNC', timerRemainingMs: 50_000, timerSec: 90, serverNow: 1000, seq: 3,
    });
    expect(legacyServerSnap).not.toBeNull();

    // 2. Live DO test: Emperor Penguin ('color') + Chill Capybara ('shape') party union
    const { stub, clients, p1, p2 } = await setupLabRoom([
      ['p1', 'Pengu', 'Emperor Penguin'],
      ['p2', 'Capy', 'Chill Capybara'],
    ]);
    const lobbySnap = await getSnap(stub);
    expect(lobbySnap?.requiredTraits).toEqual(['color', 'shape']);

    await readyAndStartLabClimb(clients, 8383);
    p1.send({
      type: 'START_FIGHT',
      fightId: 'peak-v3-boss',
      nodeId: 'lab-f6',
      foeName: 'Chrono-Architect Zero',
      bossMaxHp: 100_000,
      timerSec: 120,
    });
    const [f1, f2] = await waitAll(clients, 'FIGHT_STARTED', m => m.fight.fightId === 'peak-v3-boss');
    expect(f1.fight.startedAt).toBe(f2.fight.startedAt);
    expect(f1.fight.chronoEpochMs).toBe(0);

    // TIME_DELTA broadcasts fightStartedAt & chronoEpochMs in lockstep with serverNow
    p1.send({ type: 'TIME_DELTA', deltaSec: 3 });
    const [ts1, ts2] = await waitAll(clients, 'TIME_SYNC', m => m.deltaSec === 3);
    expect(ts1.fightStartedAt).toBe(f1.fight.startedAt);
    expect(ts2.fightStartedAt).toBe(f1.fight.startedAt);
    expect(ts1.chronoEpochMs).toBe(computeCoopChronoState(f1.fight.startedAt, ts1.serverNow).epochMs);
    expect(ts2.chronoEpochMs).toBe(ts1.chronoEpochMs);

    // SYNC_PLAYER_STATE preserves duplicate weaponSlots[], evolvedBranches, >24 Relics, and clamps lab hints <= 5
    const manyRelics = Object.fromEntries(Array.from({ length: 32 }, (_, i) => [`relic-${i}`, (i % 3) + 1]));
    p1.send({
      type: 'SYNC_PLAYER_STATE',
      build: {
        fighter: 'Emperor Penguin',
        act: 1,
        floor: 6,
        hearts: 7,
        maxHearts: 8,
        coins: 120,
        startingHints: 15, // Must clamp to COOP_LAB_MAX_HINTS = 5 in lab mode!
        weapons: ['prismatic-ray', 'prismatic-ray', 'prism-compass'],
        weaponLevels: { 'prismatic-ray': 2, 'prism-compass': 2 },
        weaponSlots: [
          { uid: 'w-1', id: 'prismatic-ray', evolvedBranch: 'B' },
          { uid: 'w-2', id: 'prismatic-ray', evolvedBranch: 'B' },
          { uid: 'w-3', id: 'prism-compass', unionPartnerId: 'prism-compass', unionId: 'union:prism', unionName: 'Solar Sextant' },
        ],
        evolvedBranches: { 'prismatic-ray': 'B' },
        upgrades: manyRelics,
      },
    });
    p1.send({ type: 'REQUEST_SNAPSHOT' });
    const buildSnap = (await p1.waitType('SNAPSHOT', m => Boolean(playerOf(m.snapshot, 'p1')?.build?.weaponSlots))).snapshot;
    const p1Build = playerOf(buildSnap, 'p1')?.build;
    expect(p1Build?.weaponSlots).toHaveLength(3);
    expect(p1Build?.weaponSlots?.[0]).toEqual({ uid: 'w-1', id: 'prismatic-ray', evolvedBranch: 'B' });
    expect(p1Build?.weaponSlots?.[2]?.unionName).toBe('Solar Sextant');
    expect(p1Build?.evolvedBranches).toEqual({ 'prismatic-ray': 'B' });
    expect(Object.keys(p1Build?.upgrades ?? {})).toHaveLength(32);
    expect(p1Build?.startingHints).toBe(COOP_LAB_MAX_HINTS);

    // Wild-card gift relays cleanly without mutating hints
    p1.send({ type: 'SEND_GIFT', kind: 'wild_card', targetPlayerId: 'p2', label: 'Holo Wild-Color!' });
    await p2.waitType('GIFT_RECEIVED', m => m.kind === 'wild_card' && m.toPlayerId === 'p2');
    expect(playerOf(await getSnap(stub), 'p1')?.build?.startingHints).toBe(COOP_LAB_MAX_HINTS);

    // Personal Cage on Lethal Trap: P1 fails Lethal Trap with 7/8 ♥ -> ONLY P1 caged (ZERO party wipe!)
    p1.send({ type: 'PLAYER_HEART_UPDATE', hearts: 7, maxHearts: 8, caged: true, cageReason: 'lethal_trap' });
    const [cage1, cage2] = await waitAll(clients, 'PLAYER_CAGED', m => m.playerId === 'p1');
    expect(cage1.reason).toBe('lethal_trap');
    expect(cage2.reason).toBe('lethal_trap');
    const midSnap = await getSnap(stub);
    expect(midSnap?.phase).toBe('fight');
    expect(midSnap?.fight?.outcome).toBe('active');
    expect(playerOf(midSnap, 'p1')?.caged).toBe(true);
    expect(playerOf(midSnap, 'p1')?.hearts).toBe(0);
    expect(playerOf(midSnap, 'p2')?.caged).toBe(false);

    // Caged P1 cannot deal damage, while uncaged P2 lands scaled Viceroy Quill burst + finishing blow -> victory & P1 revived!
    p1.send({ type: 'DEAL_DAMAGE', amount: 50_000, combo: 2 });
    const quillBurst = computeCoopViceroyQuillBurst(100_000, 2);
    expect(quillBurst).toBe(5_000);
    p2.send({ type: 'DEAL_DAMAGE', amount: quillBurst, combo: 1 });
    await p1.waitType('BOSS_DAMAGED', m => m.fromPlayerId === 'p2' && m.bossHp === 95_000);
    p2.send({ type: 'DEAL_DAMAGE', amount: 95_000, combo: 2 });
    await p1.waitType('PLAYER_REVIVED', m => m.playerId === 'p1' && m.hearts === COOP_REVIVE_HEARTS && m.reason === 'fight_won');
    await waitAll(clients, 'FIGHT_ENDED', m => m.outcome === 'victory' && m.nextPhase === 'victory');

    closeAll(p1, p2);
  });

  it('syncs Summit Peak cleanse combat gift (+6s) authoritatively via TIME_SYNC and persists it across snapshots', async () => {
    const { stub, clients, p1, p2 } = await setupLabRoom();
    await readyAndStartLabClimb(clients, 4646);

    p1.send({
      type: 'START_FIGHT',
      fightId: 'peak-cleanse-sync',
      nodeId: 'lab-f1',
      foeName: 'Clock Warden',
      bossMaxHp: 400,
      timerSec: 60,
    });
    await waitAll(clients, 'FIGHT_STARTED', m => m.fight.fightId === 'peak-cleanse-sync');

    // Drain 10s so timer sits at ~50s, then send cleanse gift -> DO must broadcast TIME_SYNC (+6s -> ~56s) to all players!
    p1.send({ type: 'TIME_DELTA', deltaSec: -10 });
    const [beforeSync] = await waitAll(clients, 'TIME_SYNC', m => m.deltaSec === -10);
    expect(beforeSync.timerRemainingMs).toBeLessThanOrEqual(50_500);
    expect(beforeSync.timerRemainingMs).toBeGreaterThanOrEqual(45_000);

    p1.send({ type: 'SEND_GIFT', kind: 'cleanse', targetPlayerId: 'p2' });
    await p2.waitType('GIFT_RECEIVED', m => m.kind === 'cleanse' && m.toPlayerId === 'p2');
    const [ts1, ts2] = await waitAll(clients, 'TIME_SYNC', m => m.deltaSec === 6 && m.fromPlayerId === 'p1');
    expect(ts1.timerRemainingMs).toBe(ts2.timerRemainingMs);
    expect(ts1.timerRemainingMs).toBeGreaterThanOrEqual(beforeSync.timerRemainingMs + 4_500);
    expect(ts1.timerRemainingMs).toBeLessThanOrEqual(beforeSync.timerRemainingMs + 6_100);

    // Persisted in DO snapshot (won't be overwritten on next sync/reconnect!)
    const snapAfterCleanse = await getSnap(stub);
    expect(snapAfterCleanse?.fight?.timerRemainingMs).toBeGreaterThanOrEqual(beforeSync.timerRemainingMs + 4_000);

    // Sending cleanse again when timer would exceed initial 60s extends timerSec cleanly within cumulative cap
    p2.send({ type: 'SEND_GIFT', kind: 'cleanse', targetPlayerId: 'p1' });
    await p1.waitType('GIFT_RECEIVED', m => m.kind === 'cleanse' && m.toPlayerId === 'p1');
    const [ts3] = await waitAll(clients, 'TIME_SYNC', m => m.deltaSec === 6 && m.fromPlayerId === 'p2');
    expect(ts3.timerRemainingMs).toBeGreaterThan(60_000);
    expect(ts3.timerSec).toBeGreaterThanOrEqual(61);

    closeAll(p1, p2);
  });
});
