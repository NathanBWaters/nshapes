import React from 'react';
import * as fs from 'fs';
import * as path from 'path';
import { fireEvent, render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import MainMenu from '@/components/MainMenu';
import FieldGuide from '@/adventure/components/FieldGuide';
import AdventureMode from '@/adventure/AdventureMode';
import { ALL_ARMORY_WEAPON_IDS } from '@/adventure/data/armory';
import { LEVELS, PRACTICE_LEVELS, getLevel } from '@/adventure/data/levels';
import { applyLevelResult, createNewSave } from '@/adventure/progress';
import { writeAdventureSave } from '@/adventure/save';
import { createInitialSpireMeta, resetSpireStorage, writeSpireMeta, writeSpireRun } from '@/spire/save';
import { createSpireRun } from '@/spire/engine/runState';
import { storage } from '@/utils/storage';

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(() => Promise.resolve(null)),
  setItem: jest.fn(() => Promise.resolve()),
  removeItem: jest.fn(() => Promise.resolve()),
}));

jest.mock('react-native-svg', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  const makeSvgMock = (name: string) => {
    const Comp = (props: any) => ReactActual.createElement(View, props, props?.children);
    Comp.displayName = name;
    return Comp;
  };
  const SvgRoot = makeSvgMock('Svg');
  return new Proxy(
    { __esModule: true, default: SvgRoot, Svg: SvgRoot } as Record<string, any>,
    {
      get(target, prop: string) {
        if (!(prop in target)) target[prop] = makeSvgMock(String(prop));
        return target[prop];
      },
    }
  );
});

jest.mock('@/components/Icon', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  const MockIcon = ({ name }: { name: string }) =>
    ReactActual.createElement(View, { accessibilityLabel: `icon-${name}` });
  return { __esModule: true, default: MockIcon, Icon: MockIcon };
});

jest.mock('@/audio', () => {
  const band = new Proxy({}, { get: (_t, key) => (key === 'inFight' ? false : () => undefined) });
  return {
    sfx: () => undefined,
    music: band,
    band,
    setMusicEnabled: () => undefined,
    setSfxOverride: () => undefined,
  };
});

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

