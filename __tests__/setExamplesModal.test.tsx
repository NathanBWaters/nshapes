import React from 'react';
import { render, fireEvent, act } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import SetExamplesModal from '@/adventure/components/SetExamplesModal';
import AdventureRun from '@/adventure/components/AdventureRun';
import {
  SET_EXAMPLE_GUIDES,
  demoCardToCard,
  describeExampleRow,
  type SetExampleGuideId,
} from '@/adventure/data/setExamples';
import { getLevel } from '@/adventure/data/levels';
import { COACH_KEYS, createNewSave, createSaveBefore, markCoachMarkSeen } from '@/adventure/progress';
import { isValidCombination } from '@/utils/gameUtils';

jest.mock('@/utils/storage', () => ({
  storage: {
    getString: () => undefined,
    set: () => undefined,
    remove: () => undefined,
  },
}));

jest.mock('@/audio', () => {
  const band = new Proxy({}, { get: (_t, key) => (key === 'inFight' ? false : () => undefined) });
  return { sfx: () => undefined, music: band, band, setMusicEnabled: () => undefined, setSfxOverride: () => undefined };
});

jest.mock('@/hooks/useGuardedFrameCallback', () => ({
  useGuardedFrameCallback: () => ({ setActive: () => undefined, isActive: false, callbackId: -1 }),
}));

jest.mock('@/components/fighters', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  return {
    FighterAvatar: ({ testID, character }: { testID?: string; character: string }) =>
      ReactActual.createElement(View, { testID, accessibilityLabel: `fighter-avatar-${character}` }),
  };
});

jest.mock('@/components/enemies', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  return {
    EnemyAvatar: ({ testID, enemy }: { testID?: string; enemy?: { name?: string } }) =>
      ReactActual.createElement(View, { testID, accessibilityLabel: `enemy-avatar-${enemy?.name ?? 'foe'}` }),
  };
});

jest.mock('@/components/weapons', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  return {
    WeaponAvatar: ({ testID, weapon }: { testID?: string; weapon?: { name?: string } }) =>
      ReactActual.createElement(View, { testID, accessibilityLabel: `weapon-avatar-${weapon?.name ?? 'weapon'}` }),
  };
});

jest.mock('@/components/Icon', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  const MockIcon = ({ name }: { name: string }) =>
    ReactActual.createElement(View, { accessibilityLabel: `icon-${name}` });
  return { __esModule: true, default: MockIcon, Icon: MockIcon };
});

jest.mock('react-native-svg', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  const makeSvgMock = (name: string) => {
    const Comp = (props: Record<string, unknown>) =>
      ReactActual.createElement(View, props, props?.children as React.ReactNode);
    Comp.displayName = name;
    return Comp;
  };
  const SvgRoot = makeSvgMock('Svg');
  return new Proxy(
    { __esModule: true, default: SvgRoot, Svg: SvgRoot } as Record<string, unknown>,
    {
      get(target, prop: string) {
        if (!(prop in target)) target[prop] = makeSvgMock(String(prop));
        return target[prop];
      },
    }
  );
});

const INSETS = {
  frame: { x: 0, y: 0, width: 375, height: 667 },
  insets: { top: 20, left: 0, right: 0, bottom: 20 },
};

const wrap = (node: React.ReactElement) => (
  <SafeAreaProvider initialMetrics={INSETS}>{node}</SafeAreaProvider>
);

