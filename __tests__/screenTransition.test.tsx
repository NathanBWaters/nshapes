/**
 * The shared screen change (src/components/ScreenTransition.tsx): mounts the
 * target screen immediately with zero blocked exit-before-mount dead air, never
 * stalls taps (`pointerEvents="auto"`), and lets the latest rapid change win.
 */
import React from 'react';
import { Text, View } from 'react-native';
import { act, render } from '@testing-library/react-native';
import Animated from 'react-native-reanimated';
import { AnimatedDisclosure } from '@/adventure/components/ui';
import { MotionModal } from '@/components/MotionModal';
import {
  SCREEN_INSTANT,
  useModalMotion,
  useScreenTransition,
  type ScreenTransitionControl,
} from '@/components/ScreenTransition';
import { MODAL_MOTION, MS, exitMs } from '@/utils/motion';

let control: ScreenTransitionControl;
const Host: React.FC<{
  instant: boolean;
  screen: string;
  axis?: 'x' | 'y';
  durationMs?: number;
}> = ({ instant, screen, axis, durationMs }) => {
  control = useScreenTransition({ instant, axis, durationMs });
  return (
    <Animated.View style={control.style} pointerEvents={control.leaving ? 'none' : 'auto'} testID="layer">
      <Text>{screen}</Text>
    </Animated.View>
  );
};

/** A screen that holds its own state, changed through the transition */
const App: React.FC<{ instant: boolean; axis?: 'x' | 'y'; durationMs?: number }> = ({
  instant,
  axis,
  durationMs,
}) => {
  const [screen, setScreen] = React.useState('map');
  (globalThis as { __go?: (s: string) => void }).__go = (s: string) => control.go(() => setScreen(s), 1);
  return (
    <View>
      <Host instant={instant} screen={screen} axis={axis} durationMs={durationMs} />
    </View>
  );
};
const go = (s: string) => (globalThis as unknown as { __go: (s: string) => void }).__go(s);

describe('ScreenTransition', () => {
  afterEach(() => jest.useRealTimers());

  it('is instant under jest, so screen tests can look for the next screen at once', () => {
    expect(SCREEN_INSTANT).toBe(true);
    const view = render(<App instant />);
    act(() => go('camp'));
    expect(view.getByText('camp')).toBeTruthy();
  });

  it('played for real: mounts target immediately with zero blocked pointerEvents dead air and latest rapid change wins', () => {
    jest.useFakeTimers();
    const view = render(<App instant={false} />);
    act(() => go('camp'));
    // Target screen mounts immediately on the tap tick — zero 120–160ms exit-before-mount dead air
    expect(view.getByText('camp')).toBeTruthy();
    expect(view.queryByText('map')).toBeNull();
    expect(view.getByTestId('layer').props.pointerEvents).toBe('auto');
    // A second rapid change immediately supersedes the first without waiting on timers
    act(() => go('fight'));
    expect(view.queryByText('camp')).toBeNull();
    expect(view.getByText('fight')).toBeTruthy();
    expect(view.getByTestId('layer').props.pointerEvents).toBe('auto');
  });

  it('supports snappy vertical section transitions (Camp hub ↔ tabs) with 0ms mount delay and <= 120ms enter', () => {
    jest.useFakeTimers();
    const view = render(<App instant={false} axis="y" durationMs={MS.feedback} />);
    act(() => go('armory'));
    expect(view.getByText('armory')).toBeTruthy();
    expect(view.getByTestId('layer').props.pointerEvents).toBe('auto');
    expect(MS.feedback).toBeLessThanOrEqual(120);
  });
});

const ModalHost: React.FC<{ visible: boolean; instant?: boolean; sheet?: boolean }> = ({
  visible,
  instant,
  sheet,
}) => {
  const modal = useModalMotion(visible, { instant, sheet });
  if (!modal.rendered) return null;
  return (
    <MotionModal visible={modal.rendered} interactive={!modal.closing} transparent>
      <Animated.View testID="modal-backdrop" style={modal.backdropStyle} pointerEvents={modal.closing ? 'none' : 'auto'}>
        <Animated.View testID="modal-panel" style={modal.panelStyle}>
          <Animated.View testID="modal-content" style={modal.contentStyle}>
            <Text>Modal Body</Text>
          </Animated.View>
        </Animated.View>
      </Animated.View>
    </MotionModal>
  );
};

