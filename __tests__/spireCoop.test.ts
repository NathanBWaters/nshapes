/**
 * Starfall Summit Co-Op (2P–8P) — URL deep-linking, HP scaling, vote/ready/gift helpers,
 * `useCoopSummit` controller lifecycle, and UI components.
 */
import React from 'react';
import { fireEvent,render } from '@testing-library/react-native';
import SpireCoopLobby from '@/coop/components/CoopLobby';
import SpireCoopBanner from '@/coop/components/CoopBanner';
import CoopAllyHud from '@/coop/components/CoopAllyHud';
import { CoopDamageComparisonCard } from '@/coop/components/CoopDamageComparisonCard';
import { wrapSafeArea as wrap } from './testUtils/mockPresets';
import { coopLobbyProps,expectIds,makeCoopPlayer,makeParty } from './testUtils/coopSpireTestHarness';

jest.mock('@react-native-async-storage/async-storage', () => require('./testUtils/mockPresets').mockAsyncStorage());
jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgProxy());
jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconText());
jest.mock('@/audio', () => require('./testUtils/mockPresets').mockAudioProxy());
jest.mock('@/components/fighters', () => require('./testUtils/mockPresets').mockFighterView());
jest.mock('@/components/enemies', () => require('./testUtils/mockPresets').mockEnemyView());

const el = React.createElement;

