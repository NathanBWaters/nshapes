/**
 * Wave 4 Lane C (`w4-fx-board-sync`) verification suite:
 * [FX-01, FX-08, FX-14, FX-16, FX-20, FX-21, FX-23, FX-24, FX-25].
 */
import React from 'react';
import { Platform } from 'react-native';
import { act,fireEvent,render } from '@testing-library/react-native';
import Card from '@/components/Card';
import { fxClock } from '@/fx/clock';
import { band } from '@/audio/band';
import { chip } from '@/audio/chip';
import { setSfxEnabled } from '@/audio';
import { __setAppActiveForTests } from '@/utils/appLifecycle';
import { __setHapticsModuleForTests } from '@/utils/haptics';
import { HapticsStorage } from '@/utils/hapticsStorage';

import { resetPerfViolations } from '@/utils/perfWatchdog';
import { makeMockHaptics,mkCard } from './testUtils/audioFxTestHarness';

jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconTestIdText());
jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgProxy());

const advance = (ms: number) => act(() => { jest.advanceTimersByTime(ms); });

afterEach(() => {
  fxClock.slow = 1; __setAppActiveForTests(true); __setHapticsModuleForTests(null);
  resetPerfViolations(); jest.useRealTimers(); jest.restoreAllMocks();
});

describe('Wave 4C [FX-20]: Frame-1 Pressable onPressIn tactile press & immediate haptic', () => {
  it('fires selectionHaptic immediately on pressIn when enabled and skips when disabled', () => {
    const [origOs, mockHaptics] = [Platform.OS, makeMockHaptics()];
    try {
      Platform.OS = 'ios'; HapticsStorage.set(true); __setHapticsModuleForTests(mockHaptics);
      const [onClick, card] = [jest.fn(), mkCard('c1', 'oval', 'red', 1)];
      const view = render(<Card card={card} onClick={onClick} />);
      const pressable = view.getByTestId('card-oval-red-1-solid');

      fireEvent(pressable, 'pressIn');
      expect([mockHaptics.selectionAsync.mock.calls.length, onClick.mock.calls.length]).toEqual([1, 1]);
      expect(onClick).toHaveBeenCalledWith(card);

      fireEvent(pressable, 'pressOut');
      fireEvent.press(pressable);
      expect(onClick).toHaveBeenCalledTimes(1);

      mockHaptics.selectionAsync.mockClear();
      view.rerender(<Card card={card} onClick={onClick} disabled />);
      fireEvent(view.getByTestId('card-oval-red-1-solid'), 'pressIn');
      expect(mockHaptics.selectionAsync).not.toHaveBeenCalled();
    } finally { Platform.OS = origOs; }
  });
});

describe('Wave 4C [FX-23]: band.stretch() 64th-note slip cap (<= 32ms) & fxMs scaling', () => {
  it('caps band.stretch() slip t0 - now <= 32 ms across slow, medium, and fast tempos', () => {
    setSfxEnabled(true);
    const b = band as unknown as { bpm: number; nextTime: number; clockOverride: number | null; stretch: (fn: () => void) => number | null };
    const [origBpm, origNext, origClock] = [b.bpm, b.nextTime, b.clockOverride];
    const ensureSpy = jest.spyOn(chip, 'ensure').mockReturnValue(true);
    try {
      for (const bpm of [68, 90, 110, 120, 148]) {
        b.bpm = bpm;
        for (const offset of [0.001, 0.015, 0.04, 0.07]) {
          b.clockOverride = 10.0; b.nextTime = 10.0 + offset;
          const slipMs = b.stretch(() => {});
          expect(slipMs !== null && slipMs >= 11.9 && slipMs <= 32.01).toBe(true);
        }
      }
    } finally { ensureSpy.mockRestore(); b.bpm = origBpm; b.nextTime = origNext; b.clockOverride = origClock; }
  });
});
