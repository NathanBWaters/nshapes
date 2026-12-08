/**
 * Regression test suite for core-app bugfixes (BUG-CORE-01 .. BUG-CORE-26).
 * Every test exercises a concrete failure mode fixed in this branch.
 */
import React from 'react';
import { Platform, View } from 'react-native';
import { act, cleanup, fireEvent, render, renderHook } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import * as Clipboard from 'expo-clipboard';
import GameBoard from '@/components/GameBoard';
import Card from '@/components/Card';
import { CARD_MOTION } from '@/components/CardMotion';
import { useModalMotion } from '@/components/ScreenTransition';
import { MotionModal as MotionModalWeb } from '@/components/MotionModal.web';
import DifficultySelection from '@/components/DifficultySelection';
import FreePlayMode, { formatSprintTime } from '@/components/FreePlayMode';
import { resolveDojoUrl } from '@/components/MainMenu';
import Notification from '@/components/Notification';
import { SettingsSheet } from '@/components/SettingsSheet';
import { useParticles } from '@/hooks/useParticles';
import { useAutoPlayer } from '@/hooks/useAutoPlayer';
import { useBurnTimer } from '@/hooks/useBurnTimer';
import { useKeepAwake } from '@/hooks/useKeepAwake';
import {
  __resetKeyboardNavForTests,
  KEY_PRIORITY,
  useKeyboardNav,
} from '@/hooks/useKeyboardNav';
import { usePointerTilt } from '@/hooks/usePointerTilt';
import { SpotlightAppProvider, useSpotlight } from '@/spotlight';
import { SpotlightStorage } from '@/spotlight/storage';
import { hazardKindOfCard, isHazardCard } from '@/spotlight/useCombatSpotlights';
import { playCardDealing } from '@/utils/sounds';
import DevResults from '../app/dev/results';
import DevAdventure from '../app/dev/adventure';
import { formatBigNumber, formatMultiplier } from '@/utils/bigNumber';
import { copyToClipboard } from '@/utils/clipboard';
import { decodeBase64Url, encodeBase64Url } from '@/utils/codec';
import { arePositionsConnected } from '@/utils/connectionUtils';
import { createKrakensGrasp } from '@/utils/enemies/tier4/krakensGrasp';
import {
  BombEffect,
  composeEffects,
  CountdownEffect,
  ExtraCardRemovalOnMatchEffect,
  HintDisableEffect,
} from '@/utils/enemyEffects';
import {
  isLegacyFighterName,
  migrateCoachMarkKey,
  normalizeFighterName,
} from '@/utils/fighterMigration';
import { normalizeCanonicalFighterName } from '@/utils/fighterRoster';
import { getActiveAttributesForRound } from '@/utils/gameConfig';
import {
  canObtainWeapon,
  DEFAULT_EFFECT_CAPS,
  DEFAULT_PLAYER_STATS,
  getRandomShopWeapon,
  WEAPONS,
} from '@/utils/gameDefinitions';
import { KeybindingsStorage } from '@/utils/keybindings';
import { resolveMatch } from '@/utils/matchResolution';
import { storage } from '@/utils/storage';
import { createBoolPref } from '@/utils/storageHelpers';
import { TextSizeStorage } from '@/utils/textSizeStorage';
import { processWeaponEffects } from '@/utils/weaponEffects';
import { TRICK_RULES } from '@/adventure/data/rules';
import type { Card as CardType, PlayerStats, Weapon } from '@/types';

const mockUnlockAudio = jest.fn();
let mockSpringSentinel: number | null = null;
const mockCapturedSharedValues: { value: unknown }[] = [];
let mockCaptureSharedValues = false;

jest.mock('react-dom', () => {
  const ReactActual = require('react');
  const { View: RNView } = require('react-native');
  return {
    createPortal: () => ReactActual.createElement(RNView, { testID: 'portal-stub' }),
  };
});

jest.mock('react-native-reanimated', () => {
  const actual = jest.requireActual('react-native-reanimated');
  return {
    __esModule: true,
    ...actual,
    default: actual.default ?? actual,
    useSharedValue: (init: unknown) => {
      const sv = actual.useSharedValue(init);
      if (mockCaptureSharedValues) mockCapturedSharedValues.push(sv);
      return sv;
    },
    withSpring: (...args: unknown[]) => {
      if (mockSpringSentinel !== null) return mockSpringSentinel;
      return actual.withSpring(...args);
    },
  };
});

jest.mock('@/components/Icon', () => {
  const ReactActual = require('react');
  const { Text: RNText } = require('react-native');
  const MockIcon = ({ name }: { name: string }) =>
    ReactActual.createElement(RNText, { testID: `icon-${name}` }, name);
  return { __esModule: true, default: MockIcon, Icon: MockIcon };
});

