/** The way in: the main menu, Start for a new and a returning player, Resume, and starting over in Settings. */
import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import MainMenu from '@/components/MainMenu';
import { SettingsSheet } from '@/components/SettingsSheet';
import { LabMode } from '@/lab/LabMode';
import { createLabRunForFighter, startLabFloor } from '@/lab/engine';
import { isNewPlayer, loadSummitProgress, markDemoDone, winSummit } from '@/lab/progress';
import { loadLabRun, saveLabRun } from '@/lab/runSave';
import { WardrobeStorage } from '@/rig/wardrobeStore';
import { SoundStorage, storage } from '@/utils/storage';
import { wrapSafeArea as wrap } from './testUtils/mockPresets';

jest.mock('@react-native-async-storage/async-storage', () => require('./testUtils/mockPresets').mockAsyncStorage());
jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgProxy());
jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconText());
jest.mock('@/audio', () => require('./testUtils/mockPresets').mockAudioProxy());
jest.mock('@/components/fighters', () => require('./testUtils/mockPresets').mockFighterView());
jest.mock('@/components/enemies', () => require('./testUtils/mockPresets').mockEnemyView());
jest.mock('@/components/weapons', () => require('./testUtils/mockPresets').mockWeaponView());

const menu = () => {
  const go = { onDemo: jest.fn(), onStart: jest.fn(), onResume: jest.fn(), onParty: jest.fn(), onSelectOptions: jest.fn() };
  return { go, view: render(wrap(<MainMenu {...go} />)) };
};

beforeEach(() => { jest.useFakeTimers(); storage.clearAll(); WardrobeStorage.resetAll(); });
afterEach(() => { act(() => { jest.runOnlyPendingTimers(); }); jest.useRealTimers(); });

describe('the main menu', () => {
  it('sends a new player straight into the demo, with START HERE pointing the way', () => {
    const { go, view } = menu();
    expect(view.getByTestId('menu-start-here')).toBeTruthy();
    fireEvent.press(view.getByTestId('menu-start'));
    expect([go.onDemo.mock.calls.length, go.onStart.mock.calls.length, go.onResume.mock.calls.length]).toEqual([1, 0, 0]);
  });

  it('starts a climb for a returning player, without the START HERE sign', () => {
    markDemoDone();
    const { go, view } = menu();
    expect(view.queryByTestId('menu-start-here')).toBeNull();
    fireEvent.press(view.getByTestId('menu-start'));
    fireEvent.press(view.getByTestId('menu-party'));
    expect([go.onStart.mock.calls.length, go.onParty.mock.calls.length]).toEqual([1, 1]);
  });

  it('resumes a climb that is under way, and says where it was', () => {
    const { run, fight } = startLabFloor(createLabRunForFighter('Corgi', 12));
    saveLabRun(run, fight);
    const { go, view } = menu();
    expect(view.getByTestId('menu-start').props.accessibilityLabel).toContain('Floor 1 · Corgi');
    fireEvent.press(view.getByTestId('menu-start'));
    fireEvent.press(view.getByTestId('menu-new-climb'));
    expect([go.onResume.mock.calls.length, go.onStart.mock.calls.length]).toEqual([1, 1]);
  });
});

describe('Summit Peak', () => {
  it('Start opens the demo fight, and Resume opens the saved fight with the same board', () => {
    const demo = render(wrap(<LabMode onExit={() => {}} demo />));
    expect(demo.getByTestId('lab-fight-screen')).toBeTruthy();
    demo.unmount();
    expect(loadLabRun()).toBeNull();

    const { run, fight } = startLabFloor(createLabRunForFighter('Corgi', 12));
    saveLabRun(run, fight);
    const back = render(wrap(<LabMode onExit={() => {}} resume />));
    expect(back.getByTestId('lab-fight-screen')).toBeTruthy();
    expect(loadLabRun()?.fight?.board.map(c => c.id)).toEqual(fight.board.map(c => c.id));
    back.unmount();
  });
});

describe('Reset Game', () => {
  const played = () => {
    winSummit({ runId: 'r', seed: 4, fighter: 'Sly Fox', difficulty: 'standard' });
    const { run, fight } = startLabFloor(createLabRunForFighter('Corgi', 12));
    saveLabRun(run, fight);
    WardrobeStorage.equip('Orange Tabby', 'hat', 'propeller_beanie');
    SoundStorage.set(false);
  };

  it('asks first, and keeps everything on CANCEL', () => {
    played();
    const onResetGame = jest.fn(), view = render(wrap(<SettingsSheet visible onClose={() => {}} onResetGame={onResetGame} />));
    fireEvent.press(view.getByTestId('options-reset-game'));
    fireEvent.press(view.getByTestId('options-reset-cancel'));
    expect([onResetGame.mock.calls.length, loadSummitProgress().items, loadLabRun()?.run.fighter]).toEqual([0, ['lightning-tail'], 'Corgi']);
  });

  it('START OVER leaves a new player, and keeps the sound setting', () => {
    played();
    const onResetGame = jest.fn(), view = render(wrap(<SettingsSheet visible onClose={() => {}} onResetGame={onResetGame} />));
    fireEvent.press(view.getByTestId('options-reset-game'));
    fireEvent.press(view.getByTestId('options-reset-confirm'));
    expect([onResetGame.mock.calls.length, isNewPlayer(), loadLabRun(), WardrobeStorage.get('Orange Tabby').hat, SoundStorage.get()]).toEqual([1, true, null, null, false]);
    expect(view.getByTestId('options-reset-done')).toBeTruthy();
  });

  it('moves a game with a code from the same sheet', () => {
    played();
    const view = render(wrap(<SettingsSheet visible onClose={() => {}} />));
    fireEvent.press(view.getByTestId('options-backup-export'));
    const code = view.getByTestId('options-backup-code').props.children as string;
    fireEvent.press(view.getByTestId('options-backup-restore-toggle'));
    fireEvent.changeText(view.getByTestId('options-backup-input'), 'TRIOEVO2:nope');
    fireEvent.press(view.getByTestId('options-backup-import'));
    expect(view.getByTestId('options-backup-error')).toBeTruthy();
    fireEvent.changeText(view.getByTestId('options-backup-input'), code);
    fireEvent.press(view.getByTestId('options-backup-import'));
    expect(view.getByTestId('options-backup-success')).toBeTruthy();
    expect(loadSummitProgress().items).toEqual(['lightning-tail']);
  });
});
