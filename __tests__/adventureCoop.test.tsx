/**
 * Adventure Mode 2–8P Co-Op — Progression, HP Scaling, Hook, Fight Sync, UI & URL Routing Suite.
 */
import React, { useRef, useState } from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import { getFinaleBossLevel, getLevel } from '@/adventure/data/levels';
import { applyLevelResult, createNewSave, getFrontierLevel, isLevelUnlocked, totalStars } from '@/adventure/progress';
import { createRun, runReducer } from '@/adventure/engine/run';
import { buildAdventureCoopShareUrl, parseShareUrlParams } from '@/adventure/dailySeed';
import type { CoopCombatSession, RunState } from '@/adventure/types';
import {
  ADVENTURE_COOP_SESSION_KEY_PREFIX, buildAdventureFightComparison, buildAdventureStartFightPayload,
  computeAdventureCoopStars, scaleAdventureLevelForCoop, useCoopAdventure,
  type AdventureCoopPlayerView, type UseCoopAdventureOptions, type UseCoopAdventureResult,
} from '@/adventure/hooks/useCoopAdventure';
import { CoopDamageComparisonCard } from '@/spire/components/CoopDamageComparisonCard';
import { useCoopFightSync } from '@/adventure/hooks/useCoopFightSync';
import { AdventureCoopModal } from '@/adventure/components/AdventureCoopModal';
import { AdventureCoopBanner } from '@/adventure/components/AdventureCoopBanner';
import { AdventureCoopPreviewBar } from '@/adventure/components/AdventureCoopPreviewBar';
import CoopAllyHud from '@/adventure/components/CoopAllyHud';
import CoopCageOverlay from '@/adventure/components/CoopCageOverlay';
import { createCoopSessionStorage } from '@/coop/useCoopRoomSession';
import { storage } from '@/utils/storage';
import type { CoopRoomSnapshot } from '@/coop/protocol';
import { copyToClipboard } from '@/utils/clipboard';
import { wrapSafeArea as wrap } from './testUtils/mockPresets';
import {
  expectIds, makeCoopCombatSession, makeCoopFightSnapshot, makeCoopPlayer,
  makeCoopRoomSnapshot, MockCoopClient, noop,
} from './testUtils/coopSpireTestHarness';

const mockCapturedAdventureProps = jest.fn();
const mockCapturedSpireProps = jest.fn();

jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgProxy());
jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconText());
jest.mock('@/audio', () => require('./testUtils/mockPresets').mockAudioProxy());
jest.mock('@/utils/haptics', () => ({ triggerHealHaptic: jest.fn(() => Promise.resolve()) }));
jest.mock('@/utils/clipboard', () => ({ copyToClipboard: jest.fn(() => Promise.resolve()) }));
jest.mock('@/components/fighters', () => require('./testUtils/mockPresets').mockFighterView());
jest.mock('@/utils/lazyRegistry', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  const stub = (fn?: (p: unknown) => void, testID?: string) =>
    Object.assign((props: unknown) => { fn?.(props); return ReactActual.createElement(View, testID ? { testID } : null); }, { preload: jest.fn() });
  return {
    LazyAdventureMode: stub(mockCapturedAdventureProps, 'mock-adventure-mode'),
    LazySpireMode: stub(mockCapturedSpireProps, 'mock-spire-mode'),
    LazySettingsSheet: stub(), LazyStyleStoreModal: stub(), LazyLeaderboardModal: stub(),
    LazySharedReplayLandingModal: stub(), deferredBundleLoader: () => Promise.resolve({}), preloadDeferredBundle: jest.fn(),
  };
});

const clearLevels = (ids: readonly string[], stars: number, coins = 0) =>
  ids.reduce((save, id) => applyLevelResult(save, getLevel(id), stars, coins).save, createNewSave());

const makeAdvPlayer = (over: Partial<AdventureCoopPlayerView> & { playerId: string }): AdventureCoopPlayerView => ({
  ...makeCoopPlayer(over), movesExhausted: false, spectatingFight: false, ...over,
});

const makeAdvSnapshot = (overrides: Partial<CoopRoomSnapshot> = {}): CoopRoomSnapshot =>
  makeCoopRoomSnapshot({
    code: 'ADV8', mode: 'adventure', adventureLevelId: null, floor: 1,
    players: [
      makeCoopPlayer({ playerId: 'p_host', role: 'host', name: 'Host', fighter: 'Orange Tabby' }),
      makeCoopPlayer({ playerId: 'p_guest', role: 'guest', name: 'Guest', fighter: 'Sly Fox' }),
    ],
    ...overrides,
  });

