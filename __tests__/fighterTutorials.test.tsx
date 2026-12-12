/**
 * End-to-end simulation & UI integration tests for Adventure Mode's
 * optional per-fighter Practice Mode mechanics tutorials (all 15 fighters).
 */
import React from 'react';
import { render, fireEvent, act } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import type { CharacterName } from '@/types';
import { isValidCombination } from '@/utils/gameUtils';
import AdventureMode from '@/adventure/AdventureMode';
import { FIGHTERS } from '@/adventure/data/fighters';
import {
  FIGHTER_TUTORIALS,
  advanceFighterTutorialTracker,
  buildFighterTutorialConfig,
  computeFighterTutorialGuidance,
  createFighterTutorialTracker,
} from '@/adventure/fighterTutorials';
import { createRun, runReducer } from '@/adventure/engine/run';
import {
  COACH_KEYS,
  createNewSave,
  createSaveBefore,
  hasSeenFighterTutorial,
} from '@/adventure/progress';
import type { AdventureSave } from '@/adventure/types';

jest.mock('react-native-svg', () => ({
  __esModule: true,
  default: 'Svg',
  Svg: 'Svg',
  Circle: 'Circle',
  Ellipse: 'Ellipse',
  G: 'G',
  Text: 'Text',
  TSpan: 'TSpan',
  TextPath: 'TextPath',
  Path: 'Path',
  Polygon: 'Polygon',
  Polyline: 'Polyline',
  Line: 'Line',
  Rect: 'Rect',
  Defs: 'Defs',
  LinearGradient: 'LinearGradient',
  RadialGradient: 'RadialGradient',
  Stop: 'Stop',
  ClipPath: 'ClipPath',
}));

jest.mock('@/utils/storage', () => ({
  storage: { getString: jest.fn(() => undefined), set: jest.fn() },
  SoundStorage: { get: jest.fn(() => true), set: jest.fn(), subscribe: jest.fn(() => () => {}) },
  MusicStorage: { get: jest.fn(() => true), set: jest.fn(), hasValue: jest.fn(() => false), subscribe: jest.fn(() => () => {}) },
}));

jest.mock('@/audio', () => {
  const band = new Proxy({}, { get: (_t, key) => (key === 'inFight' ? false : () => undefined) });
  return { sfx: jest.fn(), music: band, band, setMusicEnabled: jest.fn(), setSfxOverride: jest.fn() };
});

jest.mock('@/components/Icon', () => {
  const { View: RNView, Text: RNText } = require('react-native');
  return function MockIcon({ name }: { name: string }) {
    return (
      <RNView testID={`fallback-icon-${name}`}>
        <RNText>{name}</RNText>
      </RNView>
    );
  };
});

jest.mock('@/adventure/components/Camp', () => {
  const actual = jest.requireActual('@/adventure/components/Camp');
  return actual;
});

const SAFE_AREA_METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

const wrap = (node: React.ReactElement) => (
  <SafeAreaProvider initialMetrics={SAFE_AREA_METRICS}>{node}</SafeAreaProvider>
);

/**
 * Play a fighter's tutorial from Step 0 to completion strictly by following
 * `computeFighterTutorialGuidance` (just like a real player tapping the glowing cards!).
 */