describe('Visual Match Examples data integrity', () => {
  const GUIDE_IDS: readonly SetExampleGuideId[] = ['color', 'shape', 'combine', 'number'];

  it('every guide has exactly 3 valid matches followed by 2 invalid picks verified by isValidCombination', () => {
    for (const id of GUIDE_IDS) {
      const guide = SET_EXAMPLE_GUIDES[id];
      expect(guide.rows).toHaveLength(5);

      const validRows = guide.rows.slice(0, 3);
      const invalidRows = guide.rows.slice(3, 5);

      for (const row of validRows) {
        expect(row.valid).toBe(true);
        const cards = row.cards.map((c, idx) => demoCardToCard(c, `${row.id}-${idx}`));
        expect(isValidCombination(cards, [...guide.attributes]).isValid).toBe(true);
      }

      for (const row of invalidRows) {
        expect(row.valid).toBe(false);
        const cards = row.cards.map((c, idx) => demoCardToCard(c, `${row.id}-${idx}`));
        expect(isValidCombination(cards, [...guide.attributes]).isValid).toBe(false);
      }
    }
  });

  it('matches each 1-1 phase board visually and teaches all key valid/invalid patterns', () => {
    // Phase 1 (color): all Circles
    for (const row of SET_EXAMPLE_GUIDES.color.rows) {
      expect(row.cards.every(c => c.shape === 'oval' && c.number === 1)).toBe(true);
    }
    // Phase 2 (shape): all Orange
    for (const row of SET_EXAMPLE_GUIDES.shape.rows) {
      expect(row.cards.every(c => c.color === 'red' && c.number === 1)).toBe(true);
    }
    // Phase 3 (combine): covers same-color, same-shape, all-diff + color-fail & shape-fail
    const combineValidPatterns = SET_EXAMPLE_GUIDES.combine.rows.slice(0, 3).map(r => [
      new Set(r.cards.map(c => c.color)).size,
      new Set(r.cards.map(c => c.shape)).size,
    ]);
    expect(combineValidPatterns).toEqual([
      [1, 3],
      [3, 1],
      [3, 3],
    ]);
    const combineInvalidAttrs = SET_EXAMPLE_GUIDES.combine.rows
      .slice(3)
      .map(r => isValidCombination(r.cards.map((c, i) => demoCardToCard(c, `${i}`)), ['shape', 'color']).invalidAttributes);
    expect(combineInvalidAttrs).toEqual([['color'], ['shape']]);

    // 1-5 (number): shows 1-2-3 same, all-same-number, all-3-different + number-fail & color-fail
    const numInvalidAttrs = SET_EXAMPLE_GUIDES.number.rows
      .slice(3)
      .map(r =>
        isValidCombination(r.cards.map((c, i) => demoCardToCard(c, `${i}`)), ['shape', 'color', 'number']).invalidAttributes
      );
    expect(numInvalidAttrs).toEqual([['number'], ['color']]);
  });

  it('formats colorblind-aware trait verdict chips cleanly', () => {
    const colorInvalid = SET_EXAMPLE_GUIDES.color.rows[3];
    const standardChips = describeExampleRow(colorInvalid, ['color'], false);
    expect(standardChips).toEqual([
      { attr: 'color', prefix: undefined, ruleTag: 'fail', text: '2 orange + 1 blue' },
    ]);

    const cbChips = describeExampleRow(colorInvalid, ['color'], true);
    expect(cbChips).toEqual([
      { attr: 'color', prefix: undefined, ruleTag: 'fail', text: '2 orange (O) + 1 blue (B)' },
    ]);
  });
});

