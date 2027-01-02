/** What stands around the board in a fight, and the break: docs/plans/2027-01-01-calm-fight-design.md. */
import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import { LabMode } from '@/lab/LabMode';
import { LabPausePage } from '@/lab/LabPausePage';
import { sayClock } from '@/lab/LabFightBar';
import { createLabRunForFighter, startLabFloor } from '@/lab/engine';
import { FOE_WARNS_SECS, foeWarning } from '@/lab/foeNow';
import { markDemoDone } from '@/lab/progress';
import { clearLabRun, saveLabRun } from '@/lab/runSave';
import type { LabFightState } from '@/lab/types';
import { __setAppActiveForTests } from '@/utils/appLifecycle';
import { FastChainsStorage } from '@/utils/fxSettingsStorage';
import { storage } from '@/utils/storage';
import { wrapSafeArea as wrap } from './testUtils/mockPresets';

jest.mock('@react-native-async-storage/async-storage', () => require('./testUtils/mockPresets').mockAsyncStorage());
jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgProxy());
jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconText());
jest.mock('@/audio', () => require('./testUtils/mockPresets').mockAudioProxy());
jest.mock('@/components/fighters', () => require('./testUtils/mockPresets').mockFighterView());
jest.mock('@/components/enemies', () => require('./testUtils/mockPresets').mockEnemyView());

const noop = () => undefined;
type Screen = ReturnType<typeof render>;
const clockOf = (ui: Screen): string => ui.getByTestId('lab-clock').props.accessibilityLabel;
const later = (ms: number) => act(() => { jest.advanceTimersByTime(ms); });

/** A climb in the middle of floor 3, as the menu brings it back. */
const openFight = () => {
  const { run, fight } = startLabFloor({ ...createLabRunForFighter('Panda', 7, { difficulty: 'standard' }), floor: 3, coins: 41 });
  saveLabRun(run, fight);
  const ui = render(wrap(<LabMode onExit={noop} resume />));
  later(1200);
  return { ui, fight };
};

beforeEach(() => {
  jest.useFakeTimers();
  __setAppActiveForTests(true);
  storage.clearAll();
  clearLabRun();
  markDemoDone();
});
afterEach(() => { act(() => { jest.runOnlyPendingTimers(); }); jest.useRealTimers(); __setAppActiveForTests(true); });

describe('the top of a fight', () => {
  it('has the break, the build, the clock, the hint, the hearts and the health of the foe, and nothing else', () => {
    const { ui, fight } = openFight();
    for (const id of ['lab-pause', 'lab-open-build', 'lab-clock', 'lab-hint-btn', 'lab-hearts', 'lab-enemy-hp']) expect([id, Boolean(ui.queryByTestId(id))]).toEqual([id, true]);
    for (const id of ['lab-gear-rail', 'lab-speed-toggle', 'lab-quick-mute', 'lab-rule-btn', 'lab-fight-exit', 'lab-squad-progress']) expect([id, ui.queryByTestId(id)]).toEqual([id, null]);
    expect(ui.queryByText(fight.enemy.name)).toBeNull();
    fireEvent.press(ui.getByTestId('lab-enemy-stage-btn'));
    expect(ui.getByText(fight.enemy.name)).toBeTruthy();
  });

  it('says the time as minutes and seconds', () => {
    expect([0, 9, 60, 65, 131].map(sayClock)).toEqual(['0:00', '0:09', '1:00', '1:05', '2:11']);
  });

  it('warns of a foe that is about to hurt you, and only then', () => {
    const { run, fight } = startLabFloor({ ...createLabRunForFighter('Sleepy Sloth', 337, { difficulty: 'standard' }), floor: 6, selectedBossSlug: 'void-maw-omega' });
    const at = (ms: number): LabFightState => ({ ...fight, elapsedMs: ms });
    expect(foeWarning(at(0), run)).toBeNull();
    const first = Array.from({ length: 120 }, (_, s) => foeWarning(at(s * 1000), run)).find(Boolean);
    expect(first?.text).toBe(`Find a Match! −2♥ in ${FOE_WARNS_SECS}`);
  });
});

describe('the break', () => {
  it('stops the clock, hides the cards, and goes on where it stopped', () => {
    const { ui, fight } = openFight();
    expect(ui.queryAllByTestId('card-back')).toHaveLength(0);
    later(3000);
    fireEvent.press(ui.getByTestId('lab-pause'));
    later(400);
    const then = clockOf(ui);
    expect(ui.getByText('Paused')).toBeTruthy();
    expect(ui.queryAllByTestId('card-back')).toHaveLength(fight.board.length);
    later(20000);
    expect(clockOf(ui)).toBe(then);
    fireEvent.press(ui.getByTestId('lab-pause-go'));
    later(3000);
    expect(ui.queryByText('Paused')).toBeNull();
    expect(ui.queryAllByTestId('card-back')).toHaveLength(0);
    expect(clockOf(ui)).not.toBe(then);
  });

  it('gives no free look while the build is open either', () => {
    const { ui, fight } = openFight();
    fireEvent.press(ui.getByTestId('lab-open-build'));
    later(400);
    const then = clockOf(ui);
    later(10000);
    expect(clockOf(ui)).toBe(then);
    expect(ui.queryAllByTestId('card-back')).toHaveLength(fight.board.length);
  });

  it('comes by itself when somebody looks away from the app', () => {
    const { ui } = openFight();
    act(() => { __setAppActiveForTests(false); });
    act(() => { __setAppActiveForTests(true); });
    expect(ui.getByText('Paused')).toBeTruthy();
  });

  it('does not stack Pause over Hero ? Info when backgrounding the app', () => {
    const { ui } = openFight();
    fireEvent.press(ui.getByTestId('lab-fighter-stage-btn'));
    fireEvent.press(ui.getByTestId('lab-inspect-hero-why'));
    expect(ui.getByTestId('lab-item-explain')).toBeTruthy();

    act(() => { __setAppActiveForTests(false); });
    act(() => { __setAppActiveForTests(true); });
    expect(ui.queryByTestId('lab-pause-page')).toBeNull();
    expect(ui.getByTestId('lab-item-explain')).toBeTruthy();
    ui.unmount();
  });

  it('keeps the speed somebody picked', () => {
    const { ui } = openFight();
    fireEvent.press(ui.getByTestId('lab-pause'));
    fireEvent.press(ui.getByTestId('lab-speed-toggle'));
    expect(FastChainsStorage.get()).toBe(true);
    expect(ui.getByText('2×')).toBeTruthy();
  });

  it('with friends is a menu, and says that the clock runs on', () => {
    const page = (clockRuns: boolean) => render(wrap(
      <LabPausePage open onClose={noop} onSettings={noop} onLeave={noop} floor={2} hero="Panda" traits={['color', 'shape']} clockRuns={clockRuns} topInset={0} bottomInset={0} />));
    const friends = page(true);
    for (const text of ['Menu', 'The clock is still running!', 'Leave']) expect(friends.getByText(text)).toBeTruthy();
    for (const text of ['Paused', 'Your climb is saved.']) expect(friends.queryByText(text)).toBeNull();
    friends.unmount();
    const alone = page(false);
    for (const text of ['Paused', 'Main menu', 'Your climb is saved.']) expect(alone.getByText(text)).toBeTruthy();
    expect(alone.queryByText('The clock is still running!')).toBeNull();
  });
});
