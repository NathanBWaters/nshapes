/** Three cards fit on every phone: a screen steps down to smaller cards until they do, and no further. */
import { act, renderHook } from '@testing-library/react-native';
import type { LayoutChangeEvent } from 'react-native';
import { CARD_DENSITIES, nextDensity, useFitDensity, type CardDensity } from '@/lab/useFitDensity';

const room = (height: number) => ({ nativeEvent: { layout: { height, width: 320, x: 0, y: 0 } } }) as LayoutChangeEvent;

describe('cards that fit the room', () => {
  it('goes one size down only when the cards are taller than the room', () => {
    expect(nextDensity('roomy', 500, 520)).toBe('roomy');
    expect(nextDensity('roomy', 521, 520)).toBe('roomy');
    expect(nextDensity('roomy', 522, 520)).toBe('compact');
    expect(nextDensity('tight', 900, 520)).toBe('tight');
    expect(nextDensity('roomy', 522, 0)).toBe('roomy');
  });

  it('stops at the first size that fits, and waits for new heights before it goes further', () => {
    const tall: Record<CardDensity, number> = { grand: 900, roomy: 640, compact: 560, snug: 500, tight: 430 };
    const { result } = renderHook(() => useFitDensity('roomy', '320x568'));
    act(() => result.current.fit.onLayout(room(520)));
    act(() => result.current.fit.onContentSizeChange(320, tall.roomy));
    expect(result.current.density).toBe('compact');
    // The room is told again before the smaller cards are measured: the old height does not count twice.
    act(() => result.current.fit.onLayout(room(520)));
    expect(result.current.density).toBe('compact');
    act(() => result.current.fit.onContentSizeChange(320, tall.compact));
    expect(result.current.density).toBe('snug');
    act(() => result.current.fit.onContentSizeChange(320, tall.snug));
    expect(result.current.density).toBe('snug');
  });

  it('starts again when the phone is turned', () => {
    const { result, rerender } = renderHook(({ place }: { place: string }) => useFitDensity('roomy', place), { initialProps: { place: 'up' } });
    act(() => result.current.fit.onLayout(room(400)));
    act(() => result.current.fit.onContentSizeChange(320, 600));
    expect(result.current.density).toBe('compact');
    rerender({ place: 'side' });
    expect(result.current.density).toBe('roomy');
    expect(CARD_DENSITIES[0]).toBe('grand');
  });
});
