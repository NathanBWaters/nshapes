/** Climbing with friends: what is on screen, what it says, and what happens when the line drops. */
import fs from 'fs';
import path from 'path';
import React from 'react';
import { act, fireEvent, render, renderHook } from '@testing-library/react-native';
import { createCoopRoom } from '@/coop/client';
import { CoopCageOverlay } from '@/coop/components/CoopCageOverlay';
import { CoopDamageComparisonCard } from '@/coop/components/CoopDamageComparisonCard';
import { CoopTeamPage } from '@/coop/components/CoopTeamPage';
import { CoopTeamRow } from '@/coop/components/CoopTeamRow';
import { CoopHitLedger } from '@/coop/hitLedger';
import { loadMyName, saveMyName } from '@/coop/myName';
import type { CoopRoomSnapshot } from '@/coop/protocol';
import { COOP_JARGON, sayCoopError } from '@/coop/sayError';
import { findCoopComeback, labSeats } from '@/coop/seats';
import type { CoopAllyStatus } from '@/coop/types';
import { codeIn, LabTeamScreen, nameFriends } from '@/lab/LabTeamScreen';
import { LabTeamWait } from '@/lab/LabTeamWait';
import { loadSummitProgress } from '@/lab/progress';
import { useCoopLab, type UseCoopLabResult } from '@/lab/useCoopLab';
import { wrapSafeArea as wrap } from './testUtils/mockPresets';
import { collectText, expectIds, makeCoopFightSnapshot, makeCoopPlayer, makeCoopRoomSnapshot, makeJsonResponse, MockCoopClient, noop } from './testUtils/coopSpireTestHarness';

jest.mock('@react-native-async-storage/async-storage', () => require('./testUtils/mockPresets').mockAsyncStorage());
jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgProxy());
jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconText());
jest.mock('@/audio', () => require('./testUtils/mockPresets').mockAudioProxy());
jest.mock('@/components/fighters', () => require('./testUtils/mockPresets').mockFighterView());
jest.mock('@/components/enemies', () => require('./testUtils/mockPresets').mockEnemyView());

const me = makeCoopPlayer({ playerId: 'p1', role: 'host', name: 'Panda', fighter: 'Panda', ready: true, connected: true, hearts: 8, maxHearts: 8 });
const ana = makeCoopPlayer({ playerId: 'p2', role: 'guest', name: 'Ana', fighter: 'Sly Fox', ready: true, connected: true, hearts: 6, maxHearts: 8 });
const ben = makeCoopPlayer({ playerId: 'p3', role: 'guest', name: 'Ben', fighter: 'Corgi', ready: false, connected: true, hearts: 3, maxHearts: 8 });
const view = (p: ReturnType<typeof makeCoopPlayer>) => ({ ...p, phaseReady: false, combo: 0, rescueProgress: 0, rescueNeeded: 3 }) as never;
const inFight = (p: typeof ana, over: Partial<CoopAllyStatus> = {}): CoopAllyStatus =>
  ({ playerId: p.playerId, fighter: p.fighter as CoopAllyStatus['fighter'], name: p.name, hearts: p.hearts, maxHearts: p.maxHearts, caged: false, rescueProgress: 0, rescueNeeded: 3, connected: true, combo: 0, ...over });