describe('SetExamplesModal UI & AdventureRun integration', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });
  afterEach(() => {
    act(() => {
      jest.clearAllTimers();
    });
    jest.useRealTimers();
  });

  it('renders 3 valid checkmarks, 2 invalid X marks, highlighted rule pills, bottom-right fighter, and dismisses via CTA', () => {
    const onDismiss = jest.fn();
    const screen = render(
      wrap(<SetExamplesModal guideId="combine" fighter="Orange Tabby" onDismiss={onDismiss} />)
    );

    expect(screen.getByTestId('set-examples-modal')).toBeTruthy();
    expect(screen.getByTestId('set-examples-title').props.children).toBe('Put Both Together!');
    expect(screen.getByText('ALL THE SAME')).toBeTruthy();
    expect(screen.getByText('ALL DIFFERENT')).toBeTruthy();
    expect(screen.getByText(/Only 2 of ANY trait is WRONG/)).toBeTruthy();
    expect(screen.getAllByTestId('set-example-mark-valid')).toHaveLength(3);
    expect(screen.getAllByTestId('set-example-mark-invalid')).toHaveLength(2);
    expect(screen.getByTestId('set-examples-speaker')).toBeTruthy();

    fireEvent.press(screen.getByTestId('set-examples-cta'));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('opens automatically on fresh 1-1, lets players reopen via TraitChecks, and stays hidden for autoPlayer or replays', () => {
    const noop = () => {};
    const lvl11 = getLevel('1-1');

    // Fresh 1-1 opens with Phase 1 Color examples modal
    const fresh = render(
      wrap(
        <AdventureRun
          level={lvl11}
          save={createNewSave()}
          seed={42}
          effects={false}
          onFinish={noop}
          onQuit={noop}
          onRestart={noop}
          onCoachMarkSeen={noop}
        />
      )
    );
    expect(fresh.getByTestId('set-examples-modal')).toBeTruthy();
    expect(fresh.getByTestId('set-examples-title').props.children).toBe('How to Match Colors');
    fireEvent.press(fresh.getByTestId('set-examples-cta'));
    expect(fresh.queryByTestId('set-examples-modal')).toBeNull();

    // Tapping the idle TraitChecks rule ribbon re-opens the visual examples modal on demand
    fireEvent.press(fresh.getByTestId('run-trait-checks'));
    expect(fresh.getByTestId('set-examples-modal')).toBeTruthy();
    expect(fresh.getByTestId('set-examples-title').props.children).toBe('How to Match Colors');
    fireEvent.press(fresh.getByTestId('set-examples-cta'));
    fresh.unmount();

    // autoPlayer bypasses the modal so automated runs never stall
    const auto = render(
      wrap(
        <AdventureRun
          level={lvl11}
          save={createNewSave()}
          seed={42}
          autoPlayer
          effects={false}
          onFinish={noop}
          onQuit={noop}
          onRestart={noop}
          onCoachMarkSeen={noop}
        />
      )
    );
    expect(auto.queryByTestId('set-examples-modal')).toBeNull();
    auto.unmount();

    // Replay of 1-1 after clearing skips openingTutorial and never shows the modal
    const clearedSave = { ...createNewSave(), stars: { '1-1': 3 } };
    const replay = render(
      wrap(
        <AdventureRun
          level={lvl11}
          save={clearedSave}
          seed={42}
          effects={false}
          onFinish={noop}
          onQuit={noop}
          onRestart={noop}
          onCoachMarkSeen={noop}
        />
      )
    );
    expect(replay.queryByTestId('set-examples-modal')).toBeNull();
    replay.unmount();
  });

  it('opens the Numbers examples modal once on 1-5 and records COACH_KEYS.numberExamplesGuide on dismiss', () => {
    const noop = () => {};
    const onCoachMarkSeen = jest.fn();
    const lvl15 = getLevel('1-5');
    const saveBefore15 = createSaveBefore('1-5');

    const first15 = render(
      wrap(
        <AdventureRun
          level={lvl15}
          save={saveBefore15}
          seed={15}
          effects={false}
          onFinish={noop}
          onQuit={noop}
          onRestart={noop}
          onCoachMarkSeen={onCoachMarkSeen}
        />
      )
    );
    expect(first15.getByTestId('set-examples-modal')).toBeTruthy();
    expect(first15.getByTestId('set-examples-title').props.children).toBe('Now Add Numbers (1 · 2 · 3)');
    expect(first15.getAllByTestId('set-example-mark-valid')).toHaveLength(3);
    expect(first15.getAllByTestId('set-example-mark-invalid')).toHaveLength(2);

    fireEvent.press(first15.getByTestId('set-examples-cta'));
    expect(first15.queryByTestId('set-examples-modal')).toBeNull();
    expect(onCoachMarkSeen).toHaveBeenCalledWith(COACH_KEYS.numberExamplesGuide);
    first15.unmount();

    // Subsequent visits with COACH_KEYS.numberExamplesGuide recorded skip auto-opening
    const seenSave = markCoachMarkSeen(saveBefore15, COACH_KEYS.numberExamplesGuide);
    const second15 = render(
      wrap(
        <AdventureRun
          level={lvl15}
          save={seenSave}
          seed={15}
          effects={false}
          onFinish={noop}
          onQuit={noop}
          onRestart={noop}
          onCoachMarkSeen={noop}
        />
      )
    );
    expect(second15.queryByTestId('set-examples-modal')).toBeNull();
    second15.unmount();
  });
});