describe('Adventure Co-Op Shared Progression Guardrails', () => {
  it('Guest beating future-world 3-5 while at 1-3 banks stars, coins & unlocks immediately with zero sequence-breaking', () => {
    const guestSave = clearLevels(['1-1', '1-2'], 3, 25);
    expect(getFrontierLevel(guestSave).id).toBe('1-3');
    const [starsBefore, coinsBefore] = [totalStars(guestSave), guestSave.coins];

    const level35 = getLevel('3-5');
    const res = applyLevelResult(guestSave, level35, 2, 120);
    expect(res.save.stars['3-5']).toBe(2);
    expect(totalStars(res.save)).toBe(starsBefore + 2);
    expect(res.save.coins).toBeGreaterThan(coinsBefore + 120);
    expect(res.granted.length).toBeGreaterThanOrEqual(1);
    expect([isLevelUnlocked(res.save, level35), isLevelUnlocked(res.save, getLevel('3-6'))]).toEqual([false, false]);
    expect(getFrontierLevel(res.save).id).toBe('1-3');
  });

  it('Even when Guest has enough stars to clear World 3 star gate, beating 3-5 ahead of frontier NEVER unlocks 3-6 solo', () => {
    const guestSave = clearLevels(['1-1', '1-2', '1-3', '1-4', '1-5', '1-6', '1-7', '1-8', '1-9', '1-10', '2-1', '2-2', '2-3'], 10);
    expect(totalStars(guestSave)).toBeGreaterThanOrEqual(25);
    expect(getFrontierLevel(guestSave).id).toBe('2-4');

    const after = applyLevelResult(guestSave, getLevel('3-5'), 2, 50).save;
    expect(after.stars['3-5']).toBe(2);
    expect([isLevelUnlocked(after, getLevel('3-5')), isLevelUnlocked(after, getLevel('3-6'))]).toEqual([false, false]);
    expect(getFrontierLevel(after).id).toBe('2-4');
  });

  it('Guest clearing their frontier level naturally expands their solo map forward', () => {
    const guestSave = clearLevels(['1-1', '1-2'], 2, 10);
    expect(getFrontierLevel(guestSave).id).toBe('1-3');
    expect(isLevelUnlocked(guestSave, getLevel('1-4'))).toBe(false);

    const after = applyLevelResult(guestSave, getLevel('1-3'), 2, 30).save;
    expect(after.stars['1-3']).toBe(2);
    expect(isLevelUnlocked(after, getLevel('1-4'))).toBe(true);
    expect(getFrontierLevel(after).id).toBe('1-4');
  });

  it('Replaying an already-beaten level is strictly idempotent (zero duplicate stars or unlocks)', () => {
    const lvl = getLevel('1-4');
    const first = applyLevelResult(clearLevels(['1-1', '1-2', '1-3'], 3), lvl, 1, 40);
    expect(first.save.stars['1-4']).toBe(1);
    expect(first.granted.length).toBeGreaterThanOrEqual(1);
    const starsAfterFirst = totalStars(first.save);
    expect(first.starCoins).toBeGreaterThan(0);

    const replaySame = applyLevelResult(first.save, lvl, 1, 35);
    expect(replaySame).toMatchObject({ starCoins: 0, coinsBanked: 35, granted: [], unlocks: [] });
    expect([replaySame.save.stars['1-4'], totalStars(replaySame.save)]).toEqual([1, starsAfterFirst]);

    const replayLower = applyLevelResult(replaySame.save, lvl, 0, 10, undefined, { cleared: true });
    expect(replayLower.save.stars['1-4']).toBe(1);
    expect(replayLower.granted).toHaveLength(0);

    const improved = applyLevelResult(replayLower.save, lvl, 2, 50);
    expect([improved.save.stars['1-4'], totalStars(improved.save)]).toEqual([2, starsAfterFirst + 1]);
    expect(improved.starCoins).toBeGreaterThan(0);
  });

  it('COOP_FORCE_DEFEAT(out_of_moves) loses on defeat-objective campaign stages and awards 1★ only on legacy non-challenge move levels', () => {
    const save = createNewSave();
    const level13 = getLevel('1-3');
    const afterExhaust = runReducer(createRun(level13, save, { seed: 101, overrides: { isCoop: true } }), { type: 'COOP_FORCE_DEFEAT', reason: 'out_of_moves' });
    expect(afterExhaust).toMatchObject({ status: 'lost', endReason: 'survived' });
    expect(computeAdventureCoopStars(afterExhaust, level13, true)).toBe(0);
    expect(computeAdventureCoopStars({ ...afterExhaust, status: 'lost', caged: true, hearts: 0 }, level13, true)).toBe(0);

    const legacySurvivalLevel = { ...level13, id: 'custom-move-survival', mainObjective: undefined, challenges: undefined };
    const afterLegacy = runReducer(createRun(legacySurvivalLevel, save, { seed: 101, overrides: { isCoop: true } }), { type: 'COOP_FORCE_DEFEAT', reason: 'out_of_moves' });
    expect(afterLegacy).toMatchObject({ status: 'won', endReason: 'survived' });
    expect(computeAdventureCoopStars(afterLegacy, legacySurvivalLevel, true)).toBe(1);

    const level12 = getLevel('1-2');
    const exhaust12 = runReducer(createRun(level12, save, { seed: 102, overrides: { isCoop: true } }), { type: 'COOP_FORCE_DEFEAT', reason: 'out_of_moves' });
    expect(computeAdventureCoopStars(exhaust12, level12, true)).toBe(0);
  });
});

describe('Adventure Co-Op Strict Linear N× HP Scaling (2P..8P)', () => {
  it('scales single-wave and multi-wave (5-5 Hydra) foe HP strictly linearly from 2P to 8P without mutating LevelDef', () => {
    const hydra = getFinaleBossLevel('nebula-tri-hydra');
    const origHps = hydra.foes.map(f => f.hp);
    expect(origHps).toHaveLength(3);
    for (let partySize = 1; partySize <= 8; partySize++) {
      expect(scaleAdventureLevelForCoop(hydra, partySize).foes.map(f => f.hp)).toEqual(origHps.map(hp => hp * partySize));
    }
    expect(hydra.foes.map(f => f.hp)).toEqual(origHps);
  });

  it('builds authoritative START_FIGHT payloads for both untimed move-limited World 1 and multi-wave Hydra levels', () => {
    const level12 = getLevel('1-2');
    expect(buildAdventureStartFightPayload(level12, 'ADV8', 4)).toMatchObject({
      levelId: '1-2', timerSec: 0, moveLimit: level12.rules.moves,
      bossMaxHp: level12.foes[0].hp * 4, waveMaxHps: level12.foes.map(f => f.hp * 4),
    });

    const hydra = getFinaleBossLevel('nebula-tri-hydra');
    const hydraPayload = buildAdventureStartFightPayload(hydra, 'ADV8', 6);
    expect(hydraPayload).toMatchObject({ totalWaves: 3, waveMaxHps: hydra.foes.map(f => f.hp * 6) });
    expect(hydraPayload.timerSec).toBeGreaterThan(0);
    expect(hydraPayload.waveFoeNames).toHaveLength(3);
  });
});