jest.mock('react-native-svg', () => {
  const ReactActual = require('react');
  const { View: RNView } = require('react-native');
  const makeSvgMock = (name: string) => {
    const Comp = (props: Record<string, unknown>) =>
      ReactActual.createElement(RNView, { ...props, testID: props?.testID ?? `svg-${name}` }, props?.children as React.ReactNode);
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

jest.mock('@/audio', () => {
  const band = new Proxy(
    {
      inFight: false,
      current: 'title',
      playScreenMusic: jest.fn(),
      releaseScreenMusic: jest.fn(),
      stop: jest.fn(),
      select: jest.fn(),
      deselect: jest.fn(),
    },
    {
      get(target, key: string) {
        if (key in target) return (target as Record<string, unknown>)[key];
        return () => undefined;
      },
    }
  );
  return {
    sfx: jest.fn(),
    music: band,
    band,
    audioSupported: () => true,
    unlockAudio: (...args: unknown[]) => mockUnlockAudio(...args),
    setSfxEnabled: jest.fn(),
    setMusicEnabled: jest.fn(),
    setSfxOverride: jest.fn(),
  };
});

jest.mock('@/components/fighters', () => {
  const ReactActual = require('react');
  const { View: RNView } = require('react-native');
  return {
    FighterAvatar: ({ testID, character }: { testID?: string; character: string }) =>
      ReactActual.createElement(RNView, { testID, accessibilityLabel: `fighter-avatar-${character}` }),
  };
});

jest.mock('@/components/enemies', () => {
  const ReactActual = require('react');
  const { View: RNView } = require('react-native');
  return {
    EnemyAvatar: ({ testID, enemy }: { testID?: string; enemy?: { name?: string } }) =>
      ReactActual.createElement(RNView, { testID, accessibilityLabel: `enemy-avatar-${enemy?.name ?? 'foe'}` }),
  };
});

jest.mock('expo-clipboard', () => ({
  setStringAsync: jest.fn(() => Promise.resolve(true)),
}));

let mockRouterParams: Record<string, string> = {};
const mockAdventureModeProps = jest.fn();

jest.mock('expo-router', () => ({
  useLocalSearchParams: () => mockRouterParams,
  router: { replace: jest.fn(), back: jest.fn(), canGoBack: () => false },
}));

jest.mock('@/adventure/AdventureMode', () => {
  const ReactActual = require('react');
  const { View: RNView } = require('react-native');
  return function MockAdventureMode(props: Record<string, unknown>) {
    mockAdventureModeProps(props);
    return ReactActual.createElement(RNView, { testID: 'mock-adventure-mode' });
  };
});

const SAFE_METRICS = {
  frame: { x: 0, y: 0, width: 375, height: 667 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

const mkCard = (
  id: string,
  shape: CardType['shape'] = 'oval',
  color: CardType['color'] = 'red',
  number: CardType['number'] = 1,
  extra: Partial<CardType> = {}
): CardType => ({
  id,
  shape,
  color,
  number,
  shading: 'solid',
  background: 'white',
  selected: false,
  ...extra,
});

const withWebKeyEnv = (
  fn: (win: {
    dispatchKey: (
      key: string,
      opts?: {
        repeat?: boolean;
        metaKey?: boolean;
        ctrlKey?: boolean;
        altKey?: boolean;
        defaultPrevented?: boolean;
        target?: { tagName?: string; isContentEditable?: boolean } | null;
      }
    ) => boolean;
  }) => void
) => {
  const origOs = Platform.OS;
  const g = globalThis as unknown as { window?: Record<string, unknown> };
  const hadWindow = 'window' in g && g.window !== undefined;
  const targetWin = (hadWindow ? g.window! : (g.window = {})) as Record<string, unknown>;
  const origAdd = targetWin.addEventListener;
  const origRemove = targetWin.removeEventListener;
  const origMatchMedia = targetWin.matchMedia;

  const listeners = new Map<string, Set<(e: unknown) => void>>();
  targetWin.addEventListener = (type: string, cb: (e: unknown) => void) => {
    let set = listeners.get(type);
    if (!set) {
      set = new Set();
      listeners.set(type, set);
    }
    set.add(cb);
  };
  targetWin.removeEventListener = (type: string, cb: (e: unknown) => void) => {
    listeners.get(type)?.delete(cb);
  };
  targetWin.matchMedia = () => ({
    matches: false,
    addEventListener: () => {},
    removeEventListener: () => {},
  });

  const dispatchKey = (
    key: string,
    opts?: {
      repeat?: boolean;
      metaKey?: boolean;
      ctrlKey?: boolean;
      altKey?: boolean;
      defaultPrevented?: boolean;
      target?: { tagName?: string; isContentEditable?: boolean } | null;
    }
  ) => {
    const prevented = { value: Boolean(opts?.defaultPrevented) };
    const event = {
      key,
      repeat: Boolean(opts?.repeat),
      metaKey: Boolean(opts?.metaKey),
      ctrlKey: Boolean(opts?.ctrlKey),
      altKey: Boolean(opts?.altKey),
      get defaultPrevented() {
        return prevented.value;
      },
      target: opts?.target ?? null,
      preventDefault: () => {
        prevented.value = true;
      },
      stopPropagation: () => {},
    };
    const set = listeners.get('keydown');
    if (set) {
      [...set].forEach(cb => cb(event));
    }
    return prevented.value;
  };

  (Platform as { OS: string }).OS = 'web';
  try {
    fn({ dispatchKey });
  } finally {
    cleanup();
    __resetKeyboardNavForTests();
    (Platform as { OS: string }).OS = origOs;
    if (hadWindow) {
      targetWin.addEventListener = origAdd;
      targetWin.removeEventListener = origRemove;
      targetWin.matchMedia = origMatchMedia;
    } else {
      delete g.window;
    }
  }
};

describe('Core App Bugfix Regressions', () => {
  beforeEach(() => {
    storage.clearAll();
    SpotlightStorage.resetAll();
    KeybindingsStorage.reset();
    TextSizeStorage.set('normal');
    __resetKeyboardNavForTests();
    jest.clearAllMocks();
  });

  afterEach(() => {
    mockSpringSentinel = null;
    mockCaptureSharedValues = false;
    mockCapturedSharedValues.length = 0;
    jest.useRealTimers();
    cleanup();
  });

  // ── BUG-CORE-01, 02, 03: GameBoard selection, confirm timer & rapid 4th-tap ──

  describe('GameBoard live state, turn lock & rapid invalid-trio flush', () => {
    it('BUG-CORE-01a: refreshes selected card snapshots on in-place attribute mutations', () => {
      jest.useFakeTimers();
      const initialCards: CardType[] = [
        mkCard('c1', 'oval', 'red', 1),
        mkCard('c2', 'oval', 'green', 1),
        mkCard('c3', 'oval', 'purple', 1),
        mkCard('c4', 'diamond', 'red', 2),
      ];
      const onMatch = jest.fn();
      const onInvalid = jest.fn();

      const view = render(
        <GameBoard
          cards={initialCards}
          onMatch={onMatch}
          onInvalidSelection={onInvalid}
          playerStats={DEFAULT_PLAYER_STATS}
          isPlayerTurn
          activeAttributes={['shape', 'color', 'number']}
          quietRewards
        />
      );

      // Select c1 and c2
      act(() => {
        fireEvent(view.getByTestId('card-oval-red-1-solid'), 'pressIn');
        fireEvent(view.getByTestId('card-oval-green-1-solid'), 'pressIn');
      });

      // Enemy mutates c1's color from red -> green in-place (now c1=green, c2=green, c3=purple is INVALID!)
      const mutatedCards: CardType[] = [
        mkCard('c1', 'oval', 'green', 1),
        mkCard('c2', 'oval', 'green', 1),
        mkCard('c3', 'oval', 'purple', 1),
        mkCard('c4', 'diamond', 'red', 2),
      ];
      view.rerender(
        <GameBoard
          cards={mutatedCards}
          onMatch={onMatch}
          onInvalidSelection={onInvalid}
          playerStats={DEFAULT_PLAYER_STATS}
          isPlayerTurn
          activeAttributes={['shape', 'color', 'number']}
          quietRewards
        />
      );

      // Tapping c3 must judge against live mutated c1 (invalid!) rather than stale red snapshot
      act(() => {
        fireEvent(view.getByTestId('card-oval-purple-1-solid'), 'pressIn');
      });
      act(() => {
        jest.advanceTimersByTime(CARD_MOTION.confirmMs + 10);
      });

      expect(onMatch).not.toHaveBeenCalled();
      expect(onInvalid).toHaveBeenCalledTimes(1);
      expect(onInvalid.mock.calls[0][0][0].color).toBe('green');
    });

    it('BUG-CORE-01b: prunes newly locked selected cards when board updates in-place', () => {
      const initialCards: CardType[] = [
        mkCard('c1', 'oval', 'red', 1),
        mkCard('c2', 'oval', 'green', 1),
        mkCard('c3', 'oval', 'purple', 1),
        mkCard('c4', 'diamond', 'red', 2),
      ];
      const onSelectedCardsChange = jest.fn();
      const lockedView = render(
        <GameBoard
          cards={initialCards}
          onMatch={jest.fn()}
          onInvalidSelection={jest.fn()}
          onSelectedCardsChange={onSelectedCardsChange}
          playerStats={DEFAULT_PLAYER_STATS}
          isPlayerTurn
          activeAttributes={['shape', 'color', 'number']}
          quietRewards
        />
      );
      act(() => {
        fireEvent(lockedView.getByTestId('card-oval-red-1-solid'), 'pressIn');
      });
      lockedView.rerender(
        <GameBoard
          cards={[
            mkCard('c1', 'oval', 'red', 1, { locked: true }),
            initialCards[1],
            initialCards[2],
            initialCards[3],
          ]}
          onMatch={jest.fn()}
          onInvalidSelection={jest.fn()}
          onSelectedCardsChange={onSelectedCardsChange}
          playerStats={DEFAULT_PLAYER_STATS}
          isPlayerTurn
          activeAttributes={['shape', 'color', 'number']}
          quietRewards
        />
      );
      const lastSelection =
        onSelectedCardsChange.mock.calls[onSelectedCardsChange.mock.calls.length - 1][0];
      expect(lastSelection).toEqual([]);
    });

    it('BUG-CORE-02: cancels pending 80ms confirmation if isPlayerTurn turns false before confirmMs fires', () => {
      jest.useFakeTimers();
      const cards: CardType[] = [
        mkCard('c1', 'oval', 'red', 1),
        mkCard('c2', 'oval', 'green', 1),
        mkCard('c3', 'oval', 'purple', 1),
      ];
      const onMatch = jest.fn();

      const view = render(
        <GameBoard
          cards={cards}
          onMatch={onMatch}
          onInvalidSelection={jest.fn()}
          playerStats={DEFAULT_PLAYER_STATS}
          isPlayerTurn
          activeAttributes={['shape', 'color', 'number']}
          quietRewards
        />
      );

      act(() => {
        fireEvent(view.getByTestId('card-oval-red-1-solid'), 'pressIn');
        fireEvent(view.getByTestId('card-oval-green-1-solid'), 'pressIn');
        fireEvent(view.getByTestId('card-oval-purple-1-solid'), 'pressIn');
      });

      // Turn ends / game pauses 20ms later (before 80ms confirmMs elapses)
      act(() => {
        jest.advanceTimersByTime(20);
      });
      view.rerender(
        <GameBoard
          cards={cards}
          onMatch={onMatch}
          onInvalidSelection={jest.fn()}
          playerStats={DEFAULT_PLAYER_STATS}
          isPlayerTurn={false}
          activeAttributes={['shape', 'color', 'number']}
          quietRewards
        />
      );

      act(() => {
        jest.advanceTimersByTime(CARD_MOTION.confirmMs + 50);
      });

      expect(onMatch).not.toHaveBeenCalled();
    });

    it('BUG-CORE-03: rapid 4th tap during an invalid trio confirm window commits miss cleanly so subsequent [b1, b2, b3] taps match', () => {
      jest.useFakeTimers();
      const cards: CardType[] = [
        mkCard('a1', 'oval', 'red', 1),
        mkCard('a2', 'oval', 'red', 2),
        mkCard('a3', 'oval', 'green', 3), // invalid trio with a1+a2
        mkCard('b1', 'diamond', 'red', 1),
        mkCard('b2', 'diamond', 'green', 1),
        mkCard('b3', 'diamond', 'purple', 1), // valid trio
      ];
      const onMatch = jest.fn();
      const onInvalid = jest.fn();

      const view = render(
        <GameBoard
          cards={cards}
          onMatch={onMatch}
          onInvalidSelection={onInvalid}
          playerStats={DEFAULT_PLAYER_STATS}
          isPlayerTurn
          activeAttributes={['shape', 'color', 'number']}
          quietRewards
        />
      );

      // Rapidly tap invalid [a1, a2, a3], then tap 4th card inside the 80ms confirm window (flushes miss without pre-selecting behind mismatch modal)
      act(() => {
        fireEvent(view.getByTestId('card-oval-red-1-solid'), 'pressIn');
        fireEvent(view.getByTestId('card-oval-red-2-solid'), 'pressIn');
        fireEvent(view.getByTestId('card-oval-green-3-solid'), 'pressIn');
        fireEvent(view.getByTestId('card-diamond-red-1-solid'), 'pressIn');
      });

      expect(onInvalid).toHaveBeenCalledTimes(1);

      // Subsequent fresh [b1, b2, b3] taps during the shake recovery window must match cleanly without tap 5 wiping b1
      act(() => {
        fireEvent(view.getByTestId('card-diamond-red-1-solid'), 'pressIn');
        fireEvent(view.getByTestId('card-diamond-green-1-solid'), 'pressIn');
        fireEvent(view.getByTestId('card-diamond-purple-1-solid'), 'pressIn');
      });

      act(() => {
        jest.advanceTimersByTime(CARD_MOTION.confirmMs + 20);
      });

      expect(onMatch).toHaveBeenCalledTimes(1);
      expect(onMatch.mock.calls[0][0].map((c: CardType) => c.id)).toEqual(['b1', 'b2', 'b3']);
    });
  });

  // ── BUG-CORE-04: useModalMotion mid-exit dependency change ────────────────

  describe('BUG-CORE-04: useModalMotion exit completion', () => {
    it('unmounts cleanly even if options change mid-exit animation', () => {
      jest.useFakeTimers();
      const { result, rerender } = renderHook(
        ({ visible, travelY }: { visible: boolean; travelY: number }) =>
          useModalMotion(visible, { travelY, instant: false }),
        { initialProps: { visible: true, travelY: 20 } }
      );
      expect(result.current.rendered).toBe(true);

      // Begin exit
      rerender({ visible: false, travelY: 20 });
      expect(result.current.rendered).toBe(true);
      expect(result.current.closing).toBe(true);

      // Mid-exit prop change (e.g. reduced motion or layout travelY update) cancels timer
      act(() => {
        jest.advanceTimersByTime(40);
      });
      rerender({ visible: false, travelY: 32 });

      // Must still finish closing instead of remaining stuck rendered forever
      act(() => {
        jest.advanceTimersByTime(500);
      });
      expect(result.current.rendered).toBe(false);
      expect(result.current.closing).toBe(false);
    });
  });

  // ── BUG-CORE-05: MotionModal.web zero orphan DOM nodes on mount/unmount ───

  describe('BUG-CORE-05: MotionModal.web attaches/detaches cleanly in layout effect', () => {
    it('does not leak orphan divs on document.body across mount/StrictMode/unmount', () => {
      const children: { parentNode: unknown; setAttribute: jest.Mock }[] = [];
      const mockBody = {
        appendChild: jest.fn((el: { parentNode: unknown }) => {
          el.parentNode = mockBody;
          children.push(el as { parentNode: unknown; setAttribute: jest.Mock });
          return el;
        }),
        removeChild: jest.fn((el: { parentNode: unknown }) => {
          el.parentNode = null;
          const idx = children.indexOf(el as { parentNode: unknown; setAttribute: jest.Mock });
          if (idx >= 0) children.splice(idx, 1);
          return el;
        }),
      };
      const mockHead = { appendChild: jest.fn() };
      const g = globalThis as unknown as { document?: unknown; window?: Record<string, unknown> };
      const origDoc = g.document;
      const origWin = g.window;
      g.window = {
        addEventListener: jest.fn(),
        removeEventListener: jest.fn(),
      };
      g.document = {
        body: mockBody,
        head: mockHead,
        addEventListener: jest.fn(),
        removeEventListener: jest.fn(),
        getElementById: jest.fn(() => null),
        createElement: jest.fn(() => ({
          parentNode: null,
          style: {},
          id: '',
          textContent: '',
          setAttribute: jest.fn(),
          removeAttribute: jest.fn(),
        })),
      };
      try {
        const view = render(
          <React.StrictMode>
            <MotionModalWeb visible interactive>
              <View testID="web-modal-child" />
            </MotionModalWeb>
          </React.StrictMode>
        );
        expect(children.length).toBe(1);
        view.unmount();
        expect(children.length).toBe(0);
      } finally {
        g.document = origDoc;
        g.window = origWin;
      }
    });
  });

  // ── BUG-CORE-06: useParticles stable identity ─────────────────────────────

  describe('BUG-CORE-06: useParticles stable Particles component identity', () => {
    it('preserves Particles component reference across particle spawns so live particles are never remounted', () => {
      jest.useFakeTimers();
      const { result } = renderHook(() => useParticles());
      const firstComp = result.current.Particles;

      act(() => {
        result.current.spawnParticles(5, { x: 100, y: 100 }, 'sparkle');
      });
      expect(result.current.Particles).toBe(firstComp);

      act(() => {
        result.current.spawnParticles(5, { x: 200, y: 200 }, 'explosion');
      });
      expect(result.current.Particles).toBe(firstComp);

      act(() => {
        jest.advanceTimersByTime(2500);
      });
      expect(result.current.Particles).toBe(firstComp);
    });
  });

  // ── BUG-CORE-07: SettingsSheet reset + child modal protection ─────────────

  describe('BUG-CORE-07: SettingsSheet guidesResetDone & child modal isolation', () => {
    it('resets guidesResetDone banner when reopening SettingsSheet', () => {
      const view = render(
        <SafeAreaProvider initialMetrics={SAFE_METRICS}>
          <SettingsSheet visible onClose={jest.fn()} />
        </SafeAreaProvider>
      );

      const resetBtn = view.getByTestId('options-spotlight-guides-reset');
      expect(resetBtn).toHaveTextContent('RESET');
      fireEvent.press(resetBtn);
      expect(view.getByTestId('options-spotlight-guides-reset')).toHaveTextContent('DONE');

      // Close and reopen SettingsSheet
      view.rerender(
        <SafeAreaProvider initialMetrics={SAFE_METRICS}>
          <SettingsSheet visible={false} onClose={jest.fn()} />
        </SafeAreaProvider>
      );
      view.rerender(
        <SafeAreaProvider initialMetrics={SAFE_METRICS}>
          <SettingsSheet visible onClose={jest.fn()} />
        </SafeAreaProvider>
      );

      expect(view.getByTestId('options-spotlight-guides-reset')).toHaveTextContent('RESET');
    });
  });

  // ── BUG-CORE-08 & 22: DifficultySelection & useKeyboardNav repeat guard ───

  describe('BUG-CORE-08 & BUG-CORE-22: Keyboard priority stack & key-repeat guard', () => {
    it('DifficultySelection yields Enter/Escape to higher-priority modals via useKeyboardNav', () => {
      withWebKeyEnv(win => {
        const onStart = jest.fn();
        const onExitGame = jest.fn();
        const modalConfirm = jest.fn();
        const modalCancel = jest.fn();

        const Harness = ({ modalOpen }: { modalOpen: boolean }) => {
          useKeyboardNav({
            enabled: modalOpen,
            priority: KEY_PRIORITY.MODAL,
            onConfirm: modalConfirm,
            onCancel: modalCancel,
          });
          return (
            <SafeAreaProvider initialMetrics={SAFE_METRICS}>
              <DifficultySelection onStart={onStart} onExitGame={onExitGame} />
            </SafeAreaProvider>
          );
        };

        const view = render(<Harness modalOpen />);
        act(() => {
          win.dispatchKey('Enter');
          win.dispatchKey('Escape');
        });
        expect(modalConfirm).toHaveBeenCalledTimes(1);
        expect(modalCancel).toHaveBeenCalledTimes(1);
        expect(onStart).not.toHaveBeenCalled();
        expect(onExitGame).not.toHaveBeenCalled();

        // Once modal closes, DifficultySelection receives Enter cleanly
        view.rerender(<Harness modalOpen={false} />);
        act(() => {
          win.dispatchKey('Enter');
        });
        expect(onStart).toHaveBeenCalledTimes(1);
      });
    });

    it('useKeyboardNav ignores key-repeat on one-shot actions (Sacrifice/Confirm/CardSlot) while allowing nav repeat', () => {
      withWebKeyEnv(win => {
        const onSacrifice = jest.fn();
        const onConfirm = jest.fn();
        const onCardSlot = jest.fn();
        const onNavigate = jest.fn();

        const Harness = () => {
          useKeyboardNav({
            priority: KEY_PRIORITY.SCREEN,
            onSacrifice,
            onConfirm,
            onCardSlot,
            onNavigate,
          });
          return <View />;
        };

        render(<Harness />);
        act(() => {
          win.dispatchKey('s', { repeat: false });
          win.dispatchKey('s', { repeat: true });
          win.dispatchKey('Enter', { repeat: true });
          win.dispatchKey('1', { repeat: true });
          win.dispatchKey('ArrowDown', { repeat: false });
          win.dispatchKey('ArrowDown', { repeat: true });
        });

        expect(onSacrifice).toHaveBeenCalledTimes(1);
        expect(onConfirm).toHaveBeenCalledTimes(0);
        expect(onCardSlot).toHaveBeenCalledTimes(0);
        expect(onNavigate).toHaveBeenCalledTimes(2);
      });
    });

    it('SpotlightOverlay ignores repeat, modifier combos, and editable inputs', async () => {
      const origOs = Platform.OS;
      const g = globalThis as unknown as { window?: Record<string, unknown> };
      const hadWindow = 'window' in g && g.window !== undefined;
      const targetWin = (hadWindow ? g.window! : (g.window = {})) as Record<string, unknown>;
      const origAdd = targetWin.addEventListener;
      const origRemove = targetWin.removeEventListener;
      const origMatchMedia = targetWin.matchMedia;
      const listeners = new Map<string, Set<(e: unknown) => void>>();
      targetWin.addEventListener = (type: string, cb: (e: unknown) => void) => {
        let set = listeners.get(type);
        if (!set) {
          set = new Set();
          listeners.set(type, set);
        }
        set.add(cb);
      };
      targetWin.removeEventListener = (type: string, cb: (e: unknown) => void) => {
        listeners.get(type)?.delete(cb);
      };
      targetWin.matchMedia = () => ({
        matches: false,
        addEventListener: () => {},
        removeEventListener: () => {},
      });
      const dispatch = (
        key: string,
        opts?: {
          repeat?: boolean;
          ctrlKey?: boolean;
          target?: { tagName?: string; isContentEditable?: boolean } | null;
        }
      ) => {
        const event = {
          key,
          repeat: Boolean(opts?.repeat),
          metaKey: false,
          ctrlKey: Boolean(opts?.ctrlKey),
          altKey: false,
          defaultPrevented: false,
          target: opts?.target ?? null,
          preventDefault: () => {},
          stopPropagation: () => {},
        };
        const set = listeners.get('keydown');
        if (set) [...set].forEach(cb => cb(event));
      };

      (Platform as { OS: string }).OS = 'web';
      let view: ReturnType<typeof render> | null = null;
      try {
        let ctrl: ReturnType<typeof useSpotlight> | null = null;
        const Harness = () => {
          ctrl = useSpotlight();
          React.useEffect(() => {
            const refA = { current: null };
            const refB = { current: null };
            ctrl!.registerTarget({
              id: 'combat:foe-bar',
              ref: refA,
              measure: () => Promise.resolve({ x: 10, y: 20, width: 120, height: 32 }),
            });
            ctrl!.registerTarget({
              id: 'combat:board',
              ref: refB,
              measure: () => Promise.resolve({ x: 10, y: 120, width: 300, height: 300 }),
            });
            return () => {
              ctrl!.unregisterTarget('combat:foe-bar', refA);
              ctrl!.unregisterTarget('combat:board', refB);
            };
          }, []);
          return <View />;
        };

        view = render(
          <SafeAreaProvider initialMetrics={SAFE_METRICS}>
            <SpotlightAppProvider>
              <Harness />
            </SpotlightAppProvider>
          </SafeAreaProvider>
        );

        await act(async () => {
          ctrl!.triggerTour('combat_first_battle', { force: true });
          await Promise.resolve();
          await Promise.resolve();
        });
        expect(ctrl!.session?.stepIndex).toBe(0);
        expect(ctrl!.session?.rect).not.toBeNull();

        // Repeat, ctrl+Enter, and Enter inside INPUT must NOT advance or skip the tour
        await act(async () => {
          dispatch('Enter', { repeat: true });
          dispatch('Enter', { ctrlKey: true });
          dispatch('Escape', { repeat: true });
          dispatch('Enter', { target: { tagName: 'INPUT' } });
          dispatch('Escape', { target: { tagName: 'TEXTAREA' } });
          await Promise.resolve();
        });
        expect(ctrl!.session?.stepIndex).toBe(0);

        // Clean single Enter advances step 0 -> step 1
        await act(async () => {
          dispatch('Enter', { repeat: false });
          await Promise.resolve();
        });
        expect(ctrl!.session?.stepIndex).toBe(1);
      } finally {
        view?.unmount();
        (Platform as { OS: string }).OS = origOs;
        if (hadWindow) {
          targetWin.addEventListener = origAdd;
          targetWin.removeEventListener = origRemove;
          targetWin.matchMedia = origMatchMedia;
        } else {
          delete g.window;
        }
      }
    });
  });

  // ── BUG-CORE-09 & 10: FreePlayMode formatSprintTime & replaceMatchedCards ─

  describe('BUG-CORE-09 & BUG-CORE-10: FreePlayMode sprint formatting & card dealing SFX', () => {
    it('carries rounded seconds cleanly into minutes instead of emitting 60.0s or 1:60', () => {
      expect(formatSprintTime(59400)).toBe('59.4s');
      expect(formatSprintTime(59990)).toBe('1:00');
      expect(formatSprintTime(119600)).toBe('2:00');
      expect(formatSprintTime(60000)).toBe('1:00');
    });

    it('calls playCardDealing synchronously after replacing cards and avoids claiming copied when clipboard fails', async () => {
      jest.useFakeTimers();
      const view = render(
        <SafeAreaProvider initialMetrics={SAFE_METRICS}>
          <FreePlayMode onExit={jest.fn()} />
        </SafeAreaProvider>
      );

      // Launch Daily 3-Min Score Attack from the Free Play hub
      fireEvent.press(view.getByTestId('freeplay-daily-launch'));

      // Select any 3 actual card pressables to trigger match/invalid replacement (both call replaceMatchedCards)
      const cardNodes = view.getAllByTestId(/^card-(oval|diamond|squiggle)-/);
      expect(cardNodes.length).toBeGreaterThanOrEqual(3);
      act(() => {
        fireEvent(cardNodes[0], 'pressIn');
        fireEvent(cardNodes[1], 'pressIn');
        fireEvent(cardNodes[2], 'pressIn');
      });
      act(() => {
        jest.advanceTimersByTime(CARD_MOTION.confirmMs + 500);
      });
      expect(playCardDealing).toHaveBeenCalledWith(3, 30);

      // Advance full 180s daily timer to reach Daily results screen and press Share when clipboard fails
      act(() => {
        jest.advanceTimersByTime(181_000);
      });
      const copyBtn = view.getByTestId('freeplay-daily-copy-share');
      (Clipboard.setStringAsync as jest.Mock).mockRejectedValueOnce(new Error('denied'));
      await act(async () => {
        fireEvent.press(copyBtn);
        await Promise.resolve();
      });
      expect(view.queryByText(/Copied Share Card/i)).toBeNull();
    });
  });

  // ── BUG-CORE-11 & 12: Card countdown units, doubler badge & unique SVG IDs ─

  describe('BUG-CORE-11 & BUG-CORE-12: Card timers, doubler label & SVG stripe pattern IDs', () => {
    it('keeps ms-based enemy countdown in ms during its final 120ms and shows TRICK_RULES.curseMultiplier on doubler badge', () => {
      const card = mkCard('c-timer', 'oval', 'red', 1, {
        hasCountdown: true,
        countdownTimer: 15000,
      });
      const view = render(<Card card={card} onClick={jest.fn()} />);
      expect(view.getByText('15s')).toBeTruthy();

      // Drop into final 100ms — must display "1s" (NOT "100s")!
      view.rerender(
        <Card card={{ ...card, countdownTimer: 100 }} onClick={jest.fn()} />
      );
      expect(view.getByText('1s')).toBeTruthy();
      expect(view.queryByText('100s')).toBeNull();
    });

    it('renders TRICK_RULES.curseMultiplier on doubler card badge instead of stale ×2', () => {
      const doublerCard = mkCard('c-dbl', 'diamond', 'green', 1, { doubler: true });
      const dblView = render(<Card card={doublerCard} onClick={jest.fn()} />);
      expect(dblView.getByText(`×${TRICK_RULES.curseMultiplier}`)).toBeTruthy();
      expect(dblView.queryByText('×2')).toBeNull();
    });

    it('generates globally unique SVG <Pattern id> for identical striped cards', () => {
      const stripedA = mkCard('s1', 'oval', 'red', 1, { shading: 'striped' });
      const stripedB = mkCard('s2', 'oval', 'red', 1, { shading: 'striped' });
      const view = render(
        <View>
          <Card card={stripedA} onClick={jest.fn()} />
          <Card card={stripedB} onClick={jest.fn()} />
        </View>
      );
      const patterns = view.getAllByTestId('svg-Pattern');
      expect(patterns.length).toBe(2);
      expect(patterns[0].props.id).not.toBe(patterns[1].props.id);
    });
  });

  // ── BUG-CORE-13: MainMenu Dojo URL subpath resolution ─────────────────────

  describe('BUG-CORE-13: MainMenu resolveDojoUrl resolves clean /guide URL without /dojo', () => {
    it('resolves /nshapes/guide/ when hosted under /nshapes/ and /guide at root', () => {
      const origOs = Platform.OS;
      (Platform as { OS: string }).OS = 'web';
      try {
        expect(resolveDojoUrl('/nshapes/')).toBe('/nshapes/guide/');
        expect(resolveDojoUrl('/nshapes')).toBe('/nshapes/guide/');
        expect(resolveDojoUrl('/nshapes/dev/adventure')).toBe('/nshapes/guide/');
        expect(resolveDojoUrl('/')).toBe('/guide');
      } finally {
        (Platform as { OS: string }).OS = origOs;
      }
    });
  });

  // ── BUG-CORE-14 & 15: Kraken's Grasp & enemyEffects fixes ─────────────────

  describe('BUG-CORE-14 & BUG-CORE-15: Enemy effects correctness', () => {
    it("Kraken's Grasp never locks a weapon when 0 valid cards exist for a tentacle", () => {
      const kraken = createKrakensGrasp();
      const dudBoard = [mkCard('d1', 'oval', 'red', 1, { isDud: true })];
      kraken.onRoundStart(dudBoard);
      kraken.onTick(10000, dudBoard, () => 0.1);
      expect(kraken.getStatModifiers()).toEqual({});
      expect(kraken.getUIModifiers().weaponCounters).toBeUndefined();
    });

    it('BombEffect respects minBoardSize when multiple bombs expire on the same tick and clamps negative time', () => {
      const state: Record<string, unknown> = {
        bombTimers: { b1: 500, b2: 500 },
      };
      const board = [
        mkCard('b1', 'oval', 'red', 1, { hasBomb: true, bombTimer: 0.5 }),
        mkCard('b2', 'oval', 'green', 1, { hasBomb: true, bombTimer: 0.5 }),
        mkCard('c3'),
        mkCard('c4'),
        mkCard('c5'),
        mkCard('c6'),
        mkCard('c7'),
      ];
      // board.length=7, minBoardSize=6 -> at most 1 bomb may remove a card; the blocked bomb disarms cleanly (no 0s zombie)
      const res = BombEffect.onTick!(1000, board, state, { minBoardSize: 6 });
      expect(res.cardsToRemove?.length).toBe(1);
      expect(res.cardModifications).toContainEqual({
        cardId: 'b2',
        changes: { hasBomb: false, bombTimer: undefined },
      });
      const ui = BombEffect.getUIModifiers!(state, { minBoardSize: 6 });
      expect(ui.showBombCards).toBeUndefined();
    });

    it('CountdownEffect recovers when valid cards return after an all-dud board and handles timer === 0', () => {
      const state: Record<string, unknown> = {};
      const dudsOnly = [mkCard('d1', 'oval', 'red', 1, { isDud: true })];
      CountdownEffect.onRoundStart!(dudsOnly, state, { countdownMs: 8000 }, () => 0);

      // Next tick with a valid card must assign countdown instead of staying bricked
      const freshBoard = [mkCard('v1', 'oval', 'red', 1)];
      const tickRes = CountdownEffect.onTick!(500, freshBoard, state, { countdownMs: 8000 }, () => 0);
      expect(tickRes.cardModifications).toContainEqual({
        cardId: 'v1',
        changes: { hasCountdown: true, countdownTimer: 8000 },
      });

      // countdownTimer === 0 must expire instead of resetting via `0 || countdownMs`
      state.countdownTimer = 0;
      const expireRes = CountdownEffect.onTick!(100, freshBoard, state, { countdownMs: 8000 }, () => 0);
      expect(expireRes.healthDelta).toBe(-1);
    });

    it('ExtraCardRemovalOnMatchEffect never picks already-matched cards from the board', () => {
      const board = [
        mkCard('m1'),
        mkCard('m2'),
        mkCard('m3'),
        mkCard('stay1'),
        mkCard('stay2'),
        mkCard('stay3'),
        mkCard('stay4'),
      ];
      const matched = [board[0], board[1], board[2]];
      for (let i = 0; i < 20; i++) {
        const res = ExtraCardRemovalOnMatchEffect.onValidMatch!(
          matched,
          board,
          {},
          { count: 1, minBoardSize: 6 },
          () => (i % 7) / 7
        );
        expect(res.cardsToRemove).toHaveLength(1);
        expect(['m1', 'm2', 'm3']).not.toContain(res.cardsToRemove![0]);
      }
    });

    it('composeEffects resets countdown/bomb state on round boundaries and merges HintDisableEffect without undefined clobber', () => {
      const enemy = composeEffects(
        { name: 'Dual', tier: 2, description: 'Test', defeatConditionText: 'Test' },
        [
          { behavior: HintDisableEffect, config: { disableAuto: true } },
          { behavior: HintDisableEffect, config: { disableManual: true } },
          { behavior: CountdownEffect, config: { countdownMs: 10000 } },
        ]
      );
      const board = [mkCard('c1'), mkCard('c2')];
      enemy.onRoundStart(board, () => 0);
      const uiBefore = enemy.getUIModifiers();
      expect(uiBefore.disableAutoHint).toBe(true);
      expect(uiBefore.disableManualHint).toBe(true);
      expect(uiBefore.showCountdownCards).toHaveLength(1);

      enemy.onRoundEnd();
      expect(enemy.getUIModifiers().showCountdownCards).toBeUndefined();
    });
  });

  // ── BUG-CORE-16: matchResolution & weaponEffects ──────────────────────────

  describe('BUG-CORE-16: matchResolution Echo shackles & timeGain cap, weaponEffects fire bridge', () => {
    it('resolveMatch breaks linked partners for shackled Echo Sets and enforces timeGainContext cap on Echoes', () => {
      const board: CardType[] = [
        mkCard('m0', 'oval', 'red', 1),
        mkCard('m1', 'oval', 'red', 2),
        mkCard('m2', 'oval', 'red', 3),
        mkCard('e0', 'diamond', 'green', 1, { shackle: 'e1' }),
        mkCard('e1', 'diamond', 'green', 2, { shackle: 'e0' }),
        mkCard('e2', 'diamond', 'green', 3),
        mkCard('linked-partner', 'squiggle', 'purple', 1),
        mkCard('filler-1', 'squiggle', 'purple', 2),
        mkCard('filler-2', 'squiggle', 'purple', 2),
      ];
      const stats: PlayerStats = {
        ...DEFAULT_PLAYER_STATS,
        echoChance: 100,
        timeGainChance: 100,
        timeGainAmount: 10,
        effectCaps: {
          ...DEFAULT_EFFECT_CAPS,
          echo: 100,
          timeGain: 100,
        },
      };
      // Connect slot 3 (shackled echo card e0) to slot 6 (linked-partner), with timeGain cap already reached (1/1)
      const res = resolveMatch({
        board,
        selected: [board[0], board[1], board[2]],
        playerStats: stats,
        weapons: [],
        activeAttributes: ['shape', 'color', 'number'],
        connections: [{ id: 'c1', positionA: 3, positionB: 6, createdAt: 0 }],
        timeGainContext: { triggersThisRound: 1, effectiveCap: 1 },
        graceUsed: false,
        rng: () => 0.1,
      });

      // Shackled Echo Set matched both e0 & e1 -> must break linked-partner at slot 6
      expect(res.connectedCards.map(c => c.id)).toContain('linked-partner');
      // Time gain cap (1/1) must block BOTH primary AND Echo time gain
      expect(res.weaponEffects.bonusTime).toBe(0);
      expect(res.weaponEffects.timeGainTriggered).toBe(false);
    });

    it('onEcho fireCard bridge does not emit false Fire notification when no candidate cards remain', () => {
      const board: CardType[] = [
        mkCard('m0', 'oval', 'red', 1),
        mkCard('m1', 'oval', 'red', 2),
        mkCard('m2', 'oval', 'red', 3),
        mkCard('e0', 'diamond', 'green', 1),
        mkCard('e1', 'diamond', 'green', 2),
        mkCard('e2', 'diamond', 'green', 3),
        mkCard('already-lit', 'squiggle', 'purple', 1, { onFire: true }),
      ];
      const bridgeWeapon: Weapon = {
        id: 'echo-fire-bridge',
        name: 'Phoenix Echo',
        rarity: 'legendary',
        level: 1,
        description: 'Echoes ignite cards',
        shortDescription: 'Echoes ignite',
        price: 50,
        effects: {},
        specialEffect: 'bridge',
        bridgeEffect: { trigger: 'onEcho', chance: 100, effect: 'fireCard', amount: 1 },
      };
      const stats: PlayerStats = {
        ...DEFAULT_PLAYER_STATS,
        echoChance: 100,
        fireSpreadChance: 100,
        effectCaps: { ...DEFAULT_EFFECT_CAPS, echo: 100, fire: 100 },
      };
      const res = processWeaponEffects(
        board,
        [board[0], board[1], board[2]],
        stats,
        [bridgeWeapon],
        ['shape', 'color', 'number'],
        false,
        undefined,
        false,
        () => 0.01
      );
      expect(res.notifications).not.toContain('Phoenix Echo: Fire!');
    });
  });

  // ── BUG-CORE-17: Endless round > 10 attributes ────────────────────────────

  describe('BUG-CORE-17: getActiveAttributesForRound post-round-10 scaling', () => {
    it('maintains final progression tier for rounds > 10 instead of dropping to 2 attributes', () => {
      expect(getActiveAttributesForRound(11, 'medium')).toEqual([
        'shape',
        'color',
        'number',
        'shading',
        'background',
      ]);
      expect(getActiveAttributesForRound(15, 'hard')).toEqual([
        'shape',
        'color',
        'number',
        'shading',
        'background',
      ]);
      expect(getActiveAttributesForRound(12, 'easy')).toEqual(['shape', 'color', 'number']);
    });
  });

  // ── BUG-CORE-18: Storage QuotaExceededError / SecurityError resilience ────

  describe('BUG-CORE-18: Storage quota / security error resilience', () => {
    it('createBoolPref, KeybindingsStorage, TextSizeStorage & SpotlightStorage survive throwing MMKV writes and preserve in-memory state', () => {
      const throwingStore = {
        getBoolean: () => {
          throw new Error('SecurityError');
        },
        set: () => {
          throw new Error('QuotaExceededError');
        },
      };
      const pref = createBoolPref(throwingStore, 'test_bool_key', true);
      const listener = jest.fn();
      pref.subscribe(listener);

      expect(pref.get()).toBe(true);
      expect(() => pref.set(false)).not.toThrow();
      expect(pref.get()).toBe(false);
      expect(listener).toHaveBeenCalledWith(false);

      const setSpy = jest.spyOn(storage, 'set').mockImplementation(() => {
        throw new Error('QuotaExceededError');
      });
      const getSpy = jest.spyOn(storage, 'getString').mockImplementation(() => {
        throw new Error('SecurityError');
      });

      expect(() => TextSizeStorage.set('large')).not.toThrow();
      expect(TextSizeStorage.get()).toBe('large');

      expect(() => KeybindingsStorage.bindAction('hint', 'k')).not.toThrow();
      expect(KeybindingsStorage.get().hint).toEqual(['k']);

      expect(() => SpotlightStorage.markSeen('combat_first_battle')).not.toThrow();
      expect(SpotlightStorage.hasSeen('combat_first_battle')).toBe(true);

      setSpy.mockRestore();
      getSpy.mockRestore();
    });
  });

  // ── BUG-CORE-19 & 20: connectionUtils & codec UTF-8 validation ────────────

  describe('BUG-CORE-19 & BUG-CORE-20: connectionUtils symmetry & codec UTF-8 validation', () => {
    it('arePositionsConnected matches both sorted and unsorted BoardConnection pairs', () => {
      const connections = [{ id: 'c1', positionA: 5, positionB: 2, createdAt: 0 }];
      expect(arePositionsConnected(connections, 2, 5)).toBe(true);
      expect(arePositionsConnected(connections, 5, 2)).toBe(true);
      expect(arePositionsConnected(connections, 2, 3)).toBe(false);
    });

    it('decodeBase64Url round-trips valid Unicode and rejects malformed/truncated UTF-8 byte sequences', () => {
      const sample = 'NShapes ★ 🐾 — 100%';
      expect(decodeBase64Url(encodeBase64Url(sample))).toBe(sample);

      // Base64url for raw invalid UTF-8 bytes:
      // 0x80 (lone continuation byte) -> "gA"
      expect(decodeBase64Url('gA')).toBeNull();
      // 0xff (invalid lead byte) -> "_w"
      expect(decodeBase64Url('_w')).toBeNull();
      // 0xe2 0x82 (truncated 3-byte sequence) -> "4oI"
      expect(decodeBase64Url('4oI')).toBeNull();
      // 0xed 0xa0 0x80 (UTF-16 high surrogate U+D800) -> "7aCA"
      expect(decodeBase64Url('7aCA')).toBeNull();
    });
  });

  // ── BUG-CORE-21: useCombatSpotlights friendly statue & ash dud exclusion ──

  describe('BUG-CORE-21: useCombatSpotlights excludes Cairn statues & Ember Ash Duds', () => {
    it('does not classify Cairn Turtle statues or Ember Tiger Ash Duds as enemy hazards', () => {
      const cairnStatue = mkCard('cairn', 'oval', 'red', 1, { health: 2, cairnTier: 1 });
      const ashDud = mkCard('ash', 'oval', 'red', 1, { isDud: true, ashSetsLeft: 2 });
      const timedAshDud = mkCard('ash2', 'oval', 'red', 1, { isDud: true, ashUntil: 5000 });

      expect(isHazardCard(cairnStatue)).toBe(false);
      expect(hazardKindOfCard(cairnStatue)).toBeNull();
      expect(isHazardCard(ashDud)).toBe(false);
      expect(hazardKindOfCard(ashDud)).toBeNull();
      expect(isHazardCard(timedAshDud)).toBe(false);
      expect(hazardKindOfCard(timedAshDud)).toBeNull();

      // Genuine enemy hazards still classify cleanly
      expect(hazardKindOfCard(mkCard('enemy-armor', 'oval', 'red', 1, { health: 3 }))).toBe('armor');
      expect(hazardKindOfCard(mkCard('enemy-dud', 'oval', 'red', 1, { isDud: true }))).toBe('dud');
    });
  });

  // ── BUG-CORE-23: initAudio unlocks AudioContext even with SFX muted ───────

  describe('BUG-CORE-23: initAudio unlocks shared AudioContext when SFX is muted', () => {
    it('calls unlockAudio() even when SFX is disabled so Music can play', async () => {
      const realSounds = jest.requireActual('@/utils/sounds') as typeof import('@/utils/sounds');
      realSounds.setAudioEnabled(false);
      await realSounds.initAudio();
      expect(mockUnlockAudio).toHaveBeenCalledTimes(1);
      realSounds.setAudioEnabled(true);
    });
  });

  // ── BUG-CORE-24: Hooks & Notification fixes ───────────────────────────────

  describe('BUG-CORE-24: useAutoPlayer, useBurnTimer, useKeepAwake & Notification', () => {
    it('useAutoPlayer skips locked cards when picking a set', () => {
      jest.useFakeTimers();
      const onSelectCard = jest.fn();
      const cards: CardType[] = [
        mkCard('locked1', 'oval', 'red', 1, { locked: true }),
        mkCard('locked2', 'oval', 'green', 1, { locked: true }),
        mkCard('locked3', 'oval', 'purple', 1, { locked: true }),
        mkCard('c1', 'diamond', 'red', 1),
        mkCard('c2', 'diamond', 'green', 1),
        mkCard('c3', 'diamond', 'purple', 1),
      ];
      renderHook(() =>
        useAutoPlayer({
          isActive: true,
          isPaused: false,
          cards,
          activeAttributes: ['shape', 'color', 'number'],
          matchedCardIds: [],
          graces: 0,
          onSelectCard,
        })
      );
      act(() => {
        jest.advanceTimersByTime(800);
      });
      const pickedIds = onSelectCard.mock.calls.map(([c]: [CardType]) => c.id);
      expect(pickedIds).toEqual(['c1', 'c2', 'c3']);
      expect(pickedIds).not.toContain('locked1');
    });

    it('useBurnTimer treats fireStartTime === 0 as an active burn instead of falsy', () => {
      jest.useFakeTimers();
      const onComplete = jest.fn();
      renderHook(() =>
        useBurnTimer({
          isOnFire: true,
          fireStartTime: 0,
          isPaused: false,
          onComplete,
        })
      );
      act(() => {
        jest.advanceTimersByTime(2600);
      });
      expect(onComplete).toHaveBeenCalledTimes(1);
    });

    it('useKeepAwake re-acquires Web WakeLock sentinel when previous sentinel is released', async () => {
      const origOs = Platform.OS;
      const g = globalThis as unknown as {
        navigator?: Record<string, unknown>;
        window?: Record<string, unknown>;
      };
      const origNav = g.navigator;
      const origWin = g.window;

      const listeners = new Map<string, Set<() => void>>();
      let onReleaseCb: (() => void) | null = null;
      const mockSentinel = {
        released: false,
        release: jest.fn(() => Promise.resolve()),
        addEventListener: jest.fn((_type: string, cb: () => void) => {
          onReleaseCb = cb;
        }),
        removeEventListener: jest.fn(),
      };
      const secondSentinel = {
        released: false,
        release: jest.fn(() => Promise.resolve()),
        addEventListener: jest.fn(),
        removeEventListener: jest.fn(),
      };
      const requestMock = jest
        .fn()
        .mockResolvedValueOnce(mockSentinel)
        .mockResolvedValueOnce(secondSentinel);

      (Platform as { OS: string }).OS = 'web';
      g.navigator = { wakeLock: { request: requestMock } };
      g.window = {
        addEventListener: (type: string, cb: () => void) => {
          if (!listeners.has(type)) listeners.set(type, new Set());
          listeners.get(type)!.add(cb);
        },
        removeEventListener: (type: string, cb: () => void) => {
          listeners.get(type)?.delete(cb);
        },
      };

      try {
        const { unmount } = renderHook(() => useKeepAwake(true));
        await act(async () => {
          await Promise.resolve();
        });
        expect(requestMock).toHaveBeenCalledTimes(1);
        expect(onReleaseCb).not.toBeNull();

        // Simulate browser/OS releasing the wake lock -> must re-acquire cleanly
        mockSentinel.released = true;
        await act(async () => {
          onReleaseCb!();
          await Promise.resolve();
        });
        expect(requestMock).toHaveBeenCalledTimes(2);
        unmount();
        expect(secondSentinel.release).toHaveBeenCalledTimes(1);
      } finally {
        (Platform as { OS: string }).OS = origOs;
        g.navigator = origNav;
        g.window = origWin;
      }
    });

    it('Notification cleanup cancels pending exit callback when message changes or unmounts', () => {
      jest.useFakeTimers();
      const onClose = jest.fn();
      const view = render(<Notification message="First" type="info" duration={200} onClose={onClose} />);
      act(() => {
        jest.advanceTimersByTime(150);
      });
      view.unmount();
      act(() => {
        jest.advanceTimersByTime(1000);
      });
      expect(onClose).not.toHaveBeenCalled();
    });

    it('usePointerTilt preserves spring lift on pointer enter instead of overwriting it synchronously', () => {
      const origOs = Platform.OS;
      const g = globalThis as unknown as { window?: Record<string, unknown> };
      const hadWindow = 'window' in g && g.window !== undefined;
      const win = (hadWindow ? g.window! : (g.window = {})) as Record<string, unknown>;
      const origMatchMedia = win.matchMedia;
      win.matchMedia = (q: string) => ({
        matches: q.includes('hover: hover') || q.includes('pointer: fine'),
        addEventListener: () => {},
        removeEventListener: () => {},
      });
      (Platform as { OS: string }).OS = 'web';
      mockSpringSentinel = -999;
      mockCaptureSharedValues = true;
      mockCapturedSharedValues.length = 0;
      try {
        const { result } = renderHook(() => usePointerTilt({ liftPx: 4 }));
        act(() => {
          result.current.pointerHandlers.onPointerEnter?.({
            clientX: 50,
            clientY: 50,
            currentTarget: { getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }) },
          });
        });
        // lift is the 3rd shared value (rx, ry, lift, sheenX); must keep spring output (-999) instead of -4 snap
        const liftSv = mockCapturedSharedValues[2];
        expect(liftSv?.value).toBe(-999);
      } finally {
        mockSpringSentinel = null;
        mockCaptureSharedValues = false;
        mockCapturedSharedValues.length = 0;
        (Platform as { OS: string }).OS = origOs;
        if (hadWindow) {
          win.matchMedia = origMatchMedia;
        } else {
          delete g.window;
        }
      }
    });
  });

  // ── BUG-CORE-25: bigNumber, clipboard, fighterMigration/Roster, shop ──────

  describe('BUG-CORE-25: bigNumber, clipboard fallback, fighter migration & shop pool', () => {
    it('formatBigNumber and formatMultiplier never produce -0 / -×0 / ×1000', () => {
      expect(formatBigNumber(-0.01)).toBe('0');
      expect(formatMultiplier(-0.001)).toBe('×0');
      expect(formatMultiplier(999.6)).toBe('×1K');
    });

    it('copyToClipboard falls back to expo-clipboard when navigator.clipboard.writeText rejects', async () => {
      const origOs = Platform.OS;
      const g = globalThis as unknown as { navigator?: Record<string, unknown> };
      const origNav = g.navigator;
      (Platform as { OS: string }).OS = 'web';
      g.navigator = {
        clipboard: {
          writeText: jest.fn(() => Promise.reject(new Error('NotAllowedError'))),
        },
      };
      try {
        const ok = await copyToClipboard('SHARE-CODE');
        expect(ok).toBe(true);
        expect(Clipboard.setStringAsync).toHaveBeenCalledWith('SHARE-CODE');
      } finally {
        (Platform as { OS: string }).OS = origOs;
        g.navigator = origNav;
      }
    });

    it('fighterMigration and fighterRoster guard Object.prototype keys (__proto__/toString/constructor) and migrate all 7 legacy coach-mark keys', () => {
      expect(normalizeFighterName('__proto__')).toBe('__proto__');
      expect(normalizeFighterName('toString')).toBe('toString');
      expect(normalizeFighterName('constructor')).toBe('constructor');
      expect(isLegacyFighterName('__proto__')).toBe(false);
      expect(isLegacyFighterName('toString')).toBe(false);
      expect(isLegacyFighterName('constructor')).toBe(false);
      expect(normalizeCanonicalFighterName('__proto__')).toBeUndefined();
      expect(normalizeCanonicalFighterName('toString')).toBeUndefined();
      expect(normalizeCanonicalFighterName('constructor')).toBeUndefined();

      expect(migrateCoachMarkKey('passives_Badger')).toBe('passives_Panda');
      expect(migrateCoachMarkKey('passives_Pelican')).toBe('passives_Axolotl');
      expect(migrateCoachMarkKey('passives_Cinder Drake')).toBe('passives_Ember Tiger');
      expect(migrateCoachMarkKey('passives_Prism Frog')).toBe('passives_Plump Pig');
      expect(migrateCoachMarkKey('passives_Mimic Octopus')).toBe('passives_Crafty Platypus');
      expect(migrateCoachMarkKey('passives_Storm Jellyfish')).toBe('passives_Chill Capybara');
      expect(migrateCoachMarkKey('passives_Snap Viper')).toBe('passives_Sleepy Sloth');
      expect(migrateCoachMarkKey('passives_toString')).toBe('passives_toString');
    });

    it('getRandomShopWeapon falls back to obtainable weapons from other rarities when rolled rarity is maxed out', () => {
      // Force roll into legendary (< 0.001) while player already owns every maxCount:1 legendary weapon
      const legendaries = WEAPONS.filter(w => w.rarity === 'legendary');
      const maxedLegendaries = legendaries.flatMap(w =>
        Array.from({ length: w.maxCount ?? 1 }, (_, i) => ({ ...w, id: `${w.id}-${i}` }))
      );
      const randomSpy = jest.spyOn(Math, 'random').mockReturnValue(0.0001);
      try {
        expect(legendaries.length).toBeGreaterThan(0);
        expect(legendaries.every(w => w.maxCount !== undefined)).toBe(true);
        const picked = getRandomShopWeapon(maxedLegendaries, 10, 5);
        expect(picked.rarity).not.toBe('legendary');
        expect(canObtainWeapon(picked, maxedLegendaries)).toBe(true);
      } finally {
        randomSpy.mockRestore();
      }
    });

    it('DevResults sanitizes invalid ?level= and non-numeric ?stars=/?seed= without throwing', () => {
      mockRouterParams = { level: '99-99', stars: 'abc', seed: 'notanumber' };
      mockAdventureModeProps.mockClear();
      expect(() => render(<DevResults />)).not.toThrow();
      const resultsProps = mockAdventureModeProps.mock.calls[0]?.[0] as {
        devResult?: { levelId: string; stars: number };
      };
      expect(resultsProps?.devResult?.levelId).toBe('1-1');
      expect(resultsProps?.devResult?.stars).toBe(3);
    });

    it('DevAdventure treats empty ?seed= as undefined instead of coercing to 0', () => {
      mockRouterParams = { level: '99-99', seed: '' };
      mockAdventureModeProps.mockClear();
      render(<DevAdventure />);
      const advProps = mockAdventureModeProps.mock.calls[0]?.[0] as {
        devLevelId?: string;
        devSeed?: number;
      };
      expect(advProps?.devLevelId).toBeUndefined();
      expect(advProps?.devSeed).toBeUndefined();
    });
  });
});