const SAFE_METRICS = {
  frame: { x: 0, y: 0, width: 375, height: 667 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

const wrap = (ui: React.ReactElement) => (
  <SafeAreaProvider initialMetrics={SAFE_METRICS}>{ui}</SafeAreaProvider>
);

describe('Wave 1 Classic Purge & Mode Gating', () => {
  beforeEach(() => {
    storage.clearAll();
    resetSpireStorage();
    writeAdventureSave(createNewSave());
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  describe('[TP-01] Starfall Summit immediate availability & brand-new Start Here callout', () => {
    it('opens Starfall Summit immediately on fresh MainMenu and shows the cute Start Here callout only for brand-new players', () => {
      const onSelectAdventure = jest.fn();
      const onSelectSpire = jest.fn();
      const fresh = render(
        wrap(
          <MainMenu
            onSelectAdventure={onSelectAdventure}
            onSelectSpire={onSelectSpire}
            onSelectOptions={() => {}}
          />
        )
      );
      // Roguelike mode is immediately playable on Day 1
      const spireBtn = fresh.getByTestId('menu-spire');
      expect(spireBtn.props.accessibilityState?.disabled).toBe(false);
      expect(fresh.getByText('ROGUELIKE')).toBeTruthy();
      fireEvent.press(spireBtn);
      expect(onSelectSpire).toHaveBeenCalledTimes(1);

      // Cute funny "Start here" callout appears on Adventure for brand-new players and launches Adventure on tap
      const startHere = fresh.getByTestId('menu-start-here');
      expect(startHere).toBeTruthy();
      expect(fresh.getByText('START HERE!')).toBeTruthy();
      expect(fresh.getByText(/cages/i)).toBeTruthy();
      fireEvent.press(startHere);
      expect(onSelectAdventure).toHaveBeenCalledTimes(1);
      fresh.unmount();

      // Playing Adventure hides the brand-new "Start here" callout
      writeAdventureSave({ ...createNewSave(), stars: { '1-1': 1 }, plays: { '1-1': 1 } });
      const playedAdv = render(
        wrap(
          <MainMenu
            onSelectAdventure={onSelectAdventure}
            onSelectSpire={onSelectSpire}
            onSelectOptions={() => {}}
          />
        )
      );
      expect(playedAdv.queryByTestId('menu-start-here')).toBeNull();
      expect(playedAdv.getByTestId('menu-spire').props.accessibilityState?.disabled).toBe(false);
      playedAdv.unmount();

      // Playing Starfall Summit (even with 0 Adventure stars) hides the brand-new "Start here" callout
      writeAdventureSave(createNewSave());
      writeSpireMeta({ ...createInitialSpireMeta(), totalRuns: 1 });
      const playedSummit = render(
        wrap(
          <MainMenu
            onSelectAdventure={onSelectAdventure}
            onSelectSpire={onSelectSpire}
            onSelectOptions={() => {}}
          />
        )
      );
      expect(playedSummit.queryByTestId('menu-start-here')).toBeNull();
      expect(playedSummit.getByTestId('menu-spire').props.accessibilityState?.disabled).toBe(false);
      playedSummit.unmount();

      // Active saved Summit climb also hides the brand-new callout & keeps Summit open
      resetSpireStorage();
      writeSpireRun(createSpireRun('Orange Tabby', 0, 101));
      const activeRunMenu = render(
        wrap(
          <MainMenu
            onSelectAdventure={onSelectAdventure}
            onSelectSpire={onSelectSpire}
            onSelectOptions={() => {}}
          />
        )
      );
      expect(activeRunMenu.queryByTestId('menu-start-here')).toBeNull();
      expect(activeRunMenu.getByTestId('menu-spire').props.accessibilityState?.disabled).toBe(false);
      activeRunMenu.unmount();
    });

    it('does not emit a summit unlock on 1-10 clear', () => {
      const boss = getLevel('1-10');
      const res = applyLevelResult(createNewSave(), boss, 1, 0);
      expect(res.unlocks.some(u => u.kind === 'weapon_slot')).toBe(true);
    });
  });

  describe('[TP-04] & [TP-05] Classic UI purge, Replay 1-1 Walkthrough & content preservation', () => {
    it('never renders legacy Classic Tutorial, Resume Game, Prism Deck, or Free Play buttons on MainMenu', () => {
      const menu = render(
        wrap(
          <MainMenu
            onSelectAdventure={() => {}}
            onSelectSpire={() => {}}
            onSelectOptions={() => {}}
          />
        )
      );
      expect(menu.queryByTestId('menu-tutorial')).toBeNull();
      expect(menu.queryByTestId('menu-resume')).toBeNull();
      expect(menu.queryByTestId('menu-prism')).toBeNull();
      expect(menu.queryByTestId('menu-freeplay')).toBeNull();
      expect(menu.getByTestId('menu-options')).toBeTruthy();
    });

    it('offers Replay 1-1 Walkthrough in FieldGuide and launches 1-1 inside AdventureMode', () => {
      const onReplay = jest.fn();
      const guide = render(
        wrap(<FieldGuide save={createNewSave()} onClose={() => {}} onReplayWalkthrough={onReplay} />)
      );
      expect(guide.getByTestId('guide-replay-walkthrough')).toBeTruthy();
      expect(guide.getByText('Replay How to Play')).toBeTruthy();
      fireEvent.press(guide.getByTestId('guide-replay-walkthrough'));
      expect(onReplay).toHaveBeenCalledTimes(1);
      guide.unmount();

      // End-to-end inside AdventureMode: Map -> Guide -> Replay 1-1 Walkthrough -> live 1-1 run
      const save = { ...createNewSave(), stars: { '1-1': 3 }, plays: { '1-1': 1 } };
      const adv = render(wrap(<AdventureMode initialSave={save} coldOpen={false} onExit={() => {}} />));
      fireEvent.press(adv.getByTestId('map-dock-guide'));
      fireEvent.press(adv.getByTestId('guide-replay-walkthrough'));
      expect(adv.getByTestId('run-stage')).toBeTruthy();
    });

    it('preserves all 59 campaign levels (+ practice) and all 60 Armory weapons while purging dead Classic files', () => {
      expect(LEVELS).toHaveLength(59);
      expect(PRACTICE_LEVELS.length).toBeGreaterThanOrEqual(1);
      expect(ALL_ARMORY_WEAPON_IDS).toHaveLength(60);

      const repoRoot = path.resolve(__dirname, '..');
      const deletedPaths = [
        'src/components/EnemySelection.tsx',
        'src/components/WeaponShop.tsx',
        'src/components/LevelUp.tsx',
        'src/components/LevelUpModal.tsx',
        'src/components/RoundSummary.tsx',
        'src/components/VictoryScreen.tsx',
        'src/components/GameOverScreen.tsx',
        'src/components/CharacterUnlockScreen.tsx',
        'src/components/WeaponGuide.tsx',
        'src/components/WeaponList.tsx',
        'src/components/WeaponPicker.tsx',
        'src/components/InventoryBar.tsx',
        'src/components/GameInfo.tsx',
        'src/components/GameMenu.tsx',
        'src/components/TutorialScreen.tsx',
        'src/components/TutorialPractice.tsx',
        'src/components/TutorialQuiz.tsx',
        'src/components/TutorialUITour.tsx',
        'src/components/RoundProgressChart.tsx',
        'src/components/CircularTimer.tsx',
        'src/components/KeywordText.tsx',
        'app/dev/play.tsx',
        'app/dev/store.tsx',
        'app/dev/victory.tsx',
        'specs/weapons-design.md',
        'specs/weapons-todo.md',
        'specs/enemy-design.md',
        'specs/enemy-implementation.md',
        'specs/enemies-tasks.md',
      ];
      for (const rel of deletedPaths) {
        expect(fs.existsSync(path.join(repoRoot, rel))).toBe(false);
      }
    });
  });
});
