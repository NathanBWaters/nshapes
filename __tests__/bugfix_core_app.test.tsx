/**
 * Regression test suite for core-app bugfixes (BUG-CORE-01 .. BUG-CORE-26).
 */
import React from 'react';
import { View } from 'react-native';
import { act, cleanup, fireEvent, render, renderHook } from '@testing-library/react-native';
import * as Clipboard from 'expo-clipboard';
import GameBoard from '@/components/GameBoard';
import Card from '@/components/Card';
import { CARD_MOTION } from '@/components/CardMotion';
import { useModalMotion } from '@/components/ScreenTransition';
import { MotionModal as MotionModalWeb } from '@/components/MotionModal.web';
import { resolveDojoUrl } from '@/components/MainMenu';
import Notification from '@/components/Notification';
import { SettingsSheet } from '@/components/SettingsSheet';
import { useParticles } from '@/hooks/useParticles';
import { useAutoPlayer } from '@/hooks/useAutoPlayer';
import { useBurnTimer } from '@/hooks/useBurnTimer';
import { useKeepAwake } from '@/hooks/useKeepAwake';
import { __resetKeyboardNavForTests, KEY_PRIORITY, useKeyboardNav } from '@/hooks/useKeyboardNav';
import { usePointerTilt } from '@/hooks/usePointerTilt';
import { SpotlightAppProvider, useSpotlight } from '@/spotlight';
import { SpotlightStorage } from '@/spotlight/storage';
import { hazardKindOfCard, isHazardCard } from '@/spotlight/useCombatSpotlights';
import DevResults from '../app/dev/results';
import DevAdventure from '../app/dev/adventure';
import { formatBigNumber, formatMultiplier } from '@/utils/bigNumber';
import { copyToClipboard } from '@/utils/clipboard';
import { decodeBase64Url, encodeBase64Url } from '@/utils/codec';
import { arePositionsConnected } from '@/utils/connectionUtils';
import { createKrakensGrasp } from '@/utils/enemies/tier4/krakensGrasp';
import { BombEffect, composeEffects, CountdownEffect, ExtraCardRemovalOnMatchEffect, HintDisableEffect } from '@/utils/enemyEffects';
import { isLegacyFighterName, migrateCoachMarkKey, normalizeFighterName } from '@/utils/fighterMigration';
import { normalizeCanonicalFighterName } from '@/utils/fighterRoster';
import { getActiveAttributesForRound } from '@/utils/gameConfig';
import { canObtainWeapon, DEFAULT_EFFECT_CAPS, DEFAULT_PLAYER_STATS, getRandomShopWeapon, WEAPONS } from '@/utils/gameDefinitions';
import { KeybindingsStorage } from '@/utils/keybindings';
import { resolveMatch } from '@/utils/matchResolution';
import { createMMKV } from 'react-native-mmkv';
import { cleanLoadoutId } from '@/rig/loadout';
import { migrateLegacyStorage, storage } from '@/utils/storage';
import { createBoolPref } from '@/utils/storageHelpers';
import { TextSizeStorage } from '@/utils/textSizeStorage';
import { processWeaponEffects } from '@/utils/weaponEffects';
import { TRICK_RULES } from '@/adventure/data/rules';
import { mkCard, withWebGlobals, withWebKeyEnv } from './testUtils/audioFxTestHarness';
import { wrapSafeArea } from './testUtils/mockPresets';
import type { Card as CardType, PlayerStats, Weapon } from '@/types';

const mockUnlockAudio = jest.fn();
let mockSpringSentinel: number | null = null;
const mockCapturedSharedValues: { value: unknown }[] = [];
let mockCaptureSharedValues = false;
let mockRouterParams: Record<string, string> = {};
const mockAdventureModeProps = jest.fn();

jest.mock('react-dom', () => {
  const R = require('react');
  const { View: RNView } = require('react-native');
  return { createPortal: () => R.createElement(RNView, { testID: 'portal-stub' }) };
});
jest.mock('react-native-reanimated', () => {
  const actual = jest.requireActual('react-native-reanimated');
  return {
    __esModule: true, ...actual, default: actual.default ?? actual,
    useSharedValue: (init: unknown) => { const sv = actual.useSharedValue(init); if (mockCaptureSharedValues) mockCapturedSharedValues.push(sv); return sv; },
    withSpring: (...args: unknown[]) => (mockSpringSentinel !== null ? mockSpringSentinel : actual.withSpring(...args)),
  };
});
jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconTestIdText());
jest.mock('@/components/fighters', () => require('./testUtils/mockPresets').mockFighterView());
jest.mock('@/components/enemies', () => require('./testUtils/mockPresets').mockEnemyView());
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(() => Promise.resolve(true)) }));
jest.mock('expo-router', () => ({ useLocalSearchParams: () => mockRouterParams, router: { replace: jest.fn(), back: jest.fn(), canGoBack: () => false } }));
jest.mock('react-native-svg', () => {
  const R = require('react');
  const { View: RNView } = require('react-native');
  const make = (name: string) => Object.assign((p: Record<string, unknown>) =>
    R.createElement(RNView, { ...p, testID: p?.testID ?? `svg-${name}` }, p?.children as React.ReactNode), { displayName: name });
  const Svg = make('Svg');
  return new Proxy({ __esModule: true, default: Svg, Svg } as Record<string, unknown>, {
    get(t, prop: string) { if (!(prop in t)) t[prop] = make(String(prop)); return t[prop]; },
  });
});
jest.mock('@/audio', () => {
  const band = new Proxy(
    { inFight: false, current: 'title', playScreenMusic: jest.fn(), releaseScreenMusic: jest.fn(), stop: jest.fn(), select: jest.fn(), deselect: jest.fn() },
    { get(t, key: string) { return key in t ? (t as Record<string, unknown>)[key] : () => undefined; } }
  );
  return { sfx: jest.fn(), music: band, band, audioSupported: () => true, unlockAudio: (...a: unknown[]) => mockUnlockAudio(...a), setSfxEnabled: jest.fn(), setMusicEnabled: jest.fn(), setSfxOverride: jest.fn() };
});
jest.mock('@/adventure/AdventureMode', () => {
  const R = require('react');
  const { View: RNView } = require('react-native');
  return function MockAdventureMode(props: Record<string, unknown>) { mockAdventureModeProps(props); return R.createElement(RNView, { testID: 'mock-adventure-mode' }); };
});