describe('useModalMotion', () => {
  afterEach(() => jest.useRealTimers());

  it('mounts and unmounts immediately under jest (instant mode)', () => {
    const view = render(<ModalHost visible={false} instant />);
    expect(view.queryByTestId('modal-panel')).toBeNull();
    view.rerender(<ModalHost visible instant />);
    expect(view.getByTestId('modal-panel')).toBeTruthy();
    expect(view.getByText('Modal Body')).toBeTruthy();
    view.rerender(<ModalHost visible={false} instant />);
    expect(view.queryByTestId('modal-panel')).toBeNull();
  });

  it('played for real: disables pointerEvents immediately on exit while staying mounted until exit finishes', () => {
    jest.useFakeTimers();
    const view = render(<ModalHost visible instant={false} sheet />);
    expect(view.getByTestId('modal-panel')).toBeTruthy();
    expect(view.getByTestId('modal-backdrop').props.pointerEvents).toBe('auto');

    view.rerender(<ModalHost visible={false} instant={false} sheet />);
    // Immediately non-interactive & hidden from accessibility on frame 0 of exit so taps pass through
    expect(view.queryByTestId('modal-panel')).toBeNull();
    expect(
      view.getByTestId('modal-backdrop', { includeHiddenElements: true }).props.pointerEvents
    ).toBe('none');
    // Still mounted during exit choreography (content leaves first, then panel collapses)
    act(() => { jest.advanceTimersByTime(MODAL_MOTION.exitContentLeadMs); });
    expect(view.getByTestId('modal-panel', { includeHiddenElements: true })).toBeTruthy();
    expect(
      view.getByTestId('modal-backdrop', { includeHiddenElements: true }).props.pointerEvents
    ).toBe('none');

    // Unmounts once full sheet exit window completes
    act(() => { jest.advanceTimersByTime(MODAL_MOTION.sheetExitMs + 40); });
    expect(view.queryByTestId('modal-panel', { includeHiddenElements: true })).toBeNull();
  });

  it('cancels pending unmount when reopened mid-exit', () => {
    jest.useFakeTimers();
    const view = render(<ModalHost visible instant={false} />);
    view.rerender(<ModalHost visible={false} instant={false} />);
    expect(
      view.getByTestId('modal-backdrop', { includeHiddenElements: true }).props.pointerEvents
    ).toBe('none');
    act(() => { jest.advanceTimersByTime(MODAL_MOTION.exitContentLeadMs); });
    view.rerender(<ModalHost visible instant={false} />);
    expect(view.getByTestId('modal-backdrop').props.pointerEvents).toBe('auto');
    act(() => { jest.advanceTimersByTime(MODAL_MOTION.sheetExitMs + 100); });
    expect(view.getByTestId('modal-panel')).toBeTruthy();
  });
});

describe('AnimatedDisclosure', () => {
  afterEach(() => jest.useRealTimers());

  it('keeps children mounted through exit choreography before unmounting and cancels exit on reopen', () => {
    jest.useFakeTimers();
    const onExited = jest.fn();
    const view = render(
      <AnimatedDisclosure visible instant={false} testID="disc" onExited={onExited}>
        <Text>Details</Text>
      </AnimatedDisclosure>
    );
    expect(view.getByText('Details')).toBeTruthy();
    expect(view.getByTestId('disc').props.pointerEvents).toBe('auto');

    // Begin exit: stays mounted with pointerEvents="none" until exit duration finishes
    view.rerender(
      <AnimatedDisclosure visible={false} instant={false} testID="disc" onExited={onExited}>
        <Text>Details</Text>
      </AnimatedDisclosure>
    );
    expect(view.getByText('Details')).toBeTruthy();
    expect(view.getByTestId('disc').props.pointerEvents).toBe('none');
    expect(onExited).not.toHaveBeenCalled();

    // Reopen mid-exit cancels unmount cleanly
    act(() => { jest.advanceTimersByTime(Math.floor(exitMs(MS.feedback) / 2)); });
    view.rerender(
      <AnimatedDisclosure visible instant={false} testID="disc" onExited={onExited}>
        <Text>Details</Text>
      </AnimatedDisclosure>
    );
    act(() => { jest.advanceTimersByTime(MS.quick); });
    expect(view.getByText('Details')).toBeTruthy();
    expect(onExited).not.toHaveBeenCalled();

    // Full exit unmounts cleanly and fires onExited once
    view.rerender(
      <AnimatedDisclosure visible={false} instant={false} testID="disc" onExited={onExited}>
        <Text>Details</Text>
      </AnimatedDisclosure>
    );
    act(() => { jest.advanceTimersByTime(exitMs(MS.feedback) + 64); });
    expect(view.queryByText('Details')).toBeNull();
    expect(onExited).toHaveBeenCalledTimes(1);
  });
});