describe('what it says', () => {
  const server = fs.readFileSync(path.join(__dirname, '../workers/coop-room/src/coopRoom.ts'), 'utf8');
  const sentences = [...server.matchAll(/(['`])([A-Z][a-z’']+ (?:(?!\1).){8,}?[.!?])\1/g)].map(m => m[2].replace(/\$\{[^}]*\}/g, 'ZZZ9'));

  it('turns every sentence of the server into one without technical words', () => {
    expect(sentences.length).toBeGreaterThan(30);
    const technical = sentences.map(s => [s, sayCoopError(s)]).filter(([, said]) => COOP_JARGON.test(said));
    expect(technical).toEqual([]);
  });

  it('tells apart what a player can do something about', () => {
    expect(sayCoopError('Room ZZZ9 not found. Double-check the 4-character code or create a new room.')).toBe('There is no team with this code. Ask your friend for a new one.');
    expect(sayCoopError('This Summit Peak Co-Op room is already full (max 8 players).')).toBe('This team is full. 8 friends can play together.');
    expect(sayCoopError('This Summit Peak Co-Op climb is already in progress. Rejoin from your original climber session.')).toMatch(/already started/);
    expect(sayCoopError('You were removed from this party by the host.')).toBe('You were taken off the team.');
  });

  it('names friends as people do', () => {
    expect([nameFriends([ana]), nameFriends([ana, ben]), nameFriends([ana, ben, me]), nameFriends([ana, ana, ana, ana, ana])])
      .toEqual(['Ana', 'Ana and Ben', 'Ana, Ben and Panda', '5 friends']);
  });

  it('finds the code in whatever was pasted', () => {
    expect([codeIn('k7np'), codeIn(' K7-NP '), codeIn('https://trioevo.com/?coop=K7NP')]).toEqual(['K7NP', 'K7NP', 'K7NP']);
  });

  it('keeps a name, and says what is wrong with one', () => {
    expect(saveMyName('A')).toBe('A name has 2 letters or more.');
    expect(loadMyName()).toBeUndefined();
    expect(saveMyName('  Ana ')).toBeNull();
    expect(loadMyName()).toBe('Ana');
    expect(saveMyName('')).toBeNull();
    expect(loadMyName()).toBeUndefined();
  });
});

