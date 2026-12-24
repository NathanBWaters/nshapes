/**
 * Regression test suite for core-app bugfixes (BUG-CORE-01 .. BUG-CORE-26).
 */
import React from 'react';
import { View } from 'react-native';
import { act,cleanup,fireEvent,render,renderHook } from '@testing-library/react-native';
import * as Clipboard from 'expo-clipboard';
import Card from '@/components/Card';
import { useModalMotion } from '@/components/ScreenTransition';
import { MotionModal as MotionModalWeb } from '@/components/MotionModal.web';
import { resolveDojoUrl } from '@/components/MainMenu';
import { SettingsSheet } from '@/components/SettingsSheet';
import { useKeepAwake } from '@/hooks/useKeepAwake';
import { __resetKeyboardNavForTests,KEY_PRIORITY,useKeyboardNav } from '@/hooks/useKeyboardNav';
import { usePointerTilt } from '@/hooks/usePointerTilt';
import { SpotlightAppProvider,useSpotlight } from '@/spotlight';
import { SpotlightStorage } from '@/spotlight/storage';
import { copyToClipboard } from '@/utils/clipboard';
import { decodeBase64Url,encodeBase64Url } from '@/utils/codec';


import { KeybindingsStorage } from '@/utils/keybindings';
import { createMMKV } from 'react-native-mmkv';
import { cleanLoadoutId } from '@/rig/loadout';
import { migrateLegacyStorage,storage } from '@/utils/storage';
import { createBoolPref } from '@/utils/storageHelpers';
import { TextSizeStorage } from '@/utils/textSizeStorage';
import { mkCard,withWebGlobals,withWebKeyEnv } from './testUtils/audioFxTestHarness';
import { wrapSafeArea } from './testUtils/mockPresets';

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
const pressCards = (view: ReturnType<typeof render>, ...ids: string[]) => act(() => { for (const id of ids) fireEvent(view.getByTestId(id), 'pressIn'); });

describe('Core App Bugfix Regressions', () => {
  beforeEach(() => { storage.clearAll(); SpotlightStorage.resetAll(); KeybindingsStorage.reset(); TextSizeStorage.set('normal'); __resetKeyboardNavForTests(); jest.clearAllMocks(); });
  afterEach(() => { mockSpringSentinel = null; mockCaptureSharedValues = false; mockCapturedSharedValues.length = 0; jest.useRealTimers(); cleanup(); });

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
          win.dispatchKey('j', { repeat: false }); win.dispatchKey('j', { repeat: true });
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
            for (const id of ['lab:shop-offers', 'lab:shop-lock']) ctrl!.registerTarget({ id, ref: refA, measure: () => Promise.resolve({ x: 10, y: 20, width: 280, height: 32 }) });
            return () => { for (const id of ['lab:shop-offers', 'lab:shop-lock']) ctrl!.unregisterTarget(id, refA); };
          }, []);
          return <View />;
        };
        const view = render(wrapSafeArea(<SpotlightAppProvider><Harness /></SpotlightAppProvider>));
        try {
          await act(async () => { ctrl!.triggerTour('lab_shop_intro', { force: true }); await Promise.resolve(); await Promise.resolve(); });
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

  describe('BUG-CORE-11 & BUG-CORE-12: SVG stripe pattern IDs', () => {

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

    it('decodeBase64Url round-trips valid Unicode and rejects malformed/truncated UTF-8 byte sequences', () => {
      const sample = 'TrioEvo ★ 🐾 — 100%';
      expect(decodeBase64Url(encodeBase64Url(sample))).toBe(sample);
      expect(['gA', '_w', '4oI', '7aCA'].map(decodeBase64Url)).toEqual([null, null, null, null]);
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

    it('copyToClipboard falls back to expo-clipboard when navigator.clipboard.writeText rejects', async () => {
      await withWebGlobals({ navigator: { clipboard: { writeText: jest.fn(() => Promise.reject(new Error('NotAllowedError'))) } } }, async () => {
        expect(await copyToClipboard('SHARE-CODE')).toBe(true);
        expect(Clipboard.setStringAsync).toHaveBeenCalledWith('SHARE-CODE');
      });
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