describe('Starfall Summit 2P Co-Op', () => {

  describe('Co-Op UI Components', () => {
    it('renders SpireCoopLobby entry/auto-join and ready/start host controls with E2E testIDs', () => {
      const [onJoinRoom, onCreateRoom] = [jest.fn(), jest.fn()];
      const screen = render(wrap(el(SpireCoopLobby, coopLobbyProps({ roomCode: null, connectionState: 'idle', isHost: false, initialCoopCode: 'k7np', onCreateRoom, onJoinRoom }))));
      expect(onJoinRoom).toHaveBeenCalledWith('K7NP');
      expectIds(screen, ['coop-create-btn', 'coop-join-input', 'coop-join-btn']);
      fireEvent.press(screen.getByTestId('coop-create-btn'));
      expect(onCreateRoom).toHaveBeenCalledTimes(1);
    });

    it('renders SpireCoopLobby connected room with code, invite URL, Ready and Start Duo Climb', () => {
      const [onStart, onReady] = [jest.fn(), jest.fn()];
      const [p1, p2] = makeParty(['Orange Tabby', 'Sly Fox']);
      const roomScreen = render(wrap(el(SpireCoopLobby, coopLobbyProps({
        localPlayer: p1, allyPlayer: p2, canStartClimb: true, coopServer: 'http://127.0.0.1:8787', onToggleReady: onReady, onStartClimb: onStart,
      }))));
      expect(roomScreen.getByTestId('coop-room-code').props.children).toBe('K7NP');
      expect(roomScreen.getByTestId('coop-ally-status')).toBeTruthy();
      expect(roomScreen.getByTestId('coop-invite-url').props.children).toContain('coop=K7NP');
      fireEvent.press(roomScreen.getByTestId('coop-ready-btn'));
      expect(onReady).toHaveBeenCalledTimes(1);
      fireEvent.press(roomScreen.getByTestId('coop-start-btn'));
      expect(onStart).toHaveBeenCalledTimes(1);
    });

    it('renders SpireCoopBanner with room code, ally status, and reconnecting banner', () => {
      const screen = render(wrap(el(SpireCoopBanner, {
        roomCode: 'K7NP', connectionState: 'connected',
        ally: makeCoopPlayer({ playerId: 'p2', fighter: 'Sly Fox', ready: true, connected: false, hearts: 4 }),
        notice: 'Fox gifted you +2 ♥!',
      })));
      expectIds(screen, ['coop-banner-room-code', 'coop-reconnecting-banner', 'coop-banner-notice']);
    });
  });

  describe('3P & 4P Party Support (Lobby, Banner, HUD, Damage Comparison, Targeted Gifts & Hook)', () => {
    it('renders 4-slot SpireCoopLobby with scaling pill and Start 4P Climb', () => {
      const [p1, p2, p3, p4] = makeParty(['Orange Tabby', 'Sly Fox', 'Emperor Penguin', 'Panda'], (_, i) => ({ name: ['Tabby', 'Fox', 'Penguin', 'Panda'][i] }));
      const screen = render(wrap(el(SpireCoopLobby, coopLobbyProps({ roomCode: 'QUAD', localPlayer: p1, allyPlayer: p2, allyPlayers: [p2, p3, p4], canStartClimb: true, startButtonLabel: 'Start 4P Climb' }))));
      expectIds(screen, ['coop-party-slot-2', 'coop-party-slot-3', 'coop-party-slot-4', 'coop-scaling-pill']);
      expect(screen.getByText('4P Party · 4× Foe HP')).toBeTruthy();
      expect(screen.getByText('Start 4P Climb')).toBeTruthy();
    });

    it('renders 3-ally SpireCoopBanner, multi-ally CoopAllyHud with targeted gift, and 4-player CoopDamageComparisonCard', () => {
      const [, p2, p3, p4] = makeParty(['Orange Tabby', 'Sly Fox', 'Emperor Penguin', 'Panda'], (_, i) => ({
        name: ['Tabby', 'Fox', 'Penguin', 'Panda'][i], hearts: [5, 4, 2, 5][i], maxHearts: i === 3 ? 6 : 5, caged: i === 3,
      }));
      const banner = render(wrap(el(SpireCoopBanner, { roomCode: 'QUAD', connectionState: 'connected', ally: p2, allies: [p2, p3, p4], phaseReadyByPlayer: { p2: true, p3: false, p4: false } })));
      expect(banner.getByText('QUAD · 4P')).toBeTruthy();
      expectIds(banner, ['coop-banner-ally-status', 'coop-banner-ally-status-1', 'coop-banner-ally-status-2']);

      const onSendGift = jest.fn();
      const hud = render(wrap(el(CoopAllyHud, {
        allyFighter: 'Sly Fox', allyName: 'Fox', allyHearts: 4, allyMaxHearts: 5, allyCaged: false, allyConnected: true, allyCombo: 1,
        heroSize: 56, giftCharge: 3, giftChargeMax: 3, onSendGift,
        allies: [
          { playerId: 'p2', fighter: 'Sly Fox', name: 'Fox', hearts: 4, maxHearts: 5, caged: false, rescueProgress: 0, rescueNeeded: 3, connected: true, combo: 2 },
          { playerId: 'p3', fighter: 'Emperor Penguin', name: 'Penguin', hearts: 2, maxHearts: 5, caged: false, rescueProgress: 0, rescueNeeded: 3, connected: true, combo: 0 },
          { playerId: 'p4', fighter: 'Panda', name: 'Panda', hearts: 0, maxHearts: 6, caged: true, rescueProgress: 1, rescueNeeded: 3, connected: true, combo: 0 },
        ],
      })));
      expectIds(hud, ['coop-ally-card-p2', 'coop-ally-card-p3', 'coop-ally-card-p4']);
      fireEvent.press(hud.getByTestId('coop-ally-card-p3'));
      fireEvent.press(hud.getByTestId('coop-send-gift-btn'));
      expect(onSendGift).toHaveBeenCalledWith('wild_card', 'p3');

      const cmp = render(wrap(el(CoopDamageComparisonCard, {
        comparison: {
          mode: 'fight', durationMs: 20_000,
          players: [
            { playerId: 'p1', name: 'Tabby', fighter: 'Orange Tabby', isLocal: true, totalDamage: 320, sets: 6, color: '#F5B800' },
            { playerId: 'p2', name: 'Fox', fighter: 'Sly Fox', isLocal: false, totalDamage: 410, sets: 7, color: '#16AA98' },
            { playerId: 'p3', name: 'Penguin', fighter: 'Emperor Penguin', isLocal: false, totalDamage: 290, sets: 5, color: '#EC4899' },
            { playerId: 'p4', name: 'Panda', fighter: 'Panda', isLocal: false, totalDamage: 260, sets: 4, color: '#8B5CF6' },
          ],
          points: [{ tMs: 0, label: '0:00', byPlayer: { p1: 0, p2: 0, p3: 0, p4: 0 } }, { tMs: 20_000, label: '0:20', byPlayer: { p1: 320, p2: 410, p3: 290, p4: 260 } }],
        },
      })));
      expect(cmp.getByText('PARTY DAMAGE OUTPUT OVER TIME')).toBeTruthy();
      expect(cmp.getByText('Fox Leads')).toBeTruthy();
      expectIds(cmp, ['coop-damage-player-local', 'coop-damage-player-ally', 'coop-damage-player-ally-1', 'coop-damage-player-ally-2']);
    });
  });
});