const boardEl = (cards: CardType[], over: Partial<React.ComponentProps<typeof GameBoard>> = {}) => (
  <GameBoard cards={cards} onMatch={jest.fn()} onInvalidSelection={jest.fn()} playerStats={DEFAULT_PLAYER_STATS} isPlayerTurn activeAttributes={['shape', 'color', 'number']} quietRewards {...over} />
);
const pressCards = (view: ReturnType<typeof render>, ...ids: string[]) => act(() => { for (const id of ids) fireEvent(view.getByTestId(id), 'pressIn'); });

describe('Core App Bugfix Regressions', () => {
  beforeEach(() => { storage.clearAll(); SpotlightStorage.resetAll(); KeybindingsStorage.reset(); TextSizeStorage.set('normal'); __resetKeyboardNavForTests(); jest.clearAllMocks(); });
  afterEach(() => { mockSpringSentinel = null; mockCaptureSharedValues = false; mockCapturedSharedValues.length = 0; jest.useRealTimers(); cleanup(); });

  describe('GameBoard live state, turn lock & rapid invalid-trio flush', () => {
    const fourCards = (): CardType[] => [
      mkCard('c1', 'oval', 'red', 1), mkCard('c2', 'oval', 'green', 1), mkCard('c3', 'oval', 'purple', 1), mkCard('c4', 'diamond', 'red', 2),
    ];

    it('BUG-CORE-01a: refreshes selected card snapshots on in-place attribute mutations', () => {
      jest.useFakeTimers();
      const [onMatch, onInvalid] = [jest.fn(), jest.fn()];
      const view = render(boardEl(fourCards(), { onMatch, onInvalidSelection: onInvalid }));
      pressCards(view, 'card-oval-red-1-solid', 'card-oval-green-1-solid');

      const mutated = fourCards();
      mutated[0] = mkCard('c1', 'oval', 'green', 1);
      view.rerender(boardEl(mutated, { onMatch, onInvalidSelection: onInvalid }));
      pressCards(view, 'card-oval-purple-1-solid');
      act(() => { jest.advanceTimersByTime(CARD_MOTION.confirmMs + 10); });
      expect([onMatch.mock.calls.length, onInvalid.mock.calls.length, onInvalid.mock.calls[0][0][0].color]).toEqual([0, 1, 'green']);
    });

    it('BUG-CORE-01b: prunes newly locked selected cards when board updates in-place', () => {
      const initial = fourCards();
      const onSelectedCardsChange = jest.fn();
      const view = render(boardEl(initial, { onSelectedCardsChange }));
      pressCards(view, 'card-oval-red-1-solid');
      view.rerender(boardEl([mkCard('c1', 'oval', 'red', 1, { locked: true }), ...initial.slice(1)], { onSelectedCardsChange }));
      expect(onSelectedCardsChange.mock.calls.at(-1)?.[0]).toEqual([]);
    });

    it('BUG-CORE-02: cancels pending 80ms confirmation if isPlayerTurn turns false before confirmMs fires', () => {
      jest.useFakeTimers();
      const [cards, onMatch] = [fourCards().slice(0, 3), jest.fn()];
      const view = render(boardEl(cards, { onMatch }));
      pressCards(view, 'card-oval-red-1-solid', 'card-oval-green-1-solid', 'card-oval-purple-1-solid');
      act(() => { jest.advanceTimersByTime(20); });
      view.rerender(boardEl(cards, { onMatch, isPlayerTurn: false }));
      act(() => { jest.advanceTimersByTime(CARD_MOTION.confirmMs + 50); });
      expect(onMatch).not.toHaveBeenCalled();
    });

    it('BUG-CORE-03: rapid 4th tap during an invalid trio confirm window commits miss cleanly so subsequent [b1, b2, b3] taps match', () => {
      jest.useFakeTimers();
      const cards: CardType[] = [
        mkCard('a1', 'oval', 'red', 1), mkCard('a2', 'oval', 'red', 2), mkCard('a3', 'oval', 'green', 3),
        mkCard('b1', 'diamond', 'red', 1), mkCard('b2', 'diamond', 'green', 1), mkCard('b3', 'diamond', 'purple', 1),
      ];
      const [onMatch, onInvalid] = [jest.fn(), jest.fn()];
      const view = render(boardEl(cards, { onMatch, onInvalidSelection: onInvalid }));
      pressCards(view, 'card-oval-red-1-solid', 'card-oval-red-2-solid', 'card-oval-green-3-solid', 'card-diamond-red-1-solid');
      expect(onInvalid).toHaveBeenCalledTimes(1);
      pressCards(view, 'card-diamond-red-1-solid', 'card-diamond-green-1-solid', 'card-diamond-purple-1-solid');
      act(() => { jest.advanceTimersByTime(CARD_MOTION.confirmMs + 20); });
      expect(onMatch).toHaveBeenCalledTimes(1);
      expect(onMatch.mock.calls[0][0].map((c: CardType) => c.id)).toEqual(['b1', 'b2', 'b3']);
    });
  });

  describe('BUG-CORE-04: useModalMotion exit completion', () => {
    it('unmounts cleanly even if options change mid-exit animation', () => {
      jest.useFakeTimers();
      const { result, rerender } = renderHook(
        ({ visible, travelY }: { visible: boolean; travelY: number }) => useModalMotion(visible, { travelY, instant: false }),
        { initialProps: { visible: true, travelY: 20 } }
      );
      expect(result.current.rendered).toBe(true);
      rerender({ visible: false, travelY: 20 });
      expect([result.current.rendered, result.current.closing]).toEqual([true, true]);
      act(() => { jest.advanceTimersByTime(40); });
      rerender({ visible: false, travelY: 32 });
      act(() => { jest.advanceTimersByTime(500); });
      expect([result.current.rendered, result.current.closing]).toEqual([false, false]);
    });
  });

  describe('BUG-CORE-05: MotionModal.web attaches/detaches cleanly in layout effect', () => {
    it('does not leak orphan divs on document.body across mount/StrictMode/unmount', async () => {
      const children: { parentNode: unknown; setAttribute: jest.Mock }[] = [];
      const mockBody = {
        appendChild: jest.fn((el: { parentNode: unknown }) => { el.parentNode = mockBody; children.push(el as { parentNode: unknown; setAttribute: jest.Mock }); return el; }),
        removeChild: jest.fn((el: { parentNode: unknown }) => { el.parentNode = null; const idx = children.indexOf(el as { parentNode: unknown; setAttribute: jest.Mock }); if (idx >= 0) children.splice(idx, 1); return el; }),
      };
      await withWebGlobals({
        window: { addEventListener: jest.fn(), removeEventListener: jest.fn() },
        document: {
          body: mockBody, head: { appendChild: jest.fn() }, addEventListener: jest.fn(), removeEventListener: jest.fn(), getElementById: jest.fn(() => null),
          createElement: jest.fn(() => ({ parentNode: null, style: {}, id: '', textContent: '', setAttribute: jest.fn(), removeAttribute: jest.fn() })),
        },
      }, () => {
        const view = render(<React.StrictMode><MotionModalWeb visible interactive><View testID="web-modal-child" /></MotionModalWeb></React.StrictMode>);
        expect(children.length).toBe(1);
        view.unmount();
        expect(children.length).toBe(0);
      });
    });
  });

  describe('BUG-CORE-06: useParticles stable Particles component identity', () => {
    it('preserves Particles component reference across particle spawns so live particles are never remounted', () => {
      jest.useFakeTimers();
      const { result } = renderHook(() => useParticles());
      const firstComp = result.current.Particles;
      act(() => { result.current.spawnParticles(5, { x: 100, y: 100 }, 'sparkle'); });
      expect(result.current.Particles).toBe(firstComp);
      act(() => { result.current.spawnParticles(5, { x: 200, y: 200 }, 'explosion'); });
      expect(result.current.Particles).toBe(firstComp);
      act(() => { jest.advanceTimersByTime(2500); });
      expect(result.current.Particles).toBe(firstComp);
    });
  });

  describe('BUG-CORE-07: SettingsSheet guidesResetDone & child modal isolation', () => {
    it('resets guidesResetDone banner when reopening SettingsSheet', () => {
      const view = render(wrapSafeArea(<SettingsSheet visible onClose={jest.fn()} />));
      expect(view.getByTestId('options-spotlight-guides-reset')).toHaveTextContent('RESET');
      fireEvent.press(view.getByTestId('options-spotlight-guides-reset'));
      expect(view.getByTestId('options-spotlight-guides-reset')).toHaveTextContent('DONE');
      view.rerender(wrapSafeArea(<SettingsSheet visible={false} onClose={jest.fn()} />));
      view.rerender(wrapSafeArea(<SettingsSheet visible onClose={jest.fn()} />));
      expect(view.getByTestId('options-spotlight-guides-reset')).toHaveTextContent('RESET');
    });
  });

  describe('BUG-CORE-08 & BUG-CORE-22: Keyboard priority stack & key-repeat guard', () => {
    it('SCREEN-priority useKeyboardNav yields Enter/Escape to higher-priority MODAL handlers', () => {
      withWebKeyEnv(win => {
        const [screenConfirm, screenCancel, modalConfirm, modalCancel] = [jest.fn(), jest.fn(), jest.fn(), jest.fn()];
        const Harness = ({ modalOpen }: { modalOpen: boolean }) => {
          useKeyboardNav({ enabled: modalOpen, priority: KEY_PRIORITY.MODAL, onConfirm: modalConfirm, onCancel: modalCancel });
          useKeyboardNav({ priority: KEY_PRIORITY.SCREEN, onConfirm: screenConfirm, onCancel: screenCancel });
          return <View />;
        };
        const view = render(<Harness modalOpen />);
        act(() => { win.dispatchKey('Enter'); win.dispatchKey('Escape'); });
        expect([modalConfirm.mock.calls.length, modalCancel.mock.calls.length, screenConfirm.mock.calls.length, screenCancel.mock.calls.length]).toEqual([1, 1, 0, 0]);
        view.rerender(<Harness modalOpen={false} />);
        act(() => { win.dispatchKey('Enter'); });
        expect(screenConfirm).toHaveBeenCalledTimes(1);
      });
    });

    it('useKeyboardNav ignores key-repeat on one-shot actions (Sacrifice/Confirm/CardSlot) while allowing nav repeat', () => {
      withWebKeyEnv(win => {
        const [onSacrifice, onConfirm, onCardSlot, onNavigate] = [jest.fn(), jest.fn(), jest.fn(), jest.fn()];
        const Harness = () => { useKeyboardNav({ priority: KEY_PRIORITY.SCREEN, onSacrifice, onConfirm, onCardSlot, onNavigate }); return <View />; };
        render(<Harness />);
        act(() => {
          win.dispatchKey('s', { repeat: false }); win.dispatchKey('s', { repeat: true });
          win.dispatchKey('Enter', { repeat: true }); win.dispatchKey('1', { repeat: true });
          win.dispatchKey('ArrowDown', { repeat: false }); win.dispatchKey('ArrowDown', { repeat: true });
        });
        expect([onSacrifice.mock.calls.length, onConfirm.mock.calls.length, onCardSlot.mock.calls.length, onNavigate.mock.calls.length]).toEqual([1, 0, 0, 2]);
      });
    });

    it('SpotlightOverlay ignores repeat, modifier combos, and editable inputs', async () => {
      await withWebKeyEnv(async win => {
        let ctrl: ReturnType<typeof useSpotlight> | null = null;
        const Harness = () => {
          ctrl = useSpotlight();
          React.useEffect(() => {
            const refA = { current: null };
            ctrl!.registerTarget({ id: 'combat:parry-bar', ref: refA, measure: () => Promise.resolve({ x: 10, y: 20, width: 280, height: 32 }) });
            return () => { ctrl!.unregisterTarget('combat:parry-bar', refA); };
          }, []);
          return <View />;
        };
        const view = render(wrapSafeArea(<SpotlightAppProvider><Harness /></SpotlightAppProvider>));
        try {
          await act(async () => { ctrl!.triggerTour('combat_counter_bar', { force: true }); await Promise.resolve(); await Promise.resolve(); });
          expect([ctrl!.session?.stepIndex, ctrl!.session?.rect !== null]).toEqual([0, true]);
          await act(async () => {
            win.dispatchKey('Enter', { repeat: true }); win.dispatchKey('Enter', { ctrlKey: true }); win.dispatchKey('Escape', { repeat: true });
            win.dispatchKey('Enter', { target: { tagName: 'INPUT' } }); win.dispatchKey('Escape', { target: { tagName: 'TEXTAREA' } });
            await Promise.resolve();
          });
          expect(ctrl!.session?.stepIndex).toBe(0);
          await act(async () => { win.dispatchKey('Enter', { repeat: false }); await Promise.resolve(); });
          expect(ctrl!.session?.stepIndex).toBe(1);
        } finally { view.unmount(); }
      });
    });
  });

  describe('BUG-CORE-11 & BUG-CORE-12: Card timers, doubler label & SVG stripe pattern IDs', () => {
    it('keeps ms-based enemy countdown in ms during its final 120ms and shows TRICK_RULES.curseMultiplier on doubler badge', () => {
      const card = mkCard('c-timer', 'oval', 'red', 1, { hasCountdown: true, countdownTimer: 15000 });
      const view = render(<Card card={card} onClick={jest.fn()} />);
      expect(view.getByText('15s')).toBeTruthy();
      view.rerender(<Card card={{ ...card, countdownTimer: 100 }} onClick={jest.fn()} />);
      expect([Boolean(view.getByText('1s')), view.queryByText('100s')]).toEqual([true, null]);
    });

    it('renders TRICK_RULES.curseMultiplier on doubler card badge instead of stale ×2', () => {
      const dblView = render(<Card card={mkCard('c-dbl', 'diamond', 'green', 1, { doubler: true })} onClick={jest.fn()} />);
      expect([Boolean(dblView.getByText(`×${TRICK_RULES.curseMultiplier}`)), dblView.queryByText('×2')]).toEqual([true, null]);
    });

    it('generates globally unique SVG <Pattern id> for identical striped cards', () => {
      const view = render(<View><Card card={mkCard('s1', 'oval', 'red', 1, { shading: 'striped' })} onClick={jest.fn()} /><Card card={mkCard('s2', 'oval', 'red', 1, { shading: 'striped' })} onClick={jest.fn()} /></View>);
      const patterns = view.getAllByTestId('svg-Pattern');
      expect([patterns.length, patterns[0].props.id !== patterns[1].props.id]).toEqual([2, true]);
    });
  });

  describe('BUG-CORE-13: MainMenu resolveDojoUrl resolves clean /guide URL without /dojo', () => {
    it('resolves /trioevo/guide/ when hosted under /trioevo/ and /guide at root', async () => {
      await withWebGlobals({}, () => {
        expect(['/trioevo/', '/trioevo', '/trioevo/dev/adventure', '/'].map(resolveDojoUrl))
          .toEqual(['/trioevo/guide/', '/trioevo/guide/', '/trioevo/guide/', '/guide']);
      });
    });
  });

  describe('BUG-CORE-14 & BUG-CORE-15: Enemy effects correctness', () => {
    it("Kraken's Grasp never locks a weapon when 0 valid cards exist for a tentacle", () => {
      const kraken = createKrakensGrasp();
      const dudBoard = [mkCard('d1', 'oval', 'red', 1, { isDud: true })];
      kraken.onRoundStart(dudBoard);
      kraken.onTick(10000, dudBoard, () => 0.1);
      expect([kraken.getStatModifiers(), kraken.getUIModifiers().weaponCounters]).toEqual([{}, undefined]);
    });

    it('BombEffect respects minBoardSize when multiple bombs expire on the same tick and clamps negative time', () => {
      const state: Record<string, unknown> = { bombTimers: { b1: 500, b2: 500 } };
      const board = [
        mkCard('b1', 'oval', 'red', 1, { hasBomb: true, bombTimer: 0.5 }), mkCard('b2', 'oval', 'green', 1, { hasBomb: true, bombTimer: 0.5 }),
        ...['c3', 'c4', 'c5', 'c6', 'c7'].map(id => mkCard(id)),
      ];
      const res = BombEffect.onTick!(1000, board, state, { minBoardSize: 6 });
      expect([res.cardsToRemove?.length, BombEffect.getUIModifiers!(state, { minBoardSize: 6 }).showBombCards]).toEqual([1, undefined]);
      expect(res.cardModifications).toContainEqual({ cardId: 'b2', changes: { hasBomb: false, bombTimer: undefined } });
    });

    it('CountdownEffect recovers when valid cards return after an all-dud board and handles timer === 0', () => {
      const state: Record<string, unknown> = {};
      CountdownEffect.onRoundStart!([mkCard('d1', 'oval', 'red', 1, { isDud: true })], state, { countdownMs: 8000 }, () => 0);
      const freshBoard = [mkCard('v1', 'oval', 'red', 1)];
      expect(CountdownEffect.onTick!(500, freshBoard, state, { countdownMs: 8000 }, () => 0).cardModifications)
        .toContainEqual({ cardId: 'v1', changes: { hasCountdown: true, countdownTimer: 8000 } });
      state.countdownTimer = 0;
      expect(CountdownEffect.onTick!(100, freshBoard, state, { countdownMs: 8000 }, () => 0).healthDelta).toBe(-1);
    });

    it('ExtraCardRemovalOnMatchEffect never picks already-matched cards from the board', () => {
      const board = ['m1', 'm2', 'm3', 'stay1', 'stay2', 'stay3', 'stay4'].map(id => mkCard(id));
      for (let i = 0; i < 20; i++) {
        const res = ExtraCardRemovalOnMatchEffect.onValidMatch!(board.slice(0, 3), board, {}, { count: 1, minBoardSize: 6 }, () => (i % 7) / 7);
        expect(res.cardsToRemove).toHaveLength(1);
        expect(['m1', 'm2', 'm3']).not.toContain(res.cardsToRemove![0]);
      }
    });

    it('composeEffects resets countdown/bomb state on round boundaries and merges HintDisableEffect without undefined clobber', () => {
      const enemy = composeEffects({ name: 'Dual', tier: 2, description: 'Test', defeatConditionText: 'Test' }, [
        { behavior: HintDisableEffect, config: { disableAuto: true } },
        { behavior: HintDisableEffect, config: { disableManual: true } },
        { behavior: CountdownEffect, config: { countdownMs: 10000 } },
      ]);
      enemy.onRoundStart([mkCard('c1'), mkCard('c2')], () => 0);
      const ui = enemy.getUIModifiers();
      expect([ui.disableAutoHint, ui.disableManualHint, ui.showCountdownCards?.length]).toEqual([true, true, 1]);
      enemy.onRoundEnd();
      expect(enemy.getUIModifiers().showCountdownCards).toBeUndefined();
    });
  });

  describe('BUG-CORE-16: matchResolution Echo shackles & timeGain cap, weaponEffects fire bridge', () => {
    it('resolveMatch breaks linked partners for shackled Echo Sets and enforces timeGainContext cap on Echoes', () => {
      const board: CardType[] = [
        mkCard('m0', 'oval', 'red', 1), mkCard('m1', 'oval', 'red', 2), mkCard('m2', 'oval', 'red', 3),
        mkCard('e0', 'diamond', 'green', 1, { shackle: 'e1' }), mkCard('e1', 'diamond', 'green', 2, { shackle: 'e0' }), mkCard('e2', 'diamond', 'green', 3),
        mkCard('linked-partner', 'squiggle', 'purple', 1), mkCard('filler-1', 'squiggle', 'purple', 2), mkCard('filler-2', 'squiggle', 'purple', 2),
      ];
      const stats: PlayerStats = { ...DEFAULT_PLAYER_STATS, echoChance: 100, timeGainChance: 100, timeGainAmount: 10, effectCaps: { ...DEFAULT_EFFECT_CAPS, echo: 100, timeGain: 100 } };
      const res = resolveMatch({
        board, selected: board.slice(0, 3), playerStats: stats, weapons: [], activeAttributes: ['shape', 'color', 'number'],
        connections: [{ id: 'c1', positionA: 3, positionB: 6, createdAt: 0 }], timeGainContext: { triggersThisRound: 1, effectiveCap: 1 }, rng: () => 0.1,
      });
      expect(res.connectedCards.map(c => c.id)).toContain('linked-partner');
      expect([res.weaponEffects.bonusTime, res.weaponEffects.timeGainTriggered]).toEqual([0, false]);
    });

    it('onEcho fireCard bridge does not emit false Fire notification when no candidate cards remain', () => {
      const board: CardType[] = [
        mkCard('m0', 'oval', 'red', 1), mkCard('m1', 'oval', 'red', 2), mkCard('m2', 'oval', 'red', 3),
        mkCard('e0', 'diamond', 'green', 1), mkCard('e1', 'diamond', 'green', 2), mkCard('e2', 'diamond', 'green', 3),
        mkCard('already-lit', 'squiggle', 'purple', 1, { onFire: true }),
      ];
      const bridgeWeapon: Weapon = {
        id: 'echo-fire-bridge', name: 'Phoenix Echo', rarity: 'legendary', level: 1, description: 'Echoes ignite cards', shortDescription: 'Echoes ignite',
        price: 50, effects: {}, specialEffect: 'bridge', bridgeEffect: { trigger: 'onEcho', chance: 100, effect: 'fireCard', amount: 1 },
      };
      const stats: PlayerStats = { ...DEFAULT_PLAYER_STATS, echoChance: 100, fireSpreadChance: 100, effectCaps: { ...DEFAULT_EFFECT_CAPS, echo: 100, fire: 100 } };
      const res = processWeaponEffects(board, board.slice(0, 3), stats, [bridgeWeapon], ['shape', 'color', 'number'], false, undefined, () => 0.01);
      expect(res.notifications).not.toContain('Phoenix Echo: Fire!');
    });
  });

  describe('BUG-CORE-17: getActiveAttributesForRound post-round-10 scaling', () => {
    it('maintains final progression tier for rounds > 10 instead of dropping to 2 attributes', () => {
      const five = ['shape', 'color', 'number', 'shading', 'background'];
      expect([getActiveAttributesForRound(11, 'medium'), getActiveAttributesForRound(15, 'hard'), getActiveAttributesForRound(12, 'easy')])
        .toEqual([five, five, ['shape', 'color', 'number']]);
    });
  });

  describe('BUG-CORE-18: Storage quota / security error resilience', () => {
    it('createBoolPref, KeybindingsStorage, TextSizeStorage & SpotlightStorage survive throwing MMKV writes and preserve in-memory state', () => {
      const pref = createBoolPref({ getBoolean: () => { throw new Error('SecurityError'); }, set: () => { throw new Error('QuotaExceededError'); } }, 'test_bool_key', true);
      const listener = jest.fn();
      pref.subscribe(listener);
      expect(pref.get()).toBe(true);
      expect(() => pref.set(false)).not.toThrow();
      expect([pref.get(), listener.mock.calls]).toEqual([false, [[false]]]);

      const setSpy = jest.spyOn(storage, 'set').mockImplementation(() => { throw new Error('QuotaExceededError'); });
      const getSpy = jest.spyOn(storage, 'getString').mockImplementation(() => { throw new Error('SecurityError'); });
      expect(() => TextSizeStorage.set('large')).not.toThrow();
      expect(() => KeybindingsStorage.bindAction('hint', 'k')).not.toThrow();
      expect(() => SpotlightStorage.markSeen('combat_first_battle')).not.toThrow();
      expect([TextSizeStorage.get(), KeybindingsStorage.get().hint, SpotlightStorage.hasSeen('combat_first_battle')]).toEqual(['large', ['k'], true]);
      setSpy.mockRestore(); getSpy.mockRestore();
    });
  });

  describe('BUG-CORE-19 & BUG-CORE-20: connectionUtils symmetry & codec UTF-8 validation', () => {
    it('arePositionsConnected matches both sorted and unsorted BoardConnection pairs', () => {
      const conns = [{ id: 'c1', positionA: 5, positionB: 2, createdAt: 0 }];
      expect([arePositionsConnected(conns, 2, 5), arePositionsConnected(conns, 5, 2), arePositionsConnected(conns, 2, 3)]).toEqual([true, true, false]);
    });

    it('decodeBase64Url round-trips valid Unicode and rejects malformed/truncated UTF-8 byte sequences', () => {
      const sample = 'TrioEvo ★ 🐾 — 100%';
      expect(decodeBase64Url(encodeBase64Url(sample))).toBe(sample);
      expect(['gA', '_w', '4oI', '7aCA'].map(decodeBase64Url)).toEqual([null, null, null, null]);
    });
  });

  describe('BUG-CORE-21: useCombatSpotlights excludes Cairn statues & Ember Ash Duds', () => {
    it('does not classify Cairn Turtle statues or Ember Ash Duds as enemy hazards', () => {
      for (const friendly of [mkCard('cairn', 'oval', 'red', 1, { health: 2, cairnTier: 1 }), mkCard('ash', 'oval', 'red', 1, { isDud: true, ashSetsLeft: 2 }), mkCard('ash2', 'oval', 'red', 1, { isDud: true, ashUntil: 5000 })]) {
        expect([isHazardCard(friendly), hazardKindOfCard(friendly)]).toEqual([false, null]);
      }
      expect([hazardKindOfCard(mkCard('enemy-armor', 'oval', 'red', 1, { health: 3 })), hazardKindOfCard(mkCard('enemy-dud', 'oval', 'red', 1, { isDud: true }))]).toEqual(['armor', 'dud']);
    });
  });

  describe('BUG-CORE-23: initAudio unlocks shared AudioContext when SFX is muted', () => {
    it('calls unlockAudio() even when SFX is disabled so Music can play', async () => {
      const realSounds = jest.requireActual('@/utils/sounds') as typeof import('@/utils/sounds');
      realSounds.setAudioEnabled(false);
      await realSounds.initAudio();
      expect(mockUnlockAudio).toHaveBeenCalledTimes(1);
      realSounds.setAudioEnabled(true);
    });
  });

  describe('BUG-CORE-24: useAutoPlayer, useBurnTimer, useKeepAwake & Notification', () => {
    it('useAutoPlayer skips locked cards when picking a set', () => {
      jest.useFakeTimers();
      const onSelectCard = jest.fn();
      const cards: CardType[] = [
        mkCard('locked1', 'oval', 'red', 1, { locked: true }), mkCard('locked2', 'oval', 'green', 1, { locked: true }), mkCard('locked3', 'oval', 'purple', 1, { locked: true }),
        mkCard('c1', 'diamond', 'red', 1), mkCard('c2', 'diamond', 'green', 1), mkCard('c3', 'diamond', 'purple', 1),
      ];
      renderHook(() => useAutoPlayer({ isActive: true, isPaused: false, cards, activeAttributes: ['shape', 'color', 'number'], matchedCardIds: [], onSelectCard }));
      act(() => { jest.advanceTimersByTime(800); });
      const picked = onSelectCard.mock.calls.map(([c]: [CardType]) => c.id);
      expect(picked).toEqual(['c1', 'c2', 'c3']);
      expect(picked).not.toContain('locked1');
    });

    it('useBurnTimer treats fireStartTime === 0 as an active burn instead of falsy', () => {
      jest.useFakeTimers();
      const onComplete = jest.fn();
      renderHook(() => useBurnTimer({ isOnFire: true, fireStartTime: 0, isPaused: false, onComplete }));
      act(() => { jest.advanceTimersByTime(2600); });
      expect(onComplete).toHaveBeenCalledTimes(1);
    });

    it('useKeepAwake re-acquires Web WakeLock sentinel when previous sentinel is released', async () => {
      const listeners = new Map<string, Set<() => void>>();
      let onReleaseCb: (() => void) | null = null;
      const mockSentinel = { released: false, release: jest.fn(() => Promise.resolve()), addEventListener: jest.fn((_t: string, cb: () => void) => { onReleaseCb = cb; }), removeEventListener: jest.fn() };
      const secondSentinel = { released: false, release: jest.fn(() => Promise.resolve()), addEventListener: jest.fn(), removeEventListener: jest.fn() };
      const requestMock = jest.fn().mockResolvedValueOnce(mockSentinel).mockResolvedValueOnce(secondSentinel);

      await withWebGlobals({
        navigator: { wakeLock: { request: requestMock } },
        window: {
          addEventListener: (t: string, cb: () => void) => { const s = listeners.get(t) ?? new Set(); s.add(cb); listeners.set(t, s); },
          removeEventListener: (t: string, cb: () => void) => { listeners.get(t)?.delete(cb); },
        },
      }, async () => {
        const { unmount } = renderHook(() => useKeepAwake(true));
        await act(async () => { await Promise.resolve(); });
        expect([requestMock.mock.calls.length, onReleaseCb !== null]).toEqual([1, true]);
        mockSentinel.released = true;
        await act(async () => { onReleaseCb!(); await Promise.resolve(); });
        expect(requestMock).toHaveBeenCalledTimes(2);
        unmount();
        expect(secondSentinel.release).toHaveBeenCalledTimes(1);
      });
    });

    it('Notification cleanup cancels pending exit callback when message changes or unmounts', () => {
      jest.useFakeTimers();
      const onClose = jest.fn();
      const view = render(<Notification message="First" type="info" duration={200} onClose={onClose} />);
      act(() => { jest.advanceTimersByTime(150); });
      view.unmount();
      act(() => { jest.advanceTimersByTime(1000); });
      expect(onClose).not.toHaveBeenCalled();
    });

    it('usePointerTilt preserves spring lift on pointer enter instead of overwriting it synchronously', async () => {
      mockSpringSentinel = -999; mockCaptureSharedValues = true; mockCapturedSharedValues.length = 0;
      await withWebGlobals({
        window: { matchMedia: (q: string) => ({ matches: q.includes('hover: hover') || q.includes('pointer: fine'), addEventListener: () => {}, removeEventListener: () => {} }) },
      }, () => {
        const { result } = renderHook(() => usePointerTilt({ liftPx: 4 }));
        act(() => {
          result.current.pointerHandlers.onPointerEnter?.({
            clientX: 50, clientY: 50, currentTarget: { getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }) },
          });
        });
        expect(mockCapturedSharedValues[2]?.value).toBe(-999);
      });
    });
  });

  describe('BUG-CORE-25: bigNumber, clipboard fallback, fighter migration & shop pool', () => {
    it('formatBigNumber and formatMultiplier never produce -0 / -×0 / ×1000', () => {
      expect([formatBigNumber(-0.01), formatMultiplier(-0.001), formatMultiplier(999.6)]).toEqual(['0', '×0', '×1K']);
    });

    it('copyToClipboard falls back to expo-clipboard when navigator.clipboard.writeText rejects', async () => {
      await withWebGlobals({ navigator: { clipboard: { writeText: jest.fn(() => Promise.reject(new Error('NotAllowedError'))) } } }, async () => {
        expect(await copyToClipboard('SHARE-CODE')).toBe(true);
        expect(Clipboard.setStringAsync).toHaveBeenCalledWith('SHARE-CODE');
      });
    });

    it('fighterMigration and fighterRoster guard Object.prototype keys (__proto__/toString/constructor) and migrate all 7 legacy coach-mark keys', () => {
      for (const k of ['__proto__', 'toString', 'constructor']) {
        expect([normalizeFighterName(k), isLegacyFighterName(k), normalizeCanonicalFighterName(k)]).toEqual([k, false, undefined]);
      }
      for (const [legacy, modern] of [
        ['passives_Badger', 'passives_Panda'], ['passives_Pelican', 'passives_Axolotl'],
        ['passives_Cinder Drake', 'passives_Ember Tiger'], ['passives_Prism Frog', 'passives_Plump Pig'],
        ['passives_Mimic Octopus', 'passives_Crafty Platypus'], ['passives_Storm Jellyfish', 'passives_Chill Capybara'],
        ['passives_Snap Viper', 'passives_Sleepy Sloth'], ['passives_toString', 'passives_toString'],
      ] as const) expect(migrateCoachMarkKey(legacy)).toBe(modern);
    });

    it('getRandomShopWeapon falls back to obtainable weapons from other rarities when rolled rarity is maxed out', () => {
      const legendaries = WEAPONS.filter(w => w.rarity === 'legendary');
      const maxed = legendaries.flatMap(w => Array.from({ length: w.maxCount ?? 1 }, (_, i) => ({ ...w, id: `${w.id}-${i}` })));
      const randomSpy = jest.spyOn(Math, 'random').mockReturnValue(0.0001);
      try {
        expect(legendaries.length > 0 && legendaries.every(w => w.maxCount !== undefined)).toBe(true);
        const picked = getRandomShopWeapon(maxed, 10, 5);
        expect([picked.rarity !== 'legendary', canObtainWeapon(picked, maxed)]).toEqual([true, true]);
      } finally { randomSpy.mockRestore(); }
    });

    it('DevResults sanitizes invalid ?level= and non-numeric ?stars=/?seed= without throwing', () => {
      mockRouterParams = { level: '99-99', stars: 'abc', seed: 'notanumber' };
      mockAdventureModeProps.mockClear();
      expect(() => render(<DevResults />)).not.toThrow();
      const props = mockAdventureModeProps.mock.calls[0]?.[0] as { devResult?: { levelId: string; stars: number } };
      expect([props?.devResult?.levelId, props?.devResult?.stars]).toEqual(['1-1', 3]);
    });

    it('DevAdventure treats empty ?seed= as undefined instead of coercing to 0', () => {
      mockRouterParams = { level: '99-99', seed: '' };
      mockAdventureModeProps.mockClear();
      render(<DevAdventure />);
      const props = mockAdventureModeProps.mock.calls[0]?.[0] as { devLevelId?: string; devSeed?: number };
      expect([props?.devLevelId, props?.devSeed]).toEqual([undefined, undefined]);
    });

    it('migrates legacy pre-rebrand storage keys into trioevo-storage and remaps legacy cosmetic IDs without resurrecting after reset', () => {
      storage.clearAll();
      const legacy = createMMKV({ id: 'nshapes-storage' });
      legacy.clearAll();
      legacy.set('adventure_v2_save', '{"stars":12}');
      legacy.set('nshapes_wardrobe_v1', '{"version":3}');
      legacy.set('nshapes:hud_inspect_tip_seen', '1');
      legacy.set('sound_enabled', false);

      migrateLegacyStorage();

      expect(storage.getString('adventure_v2_save')).toBe('{"stars":12}');
      expect(storage.getString('trioevo_wardrobe_v1')).toBe('{"version":3}');
      expect(storage.getString('trioevo:hud_inspect_tip_seen')).toBe('1');
      expect(storage.getBoolean('sound_enabled')).toBe(false);
      expect(legacy.getAllKeys()).toEqual([]);

      // Resetting storage must not resurrect migrated legacy keys
      storage.clearAll();
      migrateLegacyStorage();
      expect(storage.getString('adventure_v2_save')).toBeUndefined();

      expect(cleanLoadoutId('scepter_of_nshapes')).toBe('scepter_of_trioevo');
    });
  });
});