describe('useCoopAdventure Hook Lifecycle (Create/Join/Preview/Fight/Spectate/Waves/Moves)', () => {
  let latest: UseCoopAdventureResult;
  let mockClient: MockCoopClient;

  const Harness: React.FC<Omit<UseCoopAdventureOptions, 'clientFactory'>> = opts => {
    latest = useCoopAdventure({
      ...opts,
      clientFactory: clientOpts => {
        mockClient = new MockCoopClient({
          ...clientOpts, playerId: clientOpts.playerId ?? 'p_host', sessionToken: 'tok-adv-1',
          defaultCode: 'ADV8', mode: 'adventure', initialStatus: 'connected',
        });
        return mockClient;
      },
    });
    return null;
  };

  beforeEach(() => {
    jest.clearAllMocks();
    if (typeof window !== 'undefined' && window.sessionStorage) window.sessionStorage.clear();
  });

  it('runs Host createRoom -> selectLevel -> Preview -> Fight -> WAVE_ADVANCED -> FIGHT_ENDED -> returnToMap -> leaveRoom', async () => {
    const [onHostSelectedLevel, onFightStarted, onReturnedToMap] = [jest.fn(), jest.fn(), jest.fn()];
    const hydra = getFinaleBossLevel('nebula-tri-hydra');
    const baseProps = { selectedFighter: 'Orange Tabby' as const, playerName: 'Host', onHostSelectedLevel, onFightStarted, onReturnedToMap };
    const { rerender } = render(<Harness {...baseProps} activeLevel={null} />);

    await act(async () => { await latest.createRoom(); });
    expect(latest).toMatchObject({ roomCode: 'ADV8', isCoop: true });

    act(() => {
      mockClient.emitStatus('connected');
      mockClient.emitSnapshot(makeAdvSnapshot({
        players: [
          makeCoopPlayer({ playerId: mockClient.playerId, role: 'host', name: 'Host', fighter: 'Orange Tabby' }),
          makeCoopPlayer({ playerId: 'p_2', name: 'Fox', fighter: 'Sly Fox', ready: true }),
          makeCoopPlayer({ playerId: 'p_3', name: 'Corgi', fighter: 'Corgi', ready: true }),
        ],
      }));
    });
    expect(latest).toMatchObject({ isHost: true, partySize: 3, hpMultiplier: 3, canStartFight: true });

    act(() => latest.selectLevel('5-5B', true));
    expect(mockClient.selectAdventureLevel).toHaveBeenCalledWith('5-5B', { openPreview: true });
    act(() => mockClient.emitMessage({ type: 'ADVENTURE_LEVEL_SELECTED', levelId: '5-5B', phase: 'preview', seq: 2 }));
    expect(onHostSelectedLevel).toHaveBeenCalledWith('5-5B', true);
    expect(latest.selectedLevelId).toBe('5-5B');

    act(() => latest.startFight(hydra));
    expect(mockClient.startFight).toHaveBeenCalledWith(expect.objectContaining({
      levelId: '5-5B', totalWaves: 3, waveMaxHps: hydra.foes.map(f => f.hp * 3),
    }));

    const fightSnap = makeCoopFightSnapshot({
      fightId: 'fight-hydra-3p', nodeId: '5-5B', levelId: '5-5B', foeName: 'Hydra Head I',
      bossHp: hydra.foes[0].hp * 3, bossMaxHp: hydra.foes[0].hp * 3, totalWaves: 3,
      waveMaxHps: hydra.foes.map(f => f.hp * 3), activeFighterIds: [mockClient.playerId, 'p_2', 'p_3'],
      startedAt: Date.now(), timerRemainingMs: 120_000,
    });
    rerender(<Harness {...baseProps} activeLevel={hydra} />);
    act(() => mockClient.emitMessage({ type: 'FIGHT_STARTED', fight: fightSnap, seq: 3 }));
    expect(onFightStarted).toHaveBeenCalledWith(fightSnap);
    expect(latest.combatSession?.state).toMatchObject({ waveIndex: 0, totalWaves: 3, sharedBossMaxHp: hydra.foes[0].hp * 3 });

    act(() => mockClient.emitMessage({
      type: 'WAVE_ADVANCED', waveIndex: 1, totalWaves: 3, foeName: 'Hydra Head II',
      bossHp: hydra.foes[1].hp * 3, bossMaxHp: hydra.foes[1].hp * 3, seq: 4,
    }));
    expect(latest.combatSession?.state).toMatchObject({ waveIndex: 1, sharedBossHp: hydra.foes[1].hp * 3, sharedBossMaxHp: hydra.foes[1].hp * 3 });

    act(() => mockClient.emitMessage({
      type: 'FIGHT_ENDED', outcome: 'victory', reason: 'boss_ko', nextPhase: 'reward', seq: 5,
      fight: {
        ...fightSnap, waveIndex: 2, bossHp: 0, outcome: 'victory', endedAt: Date.now() + 20_000,
        damageByPlayer: { [mockClient.playerId]: 5000, p_2: 3200, p_3: 2800 },
        setsByPlayer: { [mockClient.playerId]: 12, p_2: 9, p_3: 8 },
      },
    }));
    expect(latest.lastFightComparison?.players).toHaveLength(3);

    act(() => latest.returnToMap());
    expect(mockClient.returnToAdventureMap).toHaveBeenCalled();
    act(() => mockClient.emitMessage({ type: 'PHASE_ADVANCED', fromPhase: 'reward', toPhase: 'map', act: 1, floor: 1, seq: 6 }));
    expect(onReturnedToMap).toHaveBeenCalled();

    // #63: explicit leaveFight notification sends LEAVE_FIGHT to server
    act(() => { latest.leaveFight(); });
    expect(mockClient.leaveFight).toHaveBeenCalledTimes(1);

    act(() => latest.leaveRoom());
    expect(latest).toMatchObject({ isCoop: false, roomCode: null });
    if (typeof window !== 'undefined' && window.sessionStorage) {
      expect(window.sessionStorage.getItem(`${ADVENTURE_COOP_SESSION_KEY_PREFIX}ADV8`)).toBeNull();
    }
  });

  it('handles mid-fight drop-in spectating joiner without launching active fight until fight finishes', () => {
    const onFightStarted = jest.fn();
    render(<Harness initialCoopCode="J7NP" selectedFighter="Corgi" playerName="LateJoiner" activeLevel={getLevel('2-1')} onFightStarted={onFightStarted} />);
    expect(mockClient.connect).toHaveBeenCalledWith('J7NP', expect.objectContaining({ mode: 'adventure', joinOnly: true }));

    const activeFight = makeCoopFightSnapshot({
      fightId: 'mid-fight-1', nodeId: '2-1', levelId: '2-1', foeName: 'Foe',
      bossHp: 400, bossMaxHp: 800, activeFighterIds: ['p_host', 'p_guest'], timerSec: 90,
    });
    act(() => {
      mockClient.emitStatus('connected');
      mockClient.emitSnapshot(makeAdvSnapshot({
        code: 'J7NP', phase: 'fight', adventureLevelId: '2-1', fight: activeFight,
        players: [
          makeCoopPlayer({ playerId: 'p_leader', role: 'host', name: 'Host' }),
          makeCoopPlayer({ playerId: 'p_guest', name: 'Guest' }),
          makeCoopPlayer({ playerId: mockClient.playerId, name: 'LateJoiner', fighter: 'Corgi', spectatingFight: true }),
        ],
      }));
    });
    expect(latest.spectatingFight).toBe(true);
    expect(latest.combatSession).toBeUndefined();
    expect(onFightStarted).not.toHaveBeenCalled();

    act(() => mockClient.emitMessage({ type: 'FIGHT_ENDED', outcome: 'victory', reason: 'boss_ko', nextPhase: 'reward', fight: { ...activeFight, bossHp: 0, outcome: 'victory' }, seq: 9 }));
    expect(latest.spectatingFight).toBe(false);
  });

  it('tracks per-player move exhaustion on untimed World 1 levels', () => {
    render(<Harness initialCoopCode="MV7P" selectedFighter="Orange Tabby" playerName="Host" activeLevel={getLevel('1-2')} />);
    act(() => {
      mockClient.emitStatus('connected');
      mockClient.emitSnapshot(makeAdvSnapshot({
        code: 'MV7P', phase: 'fight', adventureLevelId: '1-2',
        fight: makeCoopFightSnapshot({
          fightId: 'w1-move-1', nodeId: '1-2', levelId: '1-2', foeName: 'Meadow Foe',
          bossHp: 120, bossMaxHp: 240, moveLimit: 8, movesExhaustedByPlayer: {},
          activeFighterIds: [mockClient.playerId, 'p_2'], timerSec: 0,
        }),
        players: [makeCoopPlayer({ playerId: mockClient.playerId, role: 'host', name: 'Host' }), makeCoopPlayer({ playerId: 'p_2', name: 'Ally' })],
      }));
    });
    expect(latest.localMovesExhausted).toBe(false);
    act(() => latest.combatSession?.callbacks.onMovesExhausted?.(8));
    expect(mockClient.reportMovesExhausted).toHaveBeenCalledWith(8);
    expect(latest.localMovesExhausted).toBe(true);
    expect(latest.combatSession?.state.localMovesExhausted).toBe(true);

    act(() => mockClient.emitMessage({ type: 'PLAYER_MOVES_EXHAUSTED_SYNC', playerId: 'p_2', movesExhaustedByPlayer: { [mockClient.playerId]: true, p_2: true }, seq: 4 }));
    expect(latest.movesExhaustedByPlayer).toEqual({ [mockClient.playerId]: true, p_2: true });
  });

  it('sends joinOnly=true on joinRoom, keeps roomCode unset until SNAPSHOT, and resets cleanly on ROOM_NOT_FOUND', () => {
    render(<Harness selectedFighter="Orange Tabby" playerName="Seeker" activeLevel={null} />);
    act(() => latest.joinRoom('zzzz'));
    expect(mockClient.connect).toHaveBeenCalledWith('ZZZZ', expect.objectContaining({ mode: 'adventure', joinOnly: true }));
    expect(latest).toMatchObject({ roomCode: null, isCoop: false });

    act(() => mockClient.emitError({ code: 'ROOM_NOT_FOUND', message: 'Room ZZZZ not found. Double-check the code or create a new room.' }));
    expect(latest).toMatchObject({
      roomCode: null,
      isCoop: false,
      connectionState: 'idle',
      errorMessage: 'Room ZZZZ not found. Double-check the code or create a new room.',
    });
    expect(mockClient.dispose).toHaveBeenCalled();
  });
});

