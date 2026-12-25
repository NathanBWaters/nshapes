/** The Set's total in the middle of the board: `src/lab/bigNumber.ts` and `LabBigNumber.tsx`. */
import React from 'react';
import { act, render } from '@testing-library/react-native';
import { bigHeat, bigKick, layoutNumerals, NUMERAL_MAX, NUMERAL_MIN, numeralSize, rollValues, type BigNumberState } from '@/lab/bigNumber';
import { NO_COMBO } from '@/lab/combo';
import { LabBigNumber } from '@/lab/LabBigNumber';

const BOARD = { x: 0, y: 200, w: 390, h: 600 };
const state = (over: Partial<BigNumberState> = {}): BigNumberState => ({
  id: 1, beat: 0, total: 40, coins: 0, combo: NO_COMBO, share: 0.1, final: false, best: false, ko: false, holdMs: 600, leaving: false, ...over,
});

describe('how hot, how big, how hard', () => {
  it('gets hotter with the share of the foe a Set takes', () => {
    expect([0, 0.07, 0.08, 0.15, 0.25, 0.4, 2].map(bigHeat)).toEqual([0, 0, 1, 2, 3, 4, 4]);
  });

  it('grows on every hit until it is white-hot, and never past that', () => {
    const sizes = [0, 0.02, 0.05, 0.1, 0.2, 0.3, 0.4].map(numeralSize);
    sizes.slice(1).forEach((size, i) => expect(size).toBeGreaterThan(sizes[i]));
    expect(sizes[0]).toBe(NUMERAL_MIN);
    expect(numeralSize(5)).toBe(NUMERAL_MAX);
  });

  it('is thrown further by a bigger hit, and only nudged by a step without damage', () => {
    expect(bigKick(0)).toBeLessThan(bigKick(0.01));
    expect(bigKick(0.01)).toBeLessThan(bigKick(0.1));
    expect(bigKick(3)).toBe(bigKick(1));
  });

  it('rolls upward only and always ends on the real total', () => {
    const values = rollValues(41, 396, 5);
    expect(values).toHaveLength(5);
    expect([...values].sort((a, b) => a - b)).toEqual(values);
    expect(values[4]).toBe(396);
    expect(rollValues(50, 50, 5)).toEqual([50]);
  });

  it('keeps a numeral\'s tilt when the number gains a digit on the left', () => {
    const tilts = (n: number) => layoutNumerals(n).glyphs.filter(g => g.char !== ',').map(g => g.tilt);
    expect(tilts(1934).slice(1)).toEqual(tilts(934));
    expect(layoutNumerals(1934).glyphs.map(g => g.char).join('')).toBe('1,934');
  });
});

describe('LabBigNumber', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  const show = (over: Partial<BigNumberState>, props: { covered?: boolean; reduced?: boolean } = {}) => {
    const calls = { gone: jest.fn(), land: jest.fn(), slam: jest.fn() };
    const view = (s: BigNumberState, covered = props.covered ?? false) => (
      <LabBigNumber state={s} board={BOARD} homeOf={() => ({ x: 10, y: 160, w: 70, h: 30 })} onSlam={calls.slam} onLand={calls.land}
        onGone={calls.gone} covered={covered} reduced={props.reduced ?? false} />
    );
    const screen = render(view(state(over)));
    return { ...calls, screen, update: (next: Partial<BigNumberState>, covered?: boolean) => screen.rerender(view(state(next), covered)) };
  };
  const pass = (ms: number) => act(() => { jest.advanceTimersByTime(ms); });

  it('stays while the chain plays, then slams, waits, and lands in the "last Set" chip', () => {
    const t = show({});
    pass(3000);
    expect(t.gone).not.toHaveBeenCalled();
    t.update({ beat: 1, total: 90, share: 0.2, final: true });
    pass(200);
    expect(t.slam).toHaveBeenCalledWith(2);
    pass(300);
    expect(t.gone).not.toHaveBeenCalled();
    pass(500);
    expect(t.land).toHaveBeenCalledTimes(1);
    expect(t.gone).toHaveBeenCalledWith(1);
  });

  it('gets out of the way at once when the board is touched, or when something covers the board', () => {
    const touched = show({ final: true });
    touched.update({ final: true, leaving: true });
    pass(300);
    expect(touched.gone).toHaveBeenCalledTimes(1);
    const covered = show({ final: true });
    covered.update({ final: true }, true);
    pass(300);
    expect(covered.gone).toHaveBeenCalledTimes(1);
  });

  it('leaves the shaking to the slow motion on a finishing blow', () => {
    const t = show({ final: true, ko: true });
    pass(900);
    expect(t.slam).not.toHaveBeenCalled();
    expect(t.land).not.toHaveBeenCalled();
    expect(t.gone).toHaveBeenCalledTimes(1);
  });

  it('says the total and the best Set, and shows the whole number at once with reduced motion', () => {
    const t = show({ total: 1934, final: true, best: true, share: 0.5 }, { reduced: true });
    expect(t.screen.getByTestId('lab-chain-total').props.accessibilityLabel).toBe('1934 damage. Your best Set');
    expect(t.screen.getByTestId('lab-chain-best')).toBeTruthy();
    pass(200);
    expect(t.slam).not.toHaveBeenCalled();
  });
});
