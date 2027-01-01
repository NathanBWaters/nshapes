/**
 * Animation-principle & accessibility guardrails for Fight FX, Cards, Combat HUD,
 * and Feedback components (Wave 2 Lane 1: fix-fight-fx).
 */
import React from 'react';
import { fireEvent,render } from '@testing-library/react-native';
import * as screenTransition from '@/components/ScreenTransition';
import { fxClock,setBulletTime } from '@/fx/clock';
import { CoopCageOverlay } from '@/coop/components/CoopCageOverlay';

jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgTags());
jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconTestIdText());

describe('Fight FX & Combat HUD 12-Principles Guardrails', () => {
  beforeEach(() => {
    fxClock.slow = 1;
    setBulletTime(false);
  });

  afterEach(() => {
    fxClock.slow = 1;
    setBulletTime(false);
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it('drops pointerEvents and blocks Cheer taps while CoopCageOverlay is closing', () => {
    jest.spyOn(screenTransition, 'useModalMotion').mockReturnValue({
      rendered: true,
      closing: true,
      backdropStyle: { opacity: 0.5 },
      panelStyle: { opacity: 0.5, transform: [{ translateY: 4 }, { scale: 0.96 }] },
      contentStyle: { opacity: 0.5, transform: [{ translateY: 2 }] },
    });
    const onCheer = jest.fn();
    const cage = render(<CoopCageOverlay visible={false} friends="Mochi" many={false} onCheer={onCheer} />);
    expect(cage.getByTestId('coop-cage-overlay').props.pointerEvents).toBe('none');
    fireEvent.press(cage.getByTestId('coop-cage-cheer-btn'));
    expect(onCheer).not.toHaveBeenCalled();
    cage.unmount();
  });
});
