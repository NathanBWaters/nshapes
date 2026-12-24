import React from 'react';
import { Modal } from 'react-native';
import { act,fireEvent,render } from '@testing-library/react-native';
import type { Card } from '@/types';
import KeybindingSheet from '@/components/KeybindingSheet';

jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgTags());
jest.mock('@/components/Icon', () => {
  const ReactActual = require('react');
  const { Text: RNText } = require('react-native');
  return {
    __esModule: true,
    default: ({ name }: { name: string }) => ReactActual.createElement(RNText, { testID: `icon-${name}` }, name),
  };
});
jest.mock('@/components/enemies', () => {
  const ReactActual = require('react');
  const { Text: RNText } = require('react-native');
  return { EnemyAvatar: ({ enemy }: { enemy: { name: string } }) => ReactActual.createElement(RNText, null, enemy.name) };
});
jest.mock('@/components/fighters', () => {
  const ReactActual = require('react');
  const { Text: RNText } = require('react-native');
  return { FighterAvatar: ({ character }: { character: string }) => ReactActual.createElement(RNText, null, character) };
});

const wrap = (ui: React.ReactElement) => require('./testUtils/mockPresets').wrapSafeArea(ui);

const mkCard = (id: string, shape: Card['shape'], color: Card['color'], number: Card['number'], extra: Partial<Card> = {}): Card => ({
  id, shape, color, number, shading: 'solid', selected: false, ...extra,
});

describe('Round 1 UI, FX, copy, and layout polish regressions', () => {

  describe('Camp star pill, Co-Op people icon & KeybindingSheet close guard', () => {

    it('cancels listening mode on KeybindingSheet onRequestClose instead of closing the sheet', () => {
      const onClose = jest.fn();
      const view = render(<KeybindingSheet visible onClose={onClose} />);
      fireEvent.press(view.getByTestId('keybinding-action-confirm'));
      expect(view.getByText('PRESS KEY')).toBeTruthy();

      const modal = view.UNSAFE_getByType(Modal);
      act(() => { modal.props.onRequestClose(); });
      expect(onClose).not.toHaveBeenCalled();
      expect(view.queryByText('PRESS KEY')).toBeNull();

      act(() => { modal.props.onRequestClose(); });
      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });

  describe('Audio screen-music alias normalization', () => {
    it('normalizes legacy screen keys in releaseScreenMusic', () => {
      jest.useFakeTimers();
      const { band } = require('@/audio/band');
      const stopSpy = jest.spyOn(band, 'stop').mockImplementation(() => {});
      try {
        band.playScreenMusic('freeplay');
        band.releaseScreenMusic('freeplay', 50);
        jest.advanceTimersByTime(60);
        expect(stopSpy).toHaveBeenCalled();
      } finally {
        stopSpy.mockRestore();
        jest.clearAllTimers();
        jest.useRealTimers();
      }
    });
  });
});