describe('the team page before a climb', () => {
  const coopAs = (over: Partial<UseCoopLabResult>): UseCoopLabResult => ({
    roomCode: null, connectionState: 'idle', snapshot: null, isHost: false, localPlayer: null, allyPlayers: [], canStartClimb: false, startingClimb: false,
    errorMessage: null, comeback: null, notice: null, joinRoom: jest.fn(), createRoom: jest.fn(async () => undefined), leaveRoom: jest.fn(), setReady: jest.fn(), kickPlayer: jest.fn(), setName: jest.fn(), clearError: jest.fn(),
    ...over,
  }) as unknown as UseCoopLabResult;
  const team = (over: Partial<UseCoopLabResult>) => coopAs({ roomCode: 'K7NP', connectionState: 'connected', snapshot: makeCoopRoomSnapshot({ code: 'K7NP', mode: 'lab', phase: 'lobby', players: [me, ana] }), ...over });
  const show = (coop: UseCoopLabResult, over: Partial<React.ComponentProps<typeof LabTeamScreen>> = {}) => render(wrap(
    <LabTeamScreen coop={coop} fighter="Panda" onPick={noop} progress={loadSummitProgress()} difficulty="standard" onDifficulty={noop}
      onIn={noop} learns={false} onStart={noop} onExit={noop} topInset={0} bottomInset={0} {...over} />));

  it('offers one thing first: invite friends', () => {
    const coop = coopAs({});
    const s = show(coop);
    expect(collectText(s.toJSON())).toContain('You all fight the same foe, at the same time.');
    fireEvent.press(s.getByTestId('coop-create-btn'));
    expect(coop.createRoom).toHaveBeenCalledTimes(1);
  });

  it('joins with the fourth letter, without a button', () => {
    const coop = coopAs({});
    const s = show(coop);
    fireEvent.press(s.getByTestId('coop-have-code'));
    fireEvent.changeText(s.getByTestId('coop-code-input'), 'k7n');
    expect(coop.joinRoom).not.toHaveBeenCalled();
    fireEvent.changeText(s.getByTestId('coop-code-input'), 'k7np');
    expect(coop.joinRoom).toHaveBeenCalledWith('K7NP');
  });

  it('follows a friend\'s link once', () => {
    const coop = coopAs({});
    show(coop, { initialCode: 'k7np' });
    expect(coop.joinRoom).toHaveBeenCalledTimes(1);
    expect(coop.joinRoom).toHaveBeenCalledWith('K7NP');
  });

  it('asks nobody to be ready: a guest is in, and is told who starts', () => {
    const onIn = jest.fn();
    const guest = team({ localPlayer: view({ ...ana, ready: false }), allyPlayers: [view(me)] });
    const s = show(guest, { onIn });
    expect(onIn).toHaveBeenCalledTimes(1);
    expect(s.queryByTestId('coop-start-btn')).toBeNull();
    const text = collectText(s.toJSON());
    expect(text).toContain('You are in! Panda starts the climb.');
    expect(text).not.toMatch(/ready/i);
    expect(text).not.toMatch(COOP_JARGON);
  });

  it('shows a new player their friend before the rule', () => {
    const onIn = jest.fn();
    const s = show(team({ localPlayer: view({ ...ana, ready: false }), allyPlayers: [view(me)] }), { onIn, learns: true });
    expect(onIn).not.toHaveBeenCalled();
    fireEvent.press(s.getByTestId('coop-learn'));
    expect(onIn).toHaveBeenCalledTimes(1);
  });

  it('a newcomer with the same hero as a friend comes as somebody else, once', () => {
    const onPick = jest.fn();
    show(team({ localPlayer: view({ ...ana, fighter: 'Panda' }), allyPlayers: [view(me)] }), { onPick });
    expect(onPick.mock.calls).toEqual([['Orange Tabby']]);
    const own = jest.fn();
    show(team({ localPlayer: view({ ...ana, fighter: 'Panda' }), allyPlayers: [view(me)] }), { onPick: own, progress: { ...loadSummitProgress(), lastHero: 'Panda' } });
    expect(own).not.toHaveBeenCalled();
  });

  it('lets the leader start when everybody is in, and says who is not', () => {
    const onStart = jest.fn();
    const all = show(team({ isHost: true, localPlayer: view(me), allyPlayers: [view(ana)], canStartClimb: true }), { onStart });
    fireEvent.press(all.getByTestId('coop-start-btn'));
    expect(onStart).toHaveBeenCalledTimes(1);
    const not = show(team({ isHost: true, localPlayer: view(me), allyPlayers: [view(ana), view(ben)], canStartClimb: false }));
    expect(collectText(not.getByTestId('coop-start-btn'))).toContain('Ben');
  });
});