const simulateFighterTutorialToCompletion = (fighter: CharacterName, save: AdventureSave) => {
  const cfg = buildFighterTutorialConfig(fighter, save);
  let run = createRun(cfg.level, cfg.tutorialSave, { seed: cfg.seed, features: cfg.features });
  let tracker = advanceFighterTutorialTracker(createFighterTutorialTracker(fighter), run);

  for (let turn = 0; turn < 35 && !tracker.completed; turn++) {
    let guidance = computeFighterTutorialGuidance(run, tracker);

    if (guidance.wantsParryWindup) {
      run = runReducer(run, { type: 'DEV_TRIGGER_PARRY', window: 'windup', counter: { kind: 'any' } });
      tracker = advanceFighterTutorialTracker(tracker, run);
      guidance = computeFighterTutorialGuidance(run, tracker);
    }

    // For timed/waiting steps (Emperor Penguin Patience, Sleepy Sloth Nap Charge, Crafty Platypus 2.5s flip, March Hare green pocket)
    if (
      guidance.hint.glowIds.length === 0 ||
      (fighter === 'March Hare' && tracker.stepIndex === 1 && guidance.hint.message.includes('RUSHING')) ||
      (fighter === 'Crafty Platypus' && tracker.stepIndex === 1 && !run.board.some(c => c.veiled))
    ) {
      run = runReducer(run, { type: 'TICK', ms: 1000 });
      tracker = advanceFighterTutorialTracker(tracker, run);
      continue;
    }

    // Monkey Step 0 uses sequential 1st -> 2nd -> 3rd card glows!
    let pickedIds = [...guidance.hint.glowIds];
    if (fighter === 'Monkey' && pickedIds.length < 3) {
      const held = run.board.filter(c => pickedIds.includes(c.id));
      const g2 = computeFighterTutorialGuidance(run, tracker, {
        selectedCount: held.length,
        selectedCards: held,
      });
      pickedIds = [...pickedIds, ...g2.hint.glowIds.filter(id => !pickedIds.includes(id))];
      if (pickedIds.length < 3) {
        const held2 = run.board.filter(c => pickedIds.includes(c.id));
        const g3 = computeFighterTutorialGuidance(run, tracker, {
          selectedCount: held2.length,
          selectedCards: held2,
        });
        pickedIds = [...pickedIds, ...g3.hint.glowIds.filter(id => !pickedIds.includes(id))];
      }
    }

    const cards = pickedIds
      .map(id => run.board.find(c => c.id === id))
      .filter((c): c is NonNullable<typeof c> => Boolean(c));

    if (cards.length === 3) {
      const valid = isValidCombination(cards, run.attributes).isValid;
      if (valid) {
        run = runReducer(run, { type: 'MATCH', cards });
      } else {
        run = runReducer(run, { type: 'INVALID', cards });
      }
      if (run.replacing.length > 0) {
        run = runReducer(run, { type: 'REPLACE', ids: [...run.replacing] });
      }
    } else {
      run = runReducer(run, { type: 'TICK', ms: 1000 });
    }
    tracker = advanceFighterTutorialTracker(tracker, run);
  }

  return { run, tracker };
};

describe('Fighter Mechanics Tutorials — all 15 fighters engine playthrough', () => {
  const early2TraitSave = createSaveBefore('1-5');
  const standard3TraitSave = createSaveBefore('2-2');

  it('defines tutorial metadata for every playable fighter with plain-English copy', () => {
    expect(Object.keys(FIGHTER_TUTORIALS).sort()).toEqual(FIGHTERS.map(f => f.name).sort());
    for (const f of FIGHTERS) {
      const meta = FIGHTER_TUTORIALS[f.name];
      expect(meta.fighter).toBe(f.name);
      expect(meta.shortPitch.length).toBeGreaterThan(20);
      expect(meta.takeaway.length).toBeGreaterThan(20);
      expect(meta.stepTitles.length).toBeGreaterThanOrEqual(2);
      expect(meta.estimatedSeconds).toBeGreaterThanOrEqual(10);
      expect(meta.estimatedSeconds).toBeLessThanOrEqual(30);
    }
  });

  it.each(FIGHTERS.map(f => f.name))(
    'completes %s tutorial cleanly on a 3-trait save by following live board highlights',
    fighter => {
      const { run, tracker } = simulateFighterTutorialToCompletion(fighter, standard3TraitSave);
      expect(run.level.rules.sandbox).toBe(true);
      expect(run.weapons).toHaveLength(0);
      expect(tracker.completed).toBe(true);
      const finalGuidance = computeFighterTutorialGuidance(run, tracker);
      expect(finalGuidance.completed).toBe(true);
      expect(finalGuidance.hint.kind).toBe('cheer');
    }
  );

  it.each(FIGHTERS.map(f => f.name))(
    'completes %s tutorial cleanly on an early 2-trait save (right after 1-4)',
    fighter => {
      const { run, tracker } = simulateFighterTutorialToCompletion(fighter, early2TraitSave);
      expect(run.level.rules.sandbox).toBe(true);
      expect(tracker.completed).toBe(true);
    }
  );

  it('never requires an initial prompt for Orange Tabby and persists seen state per fighter', () => {
    const fresh = createNewSave();
    expect(hasSeenFighterTutorial(fresh, 'Orange Tabby')).toBe(true);
    expect(hasSeenFighterTutorial(fresh, 'Sly Fox')).toBe(false);
    const seenFox = { ...fresh, seenCoachMarks: [COACH_KEYS.fighterTutorial('Sly Fox')] };
    expect(hasSeenFighterTutorial(seenFox, 'Sly Fox')).toBe(true);
    expect(hasSeenFighterTutorial(seenFox, 'Corgi')).toBe(false);
  });
});

