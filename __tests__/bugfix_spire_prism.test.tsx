/**
 * Regression test suite for confirmed Starfall Summit bug fixes (BUG-SP-01..BUG-SP-14, BUG-SP-24).
 */
import React from 'react';
import { render } from '@testing-library/react-native';
import SpireCoopLobby from '@/coop/components/CoopLobby';

import { wrapSafeArea as wrap } from './testUtils/mockPresets';
import { collectText,coopLobbyProps,makeCoopPlayer } from './testUtils/coopSpireTestHarness';

jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgProxy());
jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconText());
jest.mock('@/components/enemies', () => require('./testUtils/mockPresets').mockEnemyView('text'));
jest.mock('@/components/fighters', () => require('./testUtils/mockPresets').mockFighterText());

const txt = (node: unknown) => collectText(node, { a11y: false });
const mount = (ui: React.ReactElement) => render(wrap(ui));

describe('Starfall Summit Bug Fixes (BUG-SP-01..BUG-SP-14)', () => {

  it('[BUG-SP-08] shows "All climbers ready! Waiting for Host" to ready Guests in SpireCoopLobby', () => {
    const view = mount(<SpireCoopLobby {...coopLobbyProps({
      roomCode: 'EF56', errorMessage: null, isHost: false, selectedFighter: 'Corgi',
      localPlayer: makeCoopPlayer({ playerId: 'p2', name: 'Guest', role: 'guest', fighter: 'Corgi', ready: true }),
      allyPlayer: makeCoopPlayer({ playerId: 'p1', name: 'Host', role: 'host', fighter: 'Orange Tabby', ready: true }),
    })} />);
    const text = txt(view.toJSON());
    expect(text).toContain('All 2 climbers ready! Waiting for Host to launch');
    expect(text).not.toContain('tap Ready Up when set');
  });
});
