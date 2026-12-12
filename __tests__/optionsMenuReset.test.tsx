import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import { SettingsSheet } from '@/components/SettingsSheet';
import { loadAdventureSave, loadBattleHistory, recordBattle, writeAdventureSave } from '@/adventure/save';
import { createNewSave } from '@/adventure/progress';
import { SettingsStorage, storage } from '@/utils/storage';

jest.mock('@/components/Icon', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  return { __esModule: true, default: (props: { name: string }) => ReactActual.createElement(View, { accessibilityLabel: `icon-${props.name}` }) };
});

describe('SettingsSheet — Reset Game & Start Over', () => {
  beforeEach(() => {
    storage.clearAll();
    jest.clearAllMocks();
  });

  const seedProgress = () => {
    writeAdventureSave({
      ...createNewSave(),
      coins: 450,
      lifetimeCoins: 900,
      coinsUnlocked: true,
      workshopUnlocked: true,
      stars: { '1-1': 3, '1-2': 2 },
      armory: ['blast-powder', 'flint-spark'],
      charms: ['blast-powder', 'flint-spark'],
      seenMechanics: ['set_rule', 'hearts'],
    });
    recordBattle([], {
      at: 1700000000000,
      levelId: '1-1',
      levelName: 'First Light',
      foe: 'Dozy Bunny',
      fighter: 'Orange Tabby',
      outcome: 'won',
      stars: 3,
      damage: 15,
      dpm: 180,
      biggestHit: 3,
      sets: 5,
      mistakes: 0,
      durationMs: 5000,
      coins: 20,
      evolutions: 0,
      weapons: [],
    });
    SettingsStorage.setSoundEnabled(false);
  };

  it('asks for confirmation first and leaves all saves untouched on CANCEL', () => {
    seedProgress();
    const onResetGame = jest.fn();
    const view = render(<SettingsSheet visible onClose={() => {}} onResetGame={onResetGame} />);

    fireEvent.press(view.getByTestId('options-reset-game'));
    expect(view.getByTestId('options-reset-confirm-box')).toBeTruthy();
    expect(loadAdventureSave().stars).toEqual({ '1-1': 1, '1-2': 2 });

    fireEvent.press(view.getByTestId('options-reset-cancel'));
    expect(view.queryByTestId('options-reset-confirm-box')).toBeNull();
    expect(onResetGame).not.toHaveBeenCalled();
    expect(loadAdventureSave().coins).toBe(450);
    expect(loadBattleHistory()).toHaveLength(1);
  });

  it('wipes Adventure save and battle history on START OVER while keeping sound preference', () => {
    seedProgress();
    const onResetGame = jest.fn();
    const view = render(<SettingsSheet visible onClose={() => {}} onResetGame={onResetGame} />);

    fireEvent.press(view.getByTestId('options-reset-game'));
    fireEvent.press(view.getByTestId('options-reset-confirm'));

    expect(onResetGame).toHaveBeenCalledTimes(1);
    expect(view.getByTestId('options-reset-done')).toBeTruthy();

    expect(loadAdventureSave()).toEqual(createNewSave());
    expect(loadBattleHistory()).toEqual([]);
    expect(SettingsStorage.getSoundEnabled()).toBe(false);
  });
});