describe('useCoopFightSync Multi-Wave & Move-Limit Extensions', () => {
  it('emits onMovesExhausted once when movesLeft reaches 0 and advances multi-wave Hydra atomically', () => {
    const hydra = scaleAdventureLevelForCoop(getFinaleBossLevel('nebula-tri-hydra'), 2);
    const initialRun = createRun(hydra, createNewSave(), { seed: 777, overrides: { isCoop: true } });
    const onMovesExhausted = jest.fn();

    let setSession!: React.Dispatch<React.SetStateAction<CoopCombatSession>>;
    let setRun!: React.Dispatch<React.SetStateAction<RunState>>;
    let latestRun!: RunState;
    const SyncHarness: React.FC = () => {
      const [run, setR] = useState<RunState>(initialRun);
      const runRef = useRef(run); runRef.current = run;
      latestRun = run; setRun = setR;
      const [session, setS] = useState<CoopCombatSession>(() =>
        makeCoopCombatSession({ sharedBossHp: hydra.foes[0].hp, sharedBossMaxHp: hydra.foes[0].hp, waveIndex: 0, totalWaves: 3 }, { onMovesExhausted }),
      );
      setSession = setS;
      useCoopFightSync({
        coopSession: session, run, runRef, ended: run.status === 'won' || run.status === 'lost', isVictory: run.status === 'won',
        inParryWindup: false, parryCounterAvailable: false,
        dispatch: action => setR(prev => { const next = runReducer(prev, action); runRef.current = next; return next; }),
        later: noop, onClearTaunting: noop, effects: false, reducedMotion: true, conductor: { triggerHeal: noop, triggerPowerup: noop },
      });
      return null;
    };

    render(<SyncHarness />);
    act(() => setSession(p => ({ ...p, state: { ...p.state, waveIndex: 1, sharedBossHp: hydra.foes[1].hp, sharedBossMaxHp: hydra.foes[1].hp } })));
    expect(latestRun).toMatchObject({ wave: 1, foeMaxHp: hydra.foes[1].hp, foeHp: hydra.foes[1].hp });

    act(() => setSession(p => ({ ...p, state: { ...p.state, waveIndex: 0, sharedBossHp: 5, sharedBossMaxHp: hydra.foes[0].hp } })));
    expect(latestRun).toMatchObject({ wave: 1, foeHp: hydra.foes[1].hp });

    act(() => setRun(prev => ({ ...prev, movesLeft: 0, manualMatches: 9 })));
    expect(onMovesExhausted).toHaveBeenCalledTimes(1);
    expect(onMovesExhausted).toHaveBeenCalledWith(9);
  });
});

