import React from 'react';
import { render, fireEvent, act } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import SetExamplesModal from '@/adventure/components/SetExamplesModal';
import AdventureRun from '@/adventure/components/AdventureRun';
import {
  COMBINE_QUIZ_QUESTIONS,
  EXAMPLE_ROTATE_MS,
  SET_EXAMPLE_GUIDES,
  demoCardToCard,
  describeExampleRow,
  explainQuizQuestion,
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

describe('Visual Match Examples & Quiz data integrity', () => {
  const GUIDE_IDS: readonly SetExampleGuideId[] = ['color', 'shape', 'combine', 'number'];

  it('every guide, stepped rotating variant, and 5-question quiz entry matches isValidCombination', () => {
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

      if (guide.stepped) {
        for (const step of [guide.stepped.validStep, guide.stepped.invalidStep]) {
          for (const row of step.rows) {
            const triples = row.variants ?? [row.cards];
            for (let v = 0; v < triples.length; v++) {
              const cards = triples[v].map((c, idx) => demoCardToCard(c, `${row.id}-v${v}-${idx}`));
              expect(isValidCombination(cards, [...guide.attributes]).isValid).toBe(row.valid);
            }
          }
        }
      }
    }

    // 5-question quiz for 2-trait combine phase
    expect(COMBINE_QUIZ_QUESTIONS).toHaveLength(5);
    for (const q of COMBINE_QUIZ_QUESTIONS) {
      const cards = q.cards.map((c, idx) => demoCardToCard(c, `${q.id}-${idx}`));
      expect(isValidCombination(cards, ['shape', 'color']).isValid).toBe(q.valid);
      const why = explainQuizQuestion(q, ['shape', 'color'], false);
      expect(why.length).toBeGreaterThan(15);
      expect(why).toMatch(q.valid ? /^Valid!/ : /^Not valid!/);
    }
  });

  it('matches each 1-1 phase board visually and teaches all key valid/invalid patterns', () => {
    // Phase 1 (color): all Circles
    for (const row of SET_EXAMPLE_GUIDES.color.rows) {
      expect(row.cards.every(c => c.shape === 'oval' && c.number === 1)).toBe(true);
    }
    // Phase 1 stepped valid has 2 rows (all-same rotating 3 colors + all-different)
    expect(SET_EXAMPLE_GUIDES.color.stepped?.validStep.rows).toHaveLength(2);
    expect(SET_EXAMPLE_GUIDES.color.stepped?.validStep.rows[0].variants).toHaveLength(3);
    expect(SET_EXAMPLE_GUIDES.color.stepped?.invalidStep.rows).toHaveLength(1);

    // Phase 2 (shape): all Orange + explicitly calls out previous trait color -> new trait shape
    for (const row of SET_EXAMPLE_GUIDES.shape.rows) {
      expect(row.cards.every(c => c.color === 'red' && c.number === 1)).toBe(true);
    }
    expect(SET_EXAMPLE_GUIDES.shape.introTooltip?.body).toMatch(/previous trait: color/i);
    expect(SET_EXAMPLE_GUIDES.shape.introTooltip?.body).toMatch(/new trait: shape/i);
    expect(SET_EXAMPLE_GUIDES.shape.stepped?.validStep.ruleLead).toMatch(/color.*shape/i);
    expect(SET_EXAMPLE_GUIDES.shape.stepped?.validStep.rows[0].variants).toHaveLength(3);

    // Phase 3 (combine): 3 rotating valid categories + 2 rotating invalid traps + 5-question quiz
    expect(SET_EXAMPLE_GUIDES.combine.stepped?.validStep.rows).toHaveLength(3);
    expect(SET_EXAMPLE_GUIDES.combine.stepped?.validStep.rows.every(r => (r.variants?.length ?? 0) === 3)).toBe(true);
    expect(SET_EXAMPLE_GUIDES.combine.stepped?.invalidStep.rows).toHaveLength(2);
    expect(SET_EXAMPLE_GUIDES.combine.stepped?.quiz?.questions).toHaveLength(5);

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

  it('runs the Phase 1 Color board-first tooltip -> rotating Valid modal -> Invalid modal -> dismiss sequence', () => {
    const onDismiss = jest.fn();
    const screen = render(
      wrap(<SetExamplesModal guideId="color" fighter="Orange Tabby" onDismiss={onDismiss} />)
    );

    // Step 1: Board-first character tutorial tooltip (no blocking modal yet!)
    expect(screen.getByTestId('tutorial-tooltip')).toBeTruthy();
    expect(screen.queryByTestId('set-examples-modal')).toBeNull();
    expect(screen.getByText(/TrioEvo is a game of brains/i)).toBeTruthy();
    expect(screen.getByText(/Let me show you valid matches/i)).toBeTruthy();

    // Hit Next -> Modal 1: Valid Color Matches (2 rows: rotating all-same + all-different)
    fireEvent.press(screen.getByTestId('tutorial-tooltip-next'));
    expect(screen.queryByTestId('tutorial-tooltip')).toBeNull();
    expect(screen.getByTestId('set-examples-modal')).toBeTruthy();
    expect(screen.getByTestId('set-examples-title').props.children).toBe('Valid Color Matches');
    expect(screen.getAllByTestId('set-example-mark-valid')).toHaveLength(2);
    expect(screen.queryAllByTestId('set-example-mark-invalid')).toHaveLength(0);
    expect(screen.getByText(/ALL SAME · 3 orange/)).toBeTruthy();
    expect(screen.getByText(/Want to see invalid matches\?/)).toBeTruthy();

    // After 1.5s, the all-same color rotates in place to blue, then pink after another 1.5s!
    act(() => {
      jest.advanceTimersByTime(EXAMPLE_ROTATE_MS);
    });
    expect(screen.getByText(/ALL SAME · 3 blue/)).toBeTruthy();
    act(() => {
      jest.advanceTimersByTime(EXAMPLE_ROTATE_MS);
    });
    expect(screen.getByText(/ALL SAME · 3 pink/)).toBeTruthy();

    // Advance -> Modal 2: Invalid Color Matches (2 of one + 1 of another)
    fireEvent.press(screen.getByTestId('set-examples-cta'));
    expect(screen.getByTestId('set-examples-title').props.children).toBe('Invalid Color Matches');
    expect(screen.queryAllByTestId('set-example-mark-valid')).toHaveLength(0);
    expect(screen.getAllByTestId('set-example-mark-invalid')).toHaveLength(1);
    expect(screen.getByText(/Now it’s your turn!/i)).toBeTruthy();
    expect(onDismiss).not.toHaveBeenCalled();

    // Dismiss -> My Turn!
    fireEvent.press(screen.getByTestId('set-examples-cta'));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('runs the Phase 3 Combine stepped modals into the 5-question interactive quiz with explanations', () => {
    const onDismiss = jest.fn();
    const screen = render(
      wrap(<SetExamplesModal guideId="combine" fighter="Orange Tabby" onDismiss={onDismiss} />)
    );

    // Intro tooltip -> Valid 2-trait categories -> Invalid 2-trait matches -> 5-question Quiz
    expect(screen.getByTestId('tutorial-tooltip')).toBeTruthy();
    fireEvent.press(screen.getByTestId('tutorial-tooltip-next'));

    expect(screen.getByTestId('set-examples-title').props.children).toBe('Valid 2-Trait Categories');
    expect(screen.getAllByTestId('set-example-mark-valid')).toHaveLength(3);
    fireEvent.press(screen.getByTestId('set-examples-cta'));

    expect(screen.getByTestId('set-examples-title').props.children).toBe('Invalid 2-Trait Matches');
    expect(screen.getAllByTestId('set-example-mark-invalid')).toHaveLength(2);
    fireEvent.press(screen.getByTestId('set-examples-cta'));

    // Now on Question 1 of 5
    expect(screen.getByTestId('set-quiz-panel')).toBeTruthy();
    expect(screen.getByTestId('set-quiz-prompt').props.children).toBe('Do you think this one is valid?');

    // Answer all 5 questions (deliberately miss Q2 to verify incorrect-answer explanation works too!)
    for (let i = 0; i < COMBINE_QUIZ_QUESTIONS.length; i++) {
      const q = COMBINE_QUIZ_QUESTIONS[i];
      const guessValid = i === 1 ? !q.valid : q.valid;
      fireEvent.press(screen.getByTestId(guessValid ? 'set-quiz-valid' : 'set-quiz-invalid'));
      expect(screen.getByTestId('set-quiz-feedback')).toBeTruthy();
      expect(screen.getByTestId('set-quiz-explanation')).toBeTruthy();
      if (i < COMBINE_QUIZ_QUESTIONS.length - 1) {
        fireEvent.press(screen.getByTestId('set-quiz-next'));
      } else {
        expect(screen.getByText(/now let’s give it a shot/i)).toBeTruthy();
        fireEvent.press(screen.getByTestId('set-examples-cta'));
      }
    }
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('opens board-first tooltip on fresh 1-1, lets players reopen in review mode via TraitChecks, and stays hidden for autoPlayer or replays', () => {
    const noop = () => {};
    const lvl11 = getLevel('1-1');

    // Fresh 1-1 starts with board visible + Phase 1 character tutorial tooltip (NOT the modal!)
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
    expect(fresh.getByTestId('tutorial-tooltip')).toBeTruthy();
    expect(fresh.queryByTestId('set-examples-modal')).toBeNull();

    // Next -> Valid modal -> Invalid modal -> Dismiss to live board
    fireEvent.press(fresh.getByTestId('tutorial-tooltip-next'));
    expect(fresh.getByTestId('set-examples-modal')).toBeTruthy();
    expect(fresh.getByTestId('set-examples-title').props.children).toBe('Valid Color Matches');
    fireEvent.press(fresh.getByTestId('set-examples-cta'));
    expect(fresh.getByTestId('set-examples-title').props.children).toBe('Invalid Color Matches');
    fireEvent.press(fresh.getByTestId('set-examples-cta'));
    expect(fresh.queryByTestId('set-examples-modal')).toBeNull();
    expect(fresh.getByTestId('run-coach-banner')).toBeTruthy();

    // Tapping the idle TraitChecks rule ribbon re-opens directly on Valid Matches (review mode)
    fireEvent.press(fresh.getByTestId('run-trait-checks'));
    expect(fresh.queryByTestId('tutorial-tooltip')).toBeNull();
    expect(fresh.getByTestId('set-examples-modal')).toBeTruthy();
    expect(fresh.getByTestId('set-examples-title').props.children).toBe('Valid Color Matches');
    fireEvent.press(fresh.getByTestId('set-examples-close-review'));
    expect(fresh.queryByTestId('set-examples-modal')).toBeNull();
    fresh.unmount();

    // autoPlayer bypasses both tooltip & modal so automated runs never stall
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
    expect(auto.queryByTestId('tutorial-tooltip')).toBeNull();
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
    expect(replay.queryByTestId('tutorial-tooltip')).toBeNull();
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