describe('friends in a fight', () => {
  const row = (over: Partial<React.ComponentProps<typeof CoopTeamRow>> = {}) => render(wrap(<CoopTeamRow friends={[inFight(ana), inFight(ben)]} room={200} size={60} onOpen={noop} live reduced {...over} />));

  it('stand beside you with their hearts, and one tap opens the rest', () => {
    const onOpen = jest.fn();
    const s = row({ onOpen });
    expectIds(s, ['coop-friend-p2', 'coop-friend-p3']);
    expect(collectText(s.getByTestId('coop-friend-p2'), { a11y: false })).toContain('6');
    fireEvent.press(s.getByTestId('coop-team-open'));
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(s.queryByTestId('coop-send-gift-btn')).toBeNull();
  });

  it('a gift is one button, and only when there is somebody to give it to', () => {
    const onGift = jest.fn();
    const s = row({ giftFor: 'Ana', onGift });
    fireEvent.press(s.getByTestId('coop-send-gift-btn'));
    expect(onGift).toHaveBeenCalledTimes(1);
  });

  it('says who is out and who is away', () => {
    const s = row({ friends: [inFight(ana, { caged: true, hearts: 0 }), inFight(ben, { connected: false })] });
    expect(collectText(s.getByTestId('coop-friend-p2'), { a11y: false })).toContain('Out');
    expect(collectText(s.getByTestId('coop-friend-p3'), { a11y: false })).toContain('Away');
  });

  it('out of hearts: the friends fight on, and you can cheer', () => {
    const onCheer = jest.fn();
    const s = render(wrap(<CoopCageOverlay visible friends="Ana" many={false} onCheer={onCheer} />));
    const text = collectText(s.toJSON());
    expect(text).toContain('Ana');
    expect(text).not.toMatch(/KO|knocked|caged/i);
    fireEvent.press(s.getByTestId('coop-cage-cheer-btn'));
    expect(onCheer).toHaveBeenCalledTimes(1);
    s.rerender(wrap(<CoopCageOverlay visible={false} friends="Ana" many={false} onCheer={onCheer} />));
  });

  it('the team page shows everybody; only the leader can take somebody off', () => {
    const onRemove = jest.fn();
    const page = (remove?: typeof onRemove) => render(wrap(<CoopTeamPage open onClose={noop} me={view(me)} friends={[view(ana), view(ben)]} code="K7NP" damage={{ p1: 120, p2: 300, p3: 0 }} onRemove={remove} />));
    const guest = page();
    expectIds(guest, ['coop-team-p1', 'coop-team-p2', 'coop-team-p3', 'coop-team-code']);
    expect(guest.queryByTestId('coop-remove-p2')).toBeNull();
    const host = page(onRemove);
    expect(host.queryByTestId('coop-remove-p1')).toBeNull();
    fireEvent.press(host.getByTestId('coop-remove-p2'));
    expect(onRemove).toHaveBeenCalledWith(expect.objectContaining({ playerId: 'p2' }));
  });

  it('who did how much, the strongest first', () => {
    const player = (playerId: string, name: string, totalDamage: number, isLocal = false) => ({ playerId, name, fighter: 'Panda' as const, isLocal, totalDamage, sets: 3, color: '#F5B800' });
    const s = render(wrap(<CoopDamageComparisonCard comparison={{ mode: 'fight', durationMs: 20_000, points: [], players: [player('p1', 'Panda', 120, true), player('p2', 'Ana', 300)] }} />));
    const text = collectText(s.toJSON(), { a11y: false });
    expect(text.indexOf('Ana')).toBeLessThan(text.indexOf('120'));
    expectIds(s, ['coop-damage-you', 'coop-damage-p2']);
  });
});

describe('after the Shop', () => {
  it('says who everybody waits for, and lets you shop on', () => {
    const onKeepShopping = jest.fn();
    const s = render(wrap(<LabTeamWait me={view(me)} friends={[{ ...(view(ana) as object), phaseReady: true } as never, view(ben)]} floor={2} onKeepShopping={onKeepShopping} onTeam={noop} onExit={noop} topInset={0} bottomInset={0} />));
    expect(collectText(s.getByTestId('coop-wait-line'))).toContain('Ben');
    expect(collectText(s.getByTestId('coop-wait-line'))).not.toContain('Ana');
    fireEvent.press(s.getByTestId('coop-keep-shopping'));
    expect(onKeepShopping).toHaveBeenCalledTimes(1);
  });
});