describe('Fighter Mechanics Tutorials — Adventure Mode UI flows', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  it('asks whether to start a quick tutorial when rescuing and choosing a new fighter, enters Practice Mode on confirm, and returns cleanly', () => {
    const save = createSaveBefore('1-5', { leaveKeysReady: true });
    const screen = render(
      wrap(<AdventureMode initialSave={save} coldOpen={false} onExit={() => {}} />)
    );

    // Rescue Sly Fox on key-1 and choose PLAY AS SLY FOX!
    fireEvent.press(screen.getByTestId('map-key-key-1'));
    fireEvent.press(screen.getByTestId('rescue-option-Sly Fox'));
    fireEvent.press(screen.getByTestId('rescue-confirm-btn'));
    act(() => {
      jest.advanceTimersByTime(900);
    });
    fireEvent.press(screen.getByTestId('rescue-use-fighter'));
    expect(screen.queryByTestId('friend-rescue-modal')).toBeNull();

    // Optional tutorial prompt appears cleanly
    expect(screen.getByTestId('fighter-tutorial-prompt')).toBeTruthy();
    expect(screen.getByText(/Try Sly Fox's Mechanics\?/i)).toBeTruthy();

    // Accept the quick tutorial -> enters Practice Mode with FighterTutorialBar & StageBubble
    fireEvent.press(screen.getByTestId('fighter-tutorial-prompt-start'));
    act(() => {
      jest.advanceTimersByTime(500);
    });
    expect(screen.getByTestId('fighter-tutorial-bar')).toBeTruthy();
    expect(screen.getByTestId('fighter-tutorial-goal')).toBeTruthy();
    expect(screen.getByTestId('run-coach-banner')).toBeTruthy();

    // Skip / Done returns cleanly back to the Adventure Map
    fireEvent.press(screen.getByTestId('fighter-tutorial-done'));
    act(() => {
      jest.advanceTimersByTime(500);
    });
    expect(screen.queryByTestId('fighter-tutorial-bar')).toBeNull();
    expect(screen.getByTestId('map-key-key-1')).toBeTruthy();
    screen.unmount();
  });

  it('offers the optional prompt when picking a new fighter on Level Preview, restores Preview on Skip, and never nags a second time', () => {
    const base = createSaveBefore('1-7');
    const save: AdventureSave = {
      ...base,
      selectedFighter: 'Orange Tabby',
      unlockedFighters: ['Orange Tabby', 'Sly Fox', 'Emperor Penguin'],
      seenCoachMarks: [],
    };
    const screen = render(
      wrap(<AdventureMode initialSave={save} coldOpen={false} onExit={() => {}} />)
    );

    // Open Level Preview for 1-7 and switch to Loadout tab
    fireEvent.press(screen.getByTestId('map-node-1-7'));
    act(() => {
      jest.advanceTimersByTime(350);
    });
    fireEvent.press(screen.getByTestId('preview-tab-loadout'));
    fireEvent.press(screen.getByTestId('preview-fighter-Emperor Penguin'));

    // Prompt opens cleanly
    expect(screen.getByTestId('fighter-tutorial-prompt')).toBeTruthy();
    expect(screen.getByText(/Try Emperor Penguin's Mechanics\?/i)).toBeTruthy();

    // Skipping returns straight to Level Preview (not lost!)
    fireEvent.press(screen.getByTestId('fighter-tutorial-prompt-skip'));
    act(() => {
      jest.advanceTimersByTime(350);
    });
    expect(screen.queryByTestId('fighter-tutorial-prompt')).toBeNull();
    expect(screen.getByTestId('preview-fighter-Emperor Penguin')).toBeTruthy();

    // Switching back to Orange Tabby never prompts, and picking Emperor Penguin again does not re-prompt!
    fireEvent.press(screen.getByTestId('preview-fighter-Orange Tabby'));
    expect(screen.queryByTestId('fighter-tutorial-prompt')).toBeNull();
    fireEvent.press(screen.getByTestId('preview-fighter-Emperor Penguin'));
    expect(screen.queryByTestId('fighter-tutorial-prompt')).toBeNull();
    screen.unmount();
  });

  it('supports launching any fighter tutorial directly via Camp Tutorial button (including Orange Tabby) and prompts when pressing Use on an unseen fighter in Camp', async () => {
    const save: AdventureSave = {
      ...createSaveBefore('1-6'),
      selectedFighter: 'Orange Tabby',
      unlockedFighters: ['Orange Tabby', 'Corgi'],
      seenCoachMarks: [],
    };
    const screen = render(
      wrap(<AdventureMode initialSave={save} coldOpen={false} onExit={() => {}} />)
    );

    // Open Camp -> Fighters tab
    fireEvent.press(screen.getByTestId('map-dock-camp'));
    await act(async () => {
      jest.advanceTimersByTime(400);
      await Promise.resolve();
    });
    fireEvent.press(screen.getByTestId('camp-tab-fighters'));
    await act(async () => {
      jest.advanceTimersByTime(300);
    });

    // Pressing "Tutorial" on Orange Tabby jumps directly into Tabby's Practice tutorial
    fireEvent.press(screen.getByTestId('camp-fighter-tutorial-Orange Tabby'));
    await act(async () => {
      jest.advanceTimersByTime(500);
    });
    expect(screen.getByTestId('fighter-tutorial-bar')).toBeTruthy();
    expect(screen.getByText(/Tabby Tutorial/i)).toBeTruthy();
    expect(screen.getByTestId('run-coach-banner')).toBeTruthy();

    // Tapping Done returns straight back to Camp Fighters tab
    fireEvent.press(screen.getByTestId('fighter-tutorial-done'));
    await act(async () => {
      jest.advanceTimersByTime(500);
      await Promise.resolve();
    });
    expect(screen.queryByTestId('fighter-tutorial-bar')).toBeNull();
    expect(screen.getByTestId('camp-use-fighter-Corgi')).toBeTruthy();

    // Pressing "Use" on unseen Corgi opens the optional tutorial prompt over Camp
    fireEvent.press(screen.getByTestId('camp-use-fighter-Corgi'));
    expect(screen.getByTestId('fighter-tutorial-prompt')).toBeTruthy();
    expect(screen.getByText(/Try Corgi's Mechanics\?/i)).toBeTruthy();

    // Skipping keeps Corgi selected in Camp without re-prompting
    fireEvent.press(screen.getByTestId('fighter-tutorial-prompt-skip'));
    await act(async () => {
      jest.advanceTimersByTime(350);
    });
    expect(screen.queryByTestId('fighter-tutorial-prompt')).toBeNull();
    expect(screen.getByTestId('camp-fighter-tutorial-Corgi')).toBeTruthy();
    screen.unmount();
  });
});
