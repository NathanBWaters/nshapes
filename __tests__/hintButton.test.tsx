import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import HintButton, { DEFAULT_HINT_COOLDOWN_MS } from '@/components/HintButton';

jest.mock('@/components/Icon', () => {
  const ReactActual = require('react');
  const { View: RNView, Text: RNText } = require('react-native');
  return {
    __esModule: true,
    default: ({ name }: { name: string }) =>
      ReactActual.createElement(
        RNView,
        { testID: `icon-${name}` },
        ReactActual.createElement(RNText, null, name)
      ),
  };
});

describe('HintButton 8-second cooldown UI', () => {
  it('renders bright ready state with no cooldown badge when ready', () => {
    const onPress = jest.fn();
    const view = render(
      <HintButton
        testID="run-hint"
        cooldownTestID="run-hint-cooldown"
        hints={3}
        disabled={false}
        cooldownMs={0}
        cooldownTotalMs={DEFAULT_HINT_COOLDOWN_MS}
        onPress={onPress}
      />
    );

    const btn = view.getByTestId('run-hint');
    expect(btn.props.accessibilityState?.disabled).toBe(false);
    expect(view.queryByTestId('run-hint-cooldown')).toBeNull();
    expect(view.getByText('3')).toBeTruthy();

    fireEvent.press(btn);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('shows darkened disabled state and top-right countdown badge while cooling down with hints remaining', () => {
    const onPress = jest.fn();
    const view = render(
      <HintButton
        testID="run-hint"
        cooldownTestID="run-hint-cooldown"
        hints={2}
        disabled
        cooldownMs={7400}
        cooldownTotalMs={DEFAULT_HINT_COOLDOWN_MS}
        onPress={onPress}
      />
    );

    const btn = view.getByTestId('run-hint');
    expect(btn.props.accessibilityState?.disabled).toBe(true);
    expect(btn.props.accessibilityLabel).toContain('8 seconds left');
    expect(view.getByTestId('run-hint-cooldown')).toHaveTextContent('8s');
    expect(view.getByText('2')).toBeTruthy();

    fireEvent.press(btn);
    expect(onPress).not.toHaveBeenCalled();
  });

  it('hides the countdown badge when 0 hints remain so it never implies auto-recharge', () => {
    const view = render(
      <HintButton
        testID="run-hint"
        cooldownTestID="run-hint-cooldown"
        hints={0}
        disabled
        cooldownMs={6000}
        cooldownTotalMs={DEFAULT_HINT_COOLDOWN_MS}
        onPress={jest.fn()}
      />
    );

    expect(view.getByTestId('run-hint').props.accessibilityState?.disabled).toBe(true);
    expect(view.queryByTestId('run-hint-cooldown')).toBeNull();
    expect(view.getByText('0')).toBeTruthy();
  });

  it('keeps Free Play Hide toggle clickable while an active hint is lit on the board', () => {
    const onClear = jest.fn();
    const view = render(
      <HintButton
        testID="freeplay-hint-btn"
        cooldownTestID="freeplay-hint-cooldown"
        hints={2}
        disabled={false}
        cooldownMs={6500}
        cooldownTotalMs={DEFAULT_HINT_COOLDOWN_MS}
        activeHideLabel
        variant="freeplay"
        onPress={onClear}
      />
    );

    const btn = view.getByTestId('freeplay-hint-btn');
    expect(btn.props.accessibilityState?.disabled).toBe(false);
    expect(view.getByText('Hide')).toBeTruthy();
    expect(view.queryByTestId('freeplay-hint-cooldown')).toBeNull();

    fireEvent.press(btn);
    expect(onClear).toHaveBeenCalledTimes(1);
  });
});
