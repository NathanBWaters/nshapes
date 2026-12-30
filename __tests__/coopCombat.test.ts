/**
 * Starfall Summit 2P Co-Op Combat Engine unit tests (solo parity, boss/synergy sync, gifts, Golden Cage, UI).
 */
import React from 'react';
import { fireEvent,render } from '@testing-library/react-native';
import CoopAllyHud from '@/coop/components/CoopAllyHud';
import CoopCageOverlay from '@/coop/components/CoopCageOverlay';
import { expectTexts } from './testUtils/coopSpireTestHarness';
const el = React.createElement;

jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconText());
jest.mock('@/components/fighters', () => {
  const mockReact = require('react');
  const { Text: RNText } = require('react-native');
  return { FighterAvatar: ({ character }: { character: string }) => mockReact.createElement(RNText, { testID: 'coop-ally-avatar' }, character) };
});

describe('Starfall Summit 2P Co-Op Combat Engine', () => {

  describe('Twin-Critter Co-Op Stage UI components', () => {
    it('renders CoopAllyHud status, combo, quick-gift action, and RESCUE badge when caged', () => {
      const onSendGift = jest.fn();
      const baseProps = { allyFighter: 'Sly Fox' as const, allyName: 'Fox', allyMaxHearts: 4, allyConnected: true, heroSize: 64, giftChargeMax: 4, onSendGift, effects: false };
      const view = render(el(CoopAllyHud, { ...baseProps, allyHearts: 3, allyCaged: false, allyCombo: 4, giftCharge: 4 }));
      expectTexts(view, ['Fox', '3/4', '×4']);
      fireEvent.press(view.getByTestId('coop-send-gift-btn'));
      expect(onSendGift).toHaveBeenCalledWith('wild_card');

      view.rerender(el(CoopAllyHud, { ...baseProps, allyHearts: 0, allyCaged: true, allyRescueProgress: 2, allyRescueNeeded: 3, allyCombo: 0, giftCharge: 0 }));
      expect(view.getByTestId('coop-ally-rescue-badge')).toBeTruthy();
      expect(view.getByText('KO · Win to revive!')).toBeTruthy();
      expect(view.queryByTestId('coop-send-gift-btn')).toBeNull();
    });

    it('renders CoopCageOverlay progress text and dispatches cheer emote on tap', () => {
      const onCheer = jest.fn();
      const view = render(el(CoopCageOverlay, { visible: true, allyName: 'Penguin', rescueProgress: 1, rescueNeeded: 3, effects: false, onCheer }));
      expect(view.getByTestId('coop-cage-overlay')).toBeTruthy();
      expectTexts(view, ['KNOCKED OUT · 0 HEARTS', "If Penguin wins this fight, you'll return with 1 ♥!", 'delapouite/bird-cage']);
      fireEvent.press(view.getByTestId('coop-cage-cheer-btn'));
      expect(onCheer).toHaveBeenCalledWith('Go! Go! Go!');

      view.rerender(el(CoopCageOverlay, { visible: true, allyName: 'Penguin', rescueProgress: 2, rescueNeeded: 3, effects: false }));
      expect(view.queryByTestId('coop-cage-cheer-btn')).toBeNull();

      view.rerender(el(CoopCageOverlay, { visible: false, allyName: 'Penguin', rescueProgress: 3, rescueNeeded: 3, effects: false, onCheer }));
      expect(view.queryByTestId('coop-cage-overlay')).toBeNull();
    });
  });
});