describe('a bad connection', () => {
  it('a hit is counted once, whatever happened to the line', () => {
    const l = new CoopHitLedger();
    l.start(0);
    [10, 20, 30].forEach(amount => l.land({ amount, combo: 1 }));
    l.arrived(10);
    expect([l.pending, l.unsent.map(h => h.amount)]).toEqual([50, [20, 30]]);
    l.settle(30);
    expect(l.unsent.map(h => h.amount)).toEqual([30]);
    l.settle(30);
    l.settle(12);
    expect(l.unsent.map(h => h.amount)).toEqual([30]);
    l.settle(60);
    expect([l.pending, l.unsent.length]).toEqual([0, 0]);
  });

  it('a new team is asked for again when the first try fails, and a clear no is not', async () => {
    const fetchImpl = jest.fn()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(makeJsonResponse({ error: 'busy' }, 503))
      .mockResolvedValueOnce(makeJsonResponse({ code: 'K7NP', wsPath: '/room/K7NP/ws' }));
    await expect(createCoopRoom({ serverUrl: 'http://127.0.0.1:8787', fetchImpl: fetchImpl as never, retryDelayMs: 1 })).resolves.toMatchObject({ code: 'K7NP' });
    expect(fetchImpl).toHaveBeenCalledTimes(3);
    const no = jest.fn().mockResolvedValue(makeJsonResponse({ error: 'no' }, 400));
    await expect(createCoopRoom({ serverUrl: 'http://127.0.0.1:8787', fetchImpl: no as never, retryDelayMs: 1 })).rejects.toBeTruthy();
    expect(no).toHaveBeenCalledTimes(1);
  });

  const climb = (fight: Parameters<typeof makeCoopFightSnapshot>[0], seq: number): CoopRoomSnapshot => makeCoopRoomSnapshot({
    code: 'K7NP', mode: 'lab', phase: 'fight', floor: 1, seq, players: [me, ana],
    fight: makeCoopFightSnapshot({ fightId: 'peak-K7NP-f1', nodeId: 'lab-f1', bossHp: 300, bossMaxHp: 300, timerSec: 75, timerRemainingMs: 75_000, ...fight }),
  });
  const join = (onTeamLost?: () => void) => {
    const client = new MockCoopClient({ playerId: 'p1', mode: 'lab' });
    const hook = renderHook(() => useCoopLab({ fighter: 'Panda', clientFactory: () => client, onTeamLost }));
    act(() => { hook.result.current.joinRoom('K7NP'); });
    act(() => { client.emitStatus('connected'); client.emitSnapshot(climb({}, 2)); });
    return { client, hook };
  };

  it('hits landed while the line was down are sent when it is back, and only those', () => {
    const { client, hook } = join();
    act(() => { hook.result.current.reportMatchDamage({ amount: 40, combo: 1 }); });
    expect(client.dealDamageCalls.map(h => h.amount)).toEqual([40]);
    act(() => {
      client.emitStatus('reconnecting');
      client.dealDamage.mockImplementation(() => false);
    });
    act(() => { hook.result.current.reportMatchDamage({ amount: 25, combo: 2 }); });
    client.dealDamageCalls.length = 0;
    client.dealDamage.mockImplementation(p => { client.dealDamageCalls.push(p); return true; });
    // The first hit had arrived before the line went down, the second one never did.
    const back = climb({ bossHp: 260, damageByPlayer: { p1: 40 } }, 9);
    act(() => {
      client.emitStatus('connected');
      client.snapshot = back;
      client.emitMessage({ type: 'SNAPSHOT', snapshot: back, yourPlayerId: 'p1', sessionToken: 'tok-1' });
      client.emitSnapshot(back);
    });
    expect(client.dealDamageCalls.map(h => h.amount)).toEqual([25]);
    hook.unmount();
  });

  it('a team that is gone ends the climb with a word about it, and offers no way back', () => {
    const onTeamLost = jest.fn();
    const { client, hook } = join(onTeamLost);
    expect(findCoopComeback()).toMatchObject({ code: 'K7NP' });
    act(() => { client.emitError({ code: 'ROOM_NOT_FOUND', message: 'This party room has closed. Create a new room to keep playing.' }); });
    expect(onTeamLost).toHaveBeenCalledTimes(1);
    expect(hook.result.current.roomCode).toBeNull();
    expect(hook.result.current.errorMessage).not.toMatch(COOP_JARGON);
    expect(findCoopComeback()).toBeNull();
    hook.unmount();
  });

  it('the seat is kept for a while after leaving a climb', () => {
    const { hook } = join();
    act(() => { hook.result.current.leaveRoom(); });
    expect(findCoopComeback()).toMatchObject({ code: 'K7NP', fighter: 'Panda' });
    expect(labSeats.newest(25 * 60_000, Date.now() + 26 * 60_000)).toBeNull();
    hook.unmount();
  });
});