describe('Adventure Co-Op UI Components & URL Routing', () => {
  it('renders AdventureCoopModal (Create, Join, Invite URL copy, 8P roster, Leave)', async () => {
    const [onCreateRoom, onJoinRoom, onLeaveRoom] = [jest.fn(), jest.fn(), jest.fn()];
    const common = { visible: true, onCreateRoom, onJoinRoom, onLeaveRoom, onToggleReady: noop, onClose: noop };
    const view = render(wrap(
      <AdventureCoopModal {...common} roomCode={null} connectionState="idle" isHost={false} players={[]} localPlayer={null} />,
    ));

    fireEvent.press(view.getByTestId('adv-coop-create-btn'));
    expect(onCreateRoom).toHaveBeenCalledTimes(1);
    const joinInput = view.getByTestId('adv-coop-join-input');
    expect(joinInput.props.maxLength).toBeUndefined();
    fireEvent.changeText(joinInput, '  k7-np ');
    fireEvent.press(view.getByTestId('adv-coop-join-btn'));
    expect(onJoinRoom).toHaveBeenCalledWith('K7NP');

    const players8 = Array.from({ length: 8 }, (_, idx) =>
      makeAdvPlayer({ playerId: `p_${idx + 1}`, role: idx === 0 ? 'host' : 'guest', name: `Hero ${idx + 1}`, fighter: 'Orange Tabby', ready: true, phaseReady: true }),
    );
    view.rerender(wrap(
      <AdventureCoopModal {...common} roomCode="K7NP" connectionState="connected" isHost players={players8} localPlayer={players8[0]} selectedLevelId="3-5" />,
    ));
    expectIds(view, ['adv-coop-room-code', 'adv-coop-slot-p_8']);

    await act(async () => { fireEvent.press(view.getByTestId('adv-coop-copy-link-btn')); });
    expect(copyToClipboard).toHaveBeenCalledWith(expect.stringContaining('mode=adventure&coop=K7NP&level=3-5'));
    fireEvent.press(view.getByTestId('adv-coop-leave-btn'));
    expect(onLeaveRoom).toHaveBeenCalledTimes(1);
  });

  it('renders AdventureCoopBanner & AdventureCoopPreviewBar for Host, Guest, and Spectating states without duplicate Start/Ready buttons', () => {
    const [onOpenModal, onLeaveRoom, onStart, onReady] = [jest.fn(), jest.fn(), jest.fn(), jest.fn()];
    const banner = render(wrap(<AdventureCoopBanner roomCode="ADV8" isHost connectedCount={3} connectionState="connected" onOpenModal={onOpenModal} onLeaveRoom={onLeaveRoom} />));
    fireEvent.press(banner.getByTestId('adv-coop-banner-open'));
    expect(onOpenModal).toHaveBeenCalledTimes(1);
    fireEvent.press(banner.getByTestId('adv-coop-banner-leave'));
    fireEvent.press(banner.getByTestId('adv-coop-banner-leave-confirm'));
    expect(onLeaveRoom).toHaveBeenCalledTimes(1);

    const players = [
      makeAdvPlayer({ playerId: 'p_host', role: 'host', name: 'Host', fighter: 'Orange Tabby', ready: true, phaseReady: true }),
      makeAdvPlayer({ playerId: 'p_guest', role: 'guest', name: 'Guest', fighter: 'Sly Fox' }),
    ];
    const barProps = {
      roomCode: 'ADV8', players, partySize: 2, hpMultiplier: 2, spectatingFight: false, canStartFight: false,
      allGuestsReady: false, readyCount: 1, connectedCount: 2, isPreviewPhase: true,
      onToggleReady: onReady, onStartPartyFight: onStart, onOpenPartyModal: onOpenModal,
    };

    const hostBar = render(wrap(<AdventureCoopPreviewBar {...barProps} isHost localPlayer={players[0]} canStartFight />));
    expect(hostBar.getByTestId('adv-coop-hp-badge')).toBeTruthy();
    expect(hostBar.getByTestId('adv-coop-preview-manage')).toBeTruthy();
    expect(hostBar.getByTestId('adv-coop-preview-status')).toBeTruthy();
    expect(hostBar.queryByTestId('adv-coop-preview-start')).toBeNull();
    expect(hostBar.queryByTestId('adv-coop-preview-ready-btn')).toBeNull();

    const guestBar = render(wrap(<AdventureCoopPreviewBar {...barProps} isHost={false} localPlayer={players[1]} />));
    expect(guestBar.getByTestId('adv-coop-preview-status')).toBeTruthy();
    expect(guestBar.queryByTestId('adv-coop-preview-start')).toBeNull();
    expect(guestBar.queryByTestId('adv-coop-preview-ready-btn')).toBeNull();

    expect(render(wrap(<AdventureCoopPreviewBar {...barProps} isHost={false} localPlayer={{ ...players[1], spectatingFight: true }} spectatingFight isPreviewPhase={false} />)).getByTestId('adv-coop-preview-spectating')).toBeTruthy();
  });

  it('routes ?mode=adventure&coop=CODE straight into AdventureMode while keeping bare ?coop=CODE on Starfall Summit', () => {
    const url = buildAdventureCoopShareUrl({ code: 'K7NP', levelId: '2-4', coopServer: 'https://coop.example.test' });
    expect(parseShareUrlParams(url)).toMatchObject({ mode: 'adventure', coop: 'K7NP', levelId: '2-4', coopServer: 'https://coop.example.test' });

    const Game = require('@/components/Game').default;
    mockCapturedAdventureProps.mockClear(); mockCapturedSpireProps.mockClear();
    expect(render(wrap(<Game initialMode="adventure" initialCoopCode="K7NP" initialLevelId="2-4" initialCoopServer="https://coop.example.test" />)).getByTestId('mock-adventure-mode')).toBeTruthy();
    expect(mockCapturedAdventureProps).toHaveBeenCalledWith(expect.objectContaining({
      initialCoopCode: 'K7NP', initialCoopServer: 'https://coop.example.test', devLevelId: '2-4',
    }));
    expect(mockCapturedSpireProps).not.toHaveBeenCalled();

    mockCapturedAdventureProps.mockClear(); mockCapturedSpireProps.mockClear();
    expect(render(wrap(<Game initialCoopCode="SUM8" />)).getByTestId('mock-spire-mode')).toBeTruthy();
    expect(mockCapturedSpireProps).toHaveBeenCalledWith(expect.objectContaining({ initialCoopCode: 'SUM8' }));
  });

  it('builds Adventure fight damage comparison excluding mid-fight spectators and renders CoopDamageComparisonCard', () => {
    const players = [
      makeCoopPlayer({ playerId: 'p_1', role: 'host', name: 'Host', fighter: 'Orange Tabby' }),
      makeCoopPlayer({ playerId: 'p_2', name: 'Fox', fighter: 'Sly Fox' }),
      makeCoopPlayer({ playerId: 'p_3', name: 'Corgi', fighter: 'Corgi' }),
      makeCoopPlayer({ playerId: 'p_4', name: 'Spectator', fighter: 'Panda', spectatingFight: true }),
    ];
    const fight = makeCoopFightSnapshot({
      fightId: 'cmp-1', nodeId: '3-5', levelId: '3-5', foeName: 'Busy Beaver', bossHp: 0, bossMaxHp: 3000,
      activeFighterIds: ['p_1', 'p_2', 'p_3'], endedAt: 31000, timerSec: 76,
      damageByPlayer: { p_1: 1400, p_2: 900, p_3: 700 }, setsByPlayer: { p_1: 8, p_2: 6, p_3: 5 }, totalParries: 2, outcome: 'victory',
    });
    const cmp = buildAdventureFightComparison(fight, players, 'p_1');
    expect(cmp.players.map(p => p.playerId)).toEqual(['p_1', 'p_2', 'p_3']);
    expectIds(render(wrap(<CoopDamageComparisonCard comparison={cmp} testID="adv-coop-results-damage-card" />)), ['adv-coop-results-damage-card', 'coop-damage-player-local']);
  });

  it('reconciles dropped PLAYER_MOVES_EXHAUSTED & PLAYER_HEART_UPDATE(0) on reconnect and 2s watchdog, and requests snapshot when all fighters appear done', () => {
    jest.useFakeTimers();
    try {
      const baseRun = createRun(getLevel('1-4'), createNewSave(), { seed: 91, overrides: { isCoop: true } });
      const [onMovesExhausted, onHeartStateChange, onRequestSnapshot, onReportTimeout] = [jest.fn(), jest.fn(), jest.fn(), jest.fn()];
      const mkSess = (over: Partial<CoopCombatSession['state']> = {}) => makeCoopCombatSession(
        {
          allyFighter: 'Orange Tabby', allyName: 'Mom', allyHearts: 0, allyMaxHearts: 3, allyCaged: true,
          allies: [{ playerId: 'p_mom', fighter: 'Orange Tabby', name: 'Mom', hearts: 0, maxHearts: 3, caged: true, rescueProgress: 0, rescueNeeded: 3, connected: true, combo: 0 }],
          localMovesExhausted: true, serverLocalMovesExhausted: false, serverLocalHearts: 3, serverLocalMaxHearts: 3,
          connected: false, sharedBossHp: 1200, sharedBossMaxHp: 3300, ...over,
        },
        { onHeartStateChange, onMovesExhausted, onReportTimeout, onRequestSnapshot },
      );

      const SyncProbe: React.FC<{ run: RunState; session: CoopCombatSession }> = ({ run, session }) => {
        const runRef = useRef(run); runRef.current = run;
        useCoopFightSync({
          coopSession: session, run, runRef, ended: false, isVictory: false,
          inParryWindup: false, parryCounterAvailable: false, dispatch: noop,
          later: noop, onClearTaunting: noop, conductor: { triggerHeal: noop, triggerPowerup: noop },
        });
        return null;
      };

      const exhaustedRun: RunState = { ...baseRun, movesLeft: 0, manualMatches: 11 };
      const view = render(<SyncProbe run={exhaustedRun} session={mkSess({ connected: false })} />);
      expect(onMovesExhausted).toHaveBeenCalledTimes(1);

      onMovesExhausted.mockClear();
      view.rerender(<SyncProbe run={exhaustedRun} session={mkSess({ connected: true })} />);
      expect(onMovesExhausted).toHaveBeenCalledTimes(1);

      act(() => { jest.advanceTimersByTime(2100); });
      expect(onMovesExhausted).toHaveBeenCalledTimes(2);

      view.rerender(<SyncProbe run={exhaustedRun} session={mkSess({ connected: true, serverLocalMovesExhausted: true })} />);
      act(() => { jest.advanceTimersByTime(2100); });
      expect(onRequestSnapshot).toHaveBeenCalledTimes(1);

      onHeartStateChange.mockClear();
      const cagedRun: RunState = { ...baseRun, hearts: 0, caged: true };
      view.rerender(<SyncProbe run={cagedRun} session={mkSess({ connected: true, localCaged: false, serverLocalHearts: 1, serverLocalMovesExhausted: true })} />);
      expect(onHeartStateChange).toHaveBeenCalledWith({ hearts: 0, maxHearts: cagedRun.maxHearts, caged: true });
      act(() => { jest.advanceTimersByTime(2100); });
      expect(onHeartStateChange.mock.calls.length).toBeGreaterThanOrEqual(2);
      view.unmount();
    } finally { jest.useRealTimers(); }
  });

  it('shields out-of-moves Co-Op players from tickClock/INVALID/USE_HINT and prevents timed Adventure Co-Op timeout from killing the boss', () => {
    const save = createNewSave();
    const baseW1 = createRun(getLevel('1-9'), save, { seed: 404, overrides: { isCoop: true } });
    const exhaustedW1: RunState = {
      ...baseW1, movesLeft: 0, hearts: 2,
      board: baseW1.board.map((c, idx) => (idx === 0 ? { ...c, hasCountdown: true, countdownTimer: 0.2 } : c)),
      timeBombIds: [baseW1.board[0].id],
    };
    const afterTick = runReducer(exhaustedW1, { type: 'TICK', ms: 1000 });
    expect(afterTick.hearts).toBe(2);
    expect(afterTick.caged).toBeFalsy();
    expect(runReducer(exhaustedW1, { type: 'INVALID', cards: exhaustedW1.board.slice(0, 3) })).toBe(exhaustedW1);
    expect(runReducer(exhaustedW1, { type: 'USE_HINT' })).toBe(exhaustedW1);

    const nearTimeout: RunState = { ...createRun(getLevel('2-1'), save, { seed: 505, overrides: { isCoop: true } }), timeLeft: 0.2 };
    expect(runReducer(nearTimeout, { type: 'TICK', ms: 500 })).toMatchObject({ timeLeft: 0, status: 'playing', endReason: null });
  });

  it('[#62, #63, #64, #65, #95] scales Adventure START_FIGHT by Host relief, sends LEAVE_FIGHT, shows 0/1/I/O hint, sweeps expired sessions, and wires CoopCageOverlay cheers + 5-8P CoopAllyHud', () => {
    // #62: Host Optional Challenges / relief HP & timer & move scaling included in START_FIGHT payload
    const lvl = getLevel('2-1');
    const basePayload = buildAdventureStartFightPayload(lvl, 'K7NP', 2);
    const hardPayload = buildAdventureStartFightPayload(lvl, 'K7NP', 2, {
      relief: { foeHpScale: 1.5, timerScale: 0.8, parryWindupScale: 0.85 },
    });
    expect(hardPayload.bossMaxHp).toBeGreaterThan(basePayload.bossMaxHp);
    expect(hardPayload.bossMaxHp).toBe(Math.round(basePayload.bossMaxHp * 1.5));
    expect(hardPayload.timerSec!).toBeLessThan(basePayload.timerSec!);

    const w1Lvl = getLevel('1-2');
    const tailwindPayload = buildAdventureStartFightPayload(w1Lvl, 'K7NP', 2, {
      relief: { foeHpScale: 0.8, tailwindActive: true },
    });
    const baseW1 = buildAdventureStartFightPayload(w1Lvl, 'K7NP', 2);
    expect(tailwindPayload.bossMaxHp).toBeLessThan(baseW1.bossMaxHp);
    expect(tailwindPayload.moveLimit!).toBeGreaterThan(baseW1.moveLimit!);

    // #63: AdventureCoopPreviewBar honors canStartFight === false for Host
    const players = [
      makeAdvPlayer({ playerId: 'p_host', role: 'host', name: 'Host', fighter: 'Orange Tabby', ready: true, phaseReady: true }),
      makeAdvPlayer({ playerId: 'p_guest', role: 'guest', name: 'Guest', fighter: 'Sly Fox', ready: false }),
    ];
    const blockedHostBar = render(wrap(
      <AdventureCoopPreviewBar
        roomCode="K7NP" isHost players={players} localPlayer={players[0]} partySize={2} hpMultiplier={2}
        spectatingFight={false} canStartFight={false} allGuestsReady={false} readyCount={1} connectedCount={2}
        isPreviewPhase onToggleReady={noop} onStartPartyFight={noop} onOpenPartyModal={noop}
      />,
    ));
    expect(blockedHostBar.getByTestId('adv-coop-preview-status').props.children).toBeTruthy();

    // #64: AdventureCoopModal shows inline 0/1/I/O hint when ambiguous characters are typed
    const modal = render(wrap(
      <AdventureCoopModal
        visible roomCode={null} connectionState="idle" isHost={false} players={[]} localPlayer={null}
        onCreateRoom={noop} onJoinRoom={noop} onLeaveRoom={noop} onToggleReady={noop} onClose={noop}
      />,
    ));
    fireEvent.changeText(modal.getByTestId('adv-coop-join-input'), 'FOX0');
    expect(modal.getByTestId('adv-coop-code-hint')).toBeTruthy();

    // #65: createCoopSessionStorage().sweepExpired() removes stale persistent keys and keeps fresh ones
    const testPrefix = 'trioevo_test_sweep_v1_';
    const store = createCoopSessionStorage<{ roomCode: string; playerId: string; sessionToken: string | null; fighter: 'Orange Tabby'; savedAt?: number }>({
      sessionKeyPrefix: 'trioevo_test_sess_',
      persistentKeyPrefix: testPrefix,
      ttlMs: 60_000,
    });
    const now = 1_000_000;
    storage.set(`${testPrefix}OLD7`, JSON.stringify({ roomCode: 'OLD7', playerId: 'p1', sessionToken: 't1', fighter: 'Orange Tabby', savedAt: now - 120_000 }));
    storage.set(`${testPrefix}NEW7`, JSON.stringify({ roomCode: 'NEW7', playerId: 'p2', sessionToken: 't2', fighter: 'Orange Tabby', savedAt: now - 5_000 }));
    expect(store.sweepExpired(now)).toBe(1);
    expect(storage.getString(`${testPrefix}OLD7`)).toBeUndefined();
    expect(storage.getString(`${testPrefix}NEW7`)).toBeTruthy();
    storage.remove(`${testPrefix}NEW7`);

    // #95: CoopCageOverlay sends the actual rotating cheer message instead of hardcoded 'cheer'
    const onCheer = jest.fn();
    const cage = render(wrap(
      <CoopCageOverlay visible allyName="Fox" rescueProgress={1} rescueNeeded={3} onCheer={onCheer} />,
    ));
    fireEvent.press(cage.getByTestId('coop-cage-cheer-btn'));
    expect(onCheer).toHaveBeenCalledTimes(1);
    expect(onCheer.mock.calls[0][0]).not.toBe('cheer');
    expect(typeof onCheer.mock.calls[0][0]).toBe('string');
    expect(onCheer.mock.calls[0][0].length).toBeGreaterThan(4);

    // #95: 8P CoopAllyHud renders all 7 ally cards cleanly with legible avatars & tap targets
    const allies7 = Array.from({ length: 7 }, (_, i) => ({
      playerId: `p${i + 2}`, fighter: 'Sly Fox' as const, name: `Hero${i + 2}`,
      hearts: 4, maxHearts: 5, caged: false, rescueProgress: 0, rescueNeeded: 3, connected: true, combo: 0,
    }));
    const hud8 = render(wrap(
      <CoopAllyHud
        allyFighter="Sly Fox" allyName="your allies" allyHearts={4} allyMaxHearts={5} allyCaged={false}
        allyConnected allyCombo={0} allies={allies7} heroSize={56} compact giftCharge={3} giftChargeMax={3} onSendGift={noop}
      />,
    ));
    expectIds(hud8, allies7.map(a => `coop-ally-card-${a.playerId}`));

    // #65: useCoopFightSync preserves local gift charge when onSendGift returns false
    const failingSendGift = jest.fn(() => false);
    const giftRun = createRun(getLevel('1-2'), createNewSave(), { seed: 303, overrides: { isCoop: true } });
    let handleSendGift!: (gift: 'wild_card' | 'heal' | 'cleanse', targetId?: string) => void;
    let latestGiftCharge = 0;
    const GiftProbe: React.FC<{ run: RunState }> = ({ run }) => {
      const runRef = useRef(run); runRef.current = run;
      const sync = useCoopFightSync({
        coopSession: makeCoopCombatSession({ giftCharge: undefined, giftChargeMax: 3 }, { onSendGift: failingSendGift }),
        run, runRef, ended: false, isVictory: false, inParryWindup: false, parryCounterAvailable: false,
        dispatch: noop, later: noop, onClearTaunting: noop, conductor: { triggerHeal: noop, triggerPowerup: noop },
      });
      handleSendGift = sync.handleSendCoopGift;
      latestGiftCharge = sync.localGiftSets;
      return null;
    };
    const giftView = render(<GiftProbe run={giftRun} />);
    giftView.rerender(<GiftProbe run={{ ...giftRun, matches: giftRun.matches + 3 }} />);
    expect(latestGiftCharge).toBe(3);
    act(() => { handleSendGift('wild_card'); });
    expect(failingSendGift).toHaveBeenCalledTimes(1);
    expect(latestGiftCharge).toBe(3);
    giftView.unmount();
  });
});
