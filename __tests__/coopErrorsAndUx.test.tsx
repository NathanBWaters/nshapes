import React, { useEffect } from 'react';
import { View } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { toFriendlyError, isTechnicalErrorString } from '@/utils/friendlyError';
import { CoopClient } from '@/coop/client';
import { parseClientMessage } from '@/coop/protocol';
import { useCoopAdventure, type AdventureCoopPlayerView } from '@/adventure/hooks/useCoopAdventure';
import { useCoopSummit } from '@/spire/hooks/useCoopSummit';
import { AdventureCoopModal } from '@/adventure/components/AdventureCoopModal';
import { AdventureCoopBanner } from '@/adventure/components/AdventureCoopBanner';
import { AdventureCoopPreviewBar } from '@/adventure/components/AdventureCoopPreviewBar';
import SpireCoopLobby from '@/spire/components/SpireCoopLobby';
import SpireCoopBanner from '@/spire/components/SpireCoopBanner';
import SpireSetup from '@/spire/components/SpireSetup';
import SpireEncounterPreview from '@/spire/components/SpireEncounterPreview';
import { createSpireRun } from '@/spire/engine/runState';
import { generateSpireEncounter } from '@/spire/data/encounters';
import { createInitialSpireMeta } from '@/spire/save';
import { createRng } from '@/adventure/engine/rng';
import { getLevel } from '@/adventure/data/levels';
import { createRun } from '@/adventure/engine/run';
import { createNewSave } from '@/adventure/progress';
import {
  SpotlightAppProvider, SpotlightStorage, useSpotlight, useSpotlightTarget,
  type SpotlightContextValue,
} from '@/spotlight';
import { COOP_COMBAT_TOOLTIP_TOURS, useCombatSpotlights } from '@/spotlight/useCombatSpotlights';
import type { Anchors } from '@/adventure/fx/anchors';
import type { LevelDef, RunState } from '@/adventure/types';
import {
  MockCoopClient, MockCoopWebSocket, coopLobbyProps, makeCoopPlayer, makeCoopRoomSnapshot, noop,
} from './testUtils/coopSpireTestHarness';

jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconTestIdText());
jest.mock('@/components/fighters', () => require('./testUtils/mockPresets').mockFighterView());
jest.mock('@/components/enemies', () => require('./testUtils/mockPresets').mockEnemyView());
jest.mock('@/audio', () => ({
  sfx: jest.fn(),
  band: { setMood: jest.fn(), playScreenMusic: jest.fn(), stop: jest.fn(), audition: jest.fn() },
  music: { setMood: jest.fn(), playScreenMusic: jest.fn(), stop: jest.fn() },
}));
jest.mock('@/hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
jest.mock('@/hooks/useAppActive', () => ({ useAppActive: () => true }));
jest.mock('@/utils/clipboard', () => ({ copyToClipboard: jest.fn(async () => true) }));

const SAFE_METRICS = { frame: { x: 0, y: 0, width: 375, height: 667 }, insets: { top: 20, right: 0, bottom: 16, left: 0 } };
const wrap = (node: React.ReactElement) => (
  <SafeAreaProvider initialMetrics={SAFE_METRICS}>{node}</SafeAreaProvider>
);
const wrapCoach = (node: React.ReactElement) => (
  <SafeAreaProvider initialMetrics={SAFE_METRICS}>
    <SpotlightAppProvider initialSpeaker="Orange Tabby">{node}</SpotlightAppProvider>
  </SafeAreaProvider>
);

const makeAdvPlayer = (overrides: Partial<AdventureCoopPlayerView> & { playerId: string }): AdventureCoopPlayerView => ({
  role: 'guest', name: 'Teammate', fighter: 'Sly Fox', ready: false, phaseReady: false,
  connected: true, hearts: 5, maxHearts: 5, caged: false, spectatingFight: false, movesExhausted: false,
  ...overrides,
});

const makeMockAnchors = (): Anchors => ({
  ref: () => () => undefined,
  rootRef: () => undefined,
  rect: () => ({ x: 16, y: 260, w: 96, h: 120 }),
  measure: jest.fn(),
  bump: jest.fn(),
  onBump: () => () => undefined,
});

describe('Deliverable 4: toFriendlyError global error sanitizer', () => {
  it('translates technical WebSocket, JSON, HTTP, network, checksum, and runtime errors into warm plain English', () => {
    const technicalInputs: unknown[] = [
      'Malformed or unsupported message payload.',
      'Unexpected token < in JSON at position 0',
      new TypeError('Failed to fetch'),
      new Error('NetworkError when attempting to fetch resource'),
      'WebSocket connection to wss://example.com failed',
      'Request failed (HTTP 502)',
      'HTTP 429 Too Many Requests',
      'HTTP 404 Not Found',
      'HTTP 401 Unauthorized',
      'HTTP 413 Payload Too Large',
      'Checksum mismatch in backup payload',
      new Error('SyntaxError: invalid base64 payload'),
      'AbortError: The operation was aborted',
      'Cannot read properties of undefined (reading "foo")',
    ];

    for (const input of technicalInputs) {
      const out = toFriendlyError(input);
      expect(out.length).toBeGreaterThan(10);
      expect(out).not.toMatch(/malformed|payload|TypeError|SyntaxError|WebSocket|HTTP \d{3}|checksum|base64|undefined/i);
    }

    expect(isTechnicalErrorString('Malformed or unsupported message payload.')).toBe(true);
    expect(isTechnicalErrorString('TypeError: Failed to fetch')).toBe(true);
    expect(isTechnicalErrorString('That room is already full.')).toBe(false);
  });

  it('passes through already-friendly messages and uses fallback for empty inputs', () => {
    expect(toFriendlyError('You were removed from the party by the host.')).toBe('You were removed from the party by the host.');
    expect(toFriendlyError('', 'Custom fallback.')).toBe('Custom fallback.');
    expect(toFriendlyError(null, 'Custom fallback.')).toBe('Custom fallback.');
    expect(toFriendlyError({ code: 'KICKED_BY_HOST', message: 'Kicked' })).toBe('You were removed from the party by the host.');
  });
});

describe('Deliverable 3: CoopClient & Hook KICK_PLAYER + KICKED_BY_HOST handling', () => {
  beforeEach(() => {
    MockCoopWebSocket.instances = [];
    jest.useFakeTimers();
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  it('sends KICK_PLAYER wire message and handles KICKED_BY_HOST + close 4004 without reconnecting', () => {
    expect(parseClientMessage({ type: 'KICK_PLAYER', targetPlayerId: 'p2' })).toEqual({ type: 'KICK_PLAYER', targetPlayerId: 'p2' });
    expect(parseClientMessage({ type: 'KICK_PLAYER', targetPlayerId: '   ' })).toBeNull();

    const client = new CoopClient({
      serverUrl: 'http://127.0.0.1:8787',
      playerId: 'p1',
      name: 'Host',
      WebSocketImpl: MockCoopWebSocket,
    });
    const errors: { code: string; message: string }[] = [];
    const statuses: string[] = [];
    client.onError(e => errors.push(e));
    client.onStatusChange(s => statuses.push(s));

    client.connect('K7NP');
    const ws = MockCoopWebSocket.instances[0];
    ws.simulateOpen();
    expect(client.kickPlayer('p2')).toBe(true);
    expect(ws.sent.map(s => JSON.parse(s))).toContainEqual({ type: 'KICK_PLAYER', targetPlayerId: 'p2' });

    // Simulate receiving KICKED_BY_HOST + close(4004, 'KICKED_BY_HOST')
    ws.onmessage?.({ data: JSON.stringify({ type: 'ERROR', code: 'KICKED_BY_HOST', message: 'You were removed from the party by the host.' }) });
    ws.onclose?.({ code: 4004, reason: 'KICKED_BY_HOST', wasClean: true });

    expect(errors).toEqual([{ code: 'KICKED_BY_HOST', message: 'You were removed from the party by the host.' }]);
    expect(statuses).not.toContain('reconnecting');

    // Advancing timers must NOT spawn any reconnect socket!
    jest.advanceTimersByTime(15_000);
    expect(MockCoopWebSocket.instances).toHaveLength(1);
    client.dispose();
  });

  it('handles KICKED_BY_HOST cleanly in useCoopAdventure and useCoopSummit', () => {
    const advMock = new MockCoopClient({ playerId: 'p2', mode: 'adventure', defaultCode: 'ADV9' });
    const onKickedByHost = jest.fn();
    let advHook!: ReturnType<typeof useCoopAdventure>;
    const AdvProbe = () => {
      advHook = useCoopAdventure({ selectedFighter: 'Sly Fox', clientFactory: () => advMock, onKickedByHost });
      return null;
    };
    render(<AdvProbe />);
    act(() => { advHook.joinRoom('ADV9'); });
    act(() => { advMock.emitSnapshot(makeCoopRoomSnapshot({ code: 'ADV9', mode: 'adventure' })); });
    expect(advHook.roomCode).toBe('ADV9');

    act(() => { advHook.kickPlayer('p1'); });
    expect(advMock.kickPlayer).toHaveBeenCalledWith('p1');

    act(() => { advMock.emitError({ code: 'KICKED_BY_HOST', message: 'You were removed from the party by the host.' }); });
    expect(advHook.roomCode).toBeNull();
    expect(advHook.errorMessage).toBe('You were removed from the party by the host.');
    expect(onKickedByHost).toHaveBeenCalledWith('You were removed from the party by the host.');

    // Summit hook: Host auto-readies on startDuoClimb AND handles KICKED_BY_HOST cleanly
    const sumMock = new MockCoopClient({ playerId: 'p1', mode: 'summit', defaultCode: 'SUM2' });
    const onSetCoopRun = jest.fn();
    let sumHook!: ReturnType<typeof useCoopSummit>;
    const SumProbe = () => {
      sumHook = useCoopSummit({
        selectedFighter: 'Orange Tabby', ascension: 0, seed: 1234, run: null, inSetup: true,
        onSetCoopRun, clientFactory: () => sumMock,
      });
      return null;
    };
    render(<SumProbe />);
    act(() => { sumHook.joinRoom('SUM2'); });
    act(() => {
      sumMock.emitSnapshot(makeCoopRoomSnapshot({
        code: 'SUM2',
        players: [
          makeCoopPlayer({ playerId: 'p1', role: 'host', name: 'Host', fighter: 'Orange Tabby', ready: false }),
          makeCoopPlayer({ playerId: 'p2', role: 'guest', name: 'Fox', fighter: 'Sly Fox', ready: true }),
        ],
      }));
    });
    // Host forgot Ready, Guest is Ready -> canStartClimb MUST be true and startDuoClimb auto-readies Host!
    expect(sumHook.canStartClimb).toBe(true);
    act(() => { sumHook.startDuoClimb(); });
    expect(sumMock.updateLobby).toHaveBeenCalledWith({ ready: true });
    expect(sumMock.startClimb).toHaveBeenCalledTimes(1);

    // Kick emits cleanly on Summit hook too
    act(() => { sumHook.kickPlayer('p2'); });
    expect(sumMock.kickPlayer).toHaveBeenCalledWith('p2');
    act(() => { sumMock.emitError({ code: 'KICKED_BY_HOST', message: 'You were removed from the party by the host.' }); });
    expect(sumHook.roomCode).toBeNull();
    expect(sumHook.errorMessage).toBe('You were removed from the party by the host.');

    // Lone survivor on a Summit barrier phase is never soft-locked waiting on a departed teammate
    const loneMock = new MockCoopClient({ playerId: 'p1', mode: 'summit', defaultCode: 'XN9P' });
    const loneRun = { ...createSpireRun('Orange Tabby', 0, 99), phase: 'preview' as const, coopPartySize: 2 as const, coopRoomCode: 'XN9P' };
    let loneHook!: ReturnType<typeof useCoopSummit>;
    const LoneProbe = () => {
      loneHook = useCoopSummit({
        selectedFighter: 'Orange Tabby', ascension: 0, seed: 99, run: loneRun, inSetup: false,
        onSetCoopRun: noop, clientFactory: () => loneMock,
      });
      return null;
    };
    render(<LoneProbe />);
    act(() => { loneHook.joinRoom('XN9P'); });
    act(() => {
      loneMock.emitSnapshot(makeCoopRoomSnapshot({
        code: 'XN9P', phase: 'preview',
        players: [makeCoopPlayer({ playerId: 'p1', role: 'host', name: 'Host', fighter: 'Orange Tabby', phaseReady: true })],
        phaseReady: { p1: true },
      }));
    });
    expect(loneHook.allyPhaseReady).toBe(true);
    expect(loneHook.phaseReadyBarrier).toBeUndefined();
  });
});

describe('Deliverables 1 & 3: Co-Op UI (Kick confirm, Leave Party, Auto-Ready, Deduplicated Previews)', () => {
  it('lets Host remove teammates with 1-tap confirm in AdventureCoopModal & requires mid-fight leave confirm', () => {
    const onKick = jest.fn();
    const onLeave = jest.fn();
    const players = [
      makeAdvPlayer({ playerId: 'p_host', role: 'host', name: 'HostCat', fighter: 'Orange Tabby', ready: true }),
      makeAdvPlayer({ playerId: 'p_fox', role: 'guest', name: 'Carson', fighter: 'Sly Fox', ready: true }),
    ];
    const view = render(wrap(
      <AdventureCoopModal
        visible roomCode="K7NP" connectionState="connected" isHost players={players} localPlayer={players[0]}
        inActiveFight onCreateRoom={noop} onJoinRoom={noop} onLeaveRoom={onLeave} onKickPlayer={onKick}
        onToggleReady={noop} onClose={noop}
      />,
    ));

    // Host sees Remove for teammate only, never for self
    expect(view.queryByTestId('adv-coop-kick-p_host')).toBeNull();
    expect(view.getByTestId('adv-coop-kick-p_fox')).toBeTruthy();

    // 1-tap confirm protects against accidental kicks
    fireEvent.press(view.getByTestId('adv-coop-kick-p_fox'));
    expect(onKick).not.toHaveBeenCalled();
    fireEvent.press(view.getByTestId('adv-coop-kick-cancel-p_fox'));
    expect(onKick).not.toHaveBeenCalled();

    fireEvent.press(view.getByTestId('adv-coop-kick-p_fox'));
    fireEvent.press(view.getByTestId('adv-coop-kick-confirm-p_fox'));
    expect(onKick).toHaveBeenCalledWith('p_fox');

    // Mid-fight Leave Party uses 1-tap confirm
    fireEvent.press(view.getByTestId('adv-coop-leave-btn'));
    expect(onLeave).not.toHaveBeenCalled();
    fireEvent.press(view.getByTestId('adv-coop-leave-confirm'));
    expect(onLeave).toHaveBeenCalledTimes(1);

    // Guest does NOT see kick buttons
    view.rerender(wrap(
      <AdventureCoopModal
        visible roomCode="K7NP" connectionState="connected" isHost={false} players={players} localPlayer={players[1]}
        onCreateRoom={noop} onJoinRoom={noop} onLeaveRoom={onLeave} onKickPlayer={onKick}
        onToggleReady={noop} onClose={noop}
      />,
    ));
    expect(view.queryByTestId('adv-coop-kick-p_host')).toBeNull();
    expect(view.queryByTestId('adv-coop-kick-p_fox')).toBeNull();
  });

  it('supports Host kick, Host auto-ready Start, Banner direct Leave, and tab-switch disconnect in Summit Co-Op', () => {
    const onKick = jest.fn();
    const onStart = jest.fn();
    const onLeave = jest.fn();
    const hostP = { playerId: 'p1', role: 'host' as const, name: 'Tabby', fighter: 'Orange Tabby' as const, ready: false, connected: true, hearts: 5, maxHearts: 5, caged: false };
    const guestP = { playerId: 'p2', role: 'guest' as const, name: 'Kristen', fighter: 'Sly Fox' as const, ready: true, connected: true, hearts: 5, maxHearts: 5, caged: false };

    const lobby = render(wrap(
      <SpireCoopLobby
        {...coopLobbyProps({
          roomCode: 'SUM7', isHost: true, localPlayer: hostP, allyPlayer: guestP, allyPlayers: [guestP],
          canStartClimb: false, // Even if caller didn't compute auto-ready, Host can start once ally is ready!
          onStartClimb: onStart, onLeaveRoom: onLeave, onKickPlayer: onKick,
        })}
      />,
    ));

    // Host Start works even while localReady === false because ally is ready
    fireEvent.press(lobby.getByTestId('coop-start-btn'));
    expect(onStart).toHaveBeenCalledTimes(1);

    // Host Kick confirm on teammate slot
    fireEvent.press(lobby.getByTestId('coop-kick-p2'));
    expect(onKick).not.toHaveBeenCalled();
    fireEvent.press(lobby.getByTestId('coop-kick-confirm-p2'));
    expect(onKick).toHaveBeenCalledWith('p2');

    // Direct Leave button on SpireCoopBanner with 1-tap confirm
    const bannerLeave = jest.fn();
    const banner = render(wrap(
      <SpireCoopBanner roomCode="SUM7" connectionState="connected" ally={guestP} isHost onLeaveRoom={bannerLeave} />,
    ));
    fireEvent.press(banner.getByTestId('coop-banner-leave-btn'));
    expect(bannerLeave).not.toHaveBeenCalled();
    fireEvent.press(banner.getByTestId('coop-banner-leave-confirm'));
    expect(bannerLeave).toHaveBeenCalledTimes(1);

    // Switching SpireSetup from Co-Op to Solo leaves active room cleanly (zero ghost connection!)
    const tabLeave = jest.fn();
    const setup = render(wrap(
      <SpireSetup
        activeRun={null} meta={createInitialSpireMeta()} initialCoopCode="SUM7"
        coopLobbyProps={coopLobbyProps({ roomCode: 'SUM7', localPlayer: hostP, allyPlayer: guestP, onLeaveRoom: tabLeave })}
        onStartNew={noop} onResume={noop} onAbandonActive={noop} onExit={noop}
      />,
    ));
    fireEvent.press(setup.getByTestId('spire-mode-solo'));
    expect(tabLeave).toHaveBeenCalledTimes(1);

    // Kicked Summit player returning to SpireSetup without initialCoopCode lands on Co-Op tab & sees kick notice!
    const onClearError = jest.fn();
    const kickedSetup = render(wrap(
      <SpireSetup
        activeRun={null} meta={createInitialSpireMeta()}
        coopLobbyProps={coopLobbyProps({
          roomCode: null,
          errorMessage: 'You were removed from the party by the host.',
          onClearError,
        })}
        onStartNew={noop} onResume={noop} onAbandonActive={noop} onExit={noop}
      />,
    ));
    expect(kickedSetup.getByTestId('coop-error-banner')).toBeTruthy();
    expect(kickedSetup.getByText('You were removed from the party by the host.')).toBeTruthy();
    fireEvent.press(kickedSetup.getByTestId('spire-mode-solo'));
    expect(onClearError).toHaveBeenCalledTimes(1);
  });

  it('deduplicates stacked waiting banner in SpireEncounterPreview and marks first any-Counter NEW', () => {
    const run = createSpireRun('Orange Tabby', 0, 101);
    const enc = generateSpireEncounter({ act: 1, row: 0, kind: 'skirmish', ascension: 0, rng: createRng(10), id: 'enc-first-any' });
    expect(enc.parry.counter.kind).toBe('any');

    const previewWaiting = render(wrap(
      <SpireEncounterPreview
        run={{ ...run, phase: 'preview', activeEncounter: enc }}
        encounter={enc}
        hasSeenCounter={false}
        coopReady={{ allyName: 'Carson', localReady: true, allyReady: false, allyConnected: true, readyCount: 1, totalPlayers: 2 }}
        onFight={noop}
        onInspectBuild={noop}
      />,
    ));
    // First Counter shows NEW badge and auto-expands Parry details
    expect(previewWaiting.getByTestId('parry-new-badge')).toBeTruthy();
    // Waiting state shows ONLY the single button (no stacked duplicate coop status strip above it)
    expect(previewWaiting.queryByTestId('spire-preview-coop-status')).toBeNull();
    expect(previewWaiting.getByText('Waiting for Carson…')).toBeTruthy();

    // When ally IS ready and local is NOT yet ready, status banner nudges local player
    const previewReady = render(wrap(
      <SpireEncounterPreview
        run={{ ...run, phase: 'preview', activeEncounter: enc }}
        encounter={enc}
        hasSeenCounter
        coopReady={{ allyName: 'Carson', localReady: false, allyReady: true, allyConnected: true, readyCount: 1, totalPlayers: 2 }}
        onFight={noop}
        onInspectBuild={noop}
      />,
    ));
    expect(previewReady.queryByTestId('parry-new-badge')).toBeNull();
    expect(previewReady.getByTestId('spire-preview-coop-status')).toBeTruthy();
    expect(previewReady.getByText('Fight Together Now!')).toBeTruthy();
  });

  it('keeps AdventureCoopPreviewBar free of duplicate Start/Ready buttons', () => {
    const players = [makeAdvPlayer({ playerId: 'p1', role: 'host', name: 'Host', fighter: 'Orange Tabby', ready: true })];
    const view = render(wrap(
      <AdventureCoopPreviewBar
        roomCode="ONE1" isHost players={players} localPlayer={players[0]} partySize={1} hpMultiplier={1}
        spectatingFight={false} connectedCount={1} isPreviewPhase onToggleReady={noop} onOpenPartyModal={noop}
      />,
    ));
    expect(view.queryByTestId('adv-coop-preview-start')).toBeNull();
    expect(view.queryByTestId('adv-coop-preview-ready-btn')).toBeNull();
    expect(view.getByTestId('adv-coop-preview-manage')).toBeTruthy();

    const onBannerLeave = jest.fn();
    const banner = render(wrap(
      <AdventureCoopBanner roomCode="ONE1" isHost connectedCount={2} connectionState="connected" onOpenModal={noop} onLeaveRoom={onBannerLeave} />,
    ));
    fireEvent.press(banner.getByTestId('adv-coop-banner-leave'));
    expect(onBannerLeave).not.toHaveBeenCalled();
    fireEvent.press(banner.getByTestId('adv-coop-banner-leave-confirm'));
    expect(onBannerLeave).toHaveBeenCalledTimes(1);
  });
});

describe('Deliverable 2: Non-blocking Co-Op Combat Tooltips & Counter Teaching', () => {
  beforeEach(() => { SpotlightStorage.resetAll(); });

  const CoopCombatProbe: React.FC<{
    run: RunState; level: LevelDef;
    onState: (s: { ctx: SpotlightContextValue; frozen: boolean }) => void;
  }> = ({ run, level, onState }) => {
    const ctx = useSpotlight();
    const parryRef = useSpotlightTarget('combat:parry-bar', { enabled: true, measure: async () => ({ x: 20, y: 80, width: 320, height: 34 }) });
    const beltRef = useSpotlightTarget('combat:weapon-belt', { enabled: true, measure: async () => ({ x: 20, y: 150, width: 320, height: 48 }) });
    const anchorsRef = React.useRef(makeMockAnchors());
    const stageRef = React.useRef<View | null>(null);
    const { spotlightFrozen } = useCombatSpotlights({
      run, level, anchors: anchorsRef.current, stageOriginRef: stageRef,
      isCoop: true, practice: false, ended: false, opening: false, fxBusy: false,
      blockedByModal: false, showPassivesHud: true, showDamageHud: true,
    });
    useEffect(() => { onState({ ctx, frozen: spotlightFrozen }); }, [ctx, spotlightFrozen, onState]);
    return (
      <View ref={stageRef}>
        <View ref={parryRef} />
        <View ref={beltRef} />
      </View>
    );
  };

  it('triggers Counter tooltip in Co-Op as non-blocking (never freezes clock, zero scrim, 1-tap dismiss & auto-dismiss on match)', async () => {
    expect(COOP_COMBAT_TOOLTIP_TOURS.has('combat_counter_bar')).toBe(true);
    expect(COOP_COMBAT_TOOLTIP_TOURS.has('combat_counter_specific')).toBe(true);
    expect(COOP_COMBAT_TOOLTIP_TOURS.has('combat_marked_cards')).toBe(true);
    expect(COOP_COMBAT_TOOLTIP_TOURS.has('combat_pinata_card')).toBe(true);
    expect(COOP_COMBAT_TOOLTIP_TOURS.has('combat_hazard_bomb')).toBe(true);
    expect(COOP_COMBAT_TOOLTIP_TOURS.has('combat_snare_card')).toBe(true);
    expect(COOP_COMBAT_TOOLTIP_TOURS.has('combat_weapon_belt')).toBe(true);
    expect(COOP_COMBAT_TOOLTIP_TOURS.has('combat_evolution_ignited')).toBe(true);

    const level = getLevel('1-6');
    const baseRun = createRun(level, createNewSave(), { seed: 42 });
    const windupRun: RunState = {
      ...baseRun,
      parry: baseRun.parry
        ? { ...baseRun.parry, phase: 'windup', msLeft: 4000 }
        : {
            spec: { attackName: 'Slam', icon: 'lorc/shield-reflect', cooldownMs: 8000, windupMs: 5000, perfectWindowMs: 1200, counter: { kind: 'any' }, penalty: 'heart' },
            phase: 'windup', msLeft: 4000, durationMs: 5000, warned: false, stallsUsed: 0, parries: 0, perfectParries: 0,
          },
    };

    const latestRef: { current: { ctx: SpotlightContextValue; frozen: boolean } | null } = { current: null };
    const view = render(wrapCoach(
      <CoopCombatProbe run={windupRun} level={level} onState={s => { latestRef.current = s; }} />,
    ));

    await waitFor(() => {
      expect(view.getByTestId('spotlight-coop-tip')).toBeTruthy();
    });

    // Must NEVER freeze clock or block board taps!
    expect(latestRef.current?.frozen).toBe(false);
    expect(latestRef.current?.ctx.isBlockingActive).toBe(false);
    expect(latestRef.current?.ctx.session?.nonBlocking).toBe(true);
    expect(latestRef.current?.ctx.session?.tour.id).toBe('combat_counter_bar');
    expect(view.queryByTestId('spotlight-scrim')).toBeNull();
    expect(view.queryByTestId('spotlight-cutout')).toBeNull();

    // Making a match auto-dismisses the active non-blocking Co-Op tooltip!
    view.rerender(wrapCoach(
      <CoopCombatProbe run={{ ...windupRun, matches: windupRun.matches + 1 }} level={level} onState={s => { latestRef.current = s; }} />,
    ));
    await waitFor(() => {
      expect(latestRef.current?.ctx.isActive).toBe(false);
    });

    // Trigger another Co-Op tip manually (like Weapon Belt) and verify 1-tap dismissal on card body
    act(() => {
      latestRef.current?.ctx.triggerTour('combat_weapon_belt', { force: true, speaker: 'Orange Tabby', nonBlocking: true });
    });
    await waitFor(() => {
      expect(latestRef.current?.ctx.session?.tour.id).toBe('combat_weapon_belt');
      expect(latestRef.current?.ctx.session?.measuring).toBe(false);
      expect(view.getByTestId('spotlight-coop-tip-body')).toBeTruthy();
    });
    expect(latestRef.current?.frozen).toBe(false);
    fireEvent.press(view.getByTestId('spotlight-coop-tip-body'));
    await waitFor(() => {
      expect(latestRef.current?.ctx.isActive).toBe(false);
    });
  });
});
