import React from 'react';
import { Platform,StyleSheet,View } from 'react-native';
import { act,fireEvent,render,renderHook } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import CritterGallery from '@/dev/CritterStudio';
import DefeatFreezeOverlay,{ DEFEAT_FREEZE_MS } from '@/fx/DefeatFreezeOverlay';
import { useAnchors } from '@/fx/anchors';


jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgTags());
jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconTestIdText());
jest.mock('@/hooks/useGuardedFrameCallback', () => ({ useGuardedFrameCallback: () => ({ setActive: () => {}, isActive: false, callbackId: -1 }) }));

const mockBandCue = jest.fn(), mockBandFinale = jest.fn(), mockBandSlowMoDefeat = jest.fn();
const mockBandStoryBeat = jest.fn(), mockBandStoryClimax = jest.fn(), mockBandEnterFight = jest.fn();
const mockBandLeaveFight = jest.fn(), mockBandSetMood = jest.fn(), mockSfx = jest.fn();

jest.mock('@/audio', () => {
  const band = new Proxy(
    {
      inFight: true,
      cue: (...a: unknown[]) => mockBandCue(...a), finale: (...a: unknown[]) => mockBandFinale(...a),
      slowMoDefeat: (...a: unknown[]) => mockBandSlowMoDefeat(...a), storyBeat: (...a: unknown[]) => mockBandStoryBeat(...a),
      storyClimax: (...a: unknown[]) => mockBandStoryClimax(...a), enterFight: (...a: unknown[]) => mockBandEnterFight(...a),
      leaveFight: (...a: unknown[]) => mockBandLeaveFight(...a), setMood: (...a: unknown[]) => mockBandSetMood(...a),
    },
    { get: (t, k) => (k in t ? (t as Record<string | symbol, unknown>)[k] : () => undefined) },
  );
  return { sfx: (...a: unknown[]) => mockSfx(...a), music: band, band, setMusicEnabled: () => undefined, setSfxOverride: () => undefined };
});

const mockCopyToClipboard = jest.fn<Promise<boolean>, [string]>(() => Promise.resolve(true));
jest.mock('@/utils/clipboard', () => ({ copyToClipboard: (text: string) => mockCopyToClipboard(text) }));
const mockShareRunResult = jest.fn<Promise<{ message: string; shared: boolean }>, [unknown]>(() => Promise.resolve({ message: 'Shared!', shared: true }));

const SAFE_AREA_METRICS = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
const wrapSafe = (node: React.ReactElement) => <SafeAreaProvider initialMetrics={SAFE_AREA_METRICS}>{node}</SafeAreaProvider>;
const mockAnchors = { ref: () => () => {}, rootRef: () => {}, rect: () => ({ x: 100, y: 100, w: 60, h: 60 }), measure: () => {}, bump: () => {}, onBump: () => () => {} };
const withFakeTimers = (fn: () => void) => { jest.useFakeTimers(); try { fn(); } finally { jest.useRealTimers(); } };
const adv = (ms: number) => act(() => { jest.advanceTimersByTime(ms); });

const pressBoardIndex = (ui: ReturnType<typeof render>, idx: number) => {
  const slot = ui.getByTestId(`card-slot-${Math.floor(idx / 3)}-${idx % 3}`);
  const btn = slot.findAll((n: { props?: { accessibilityLabel?: unknown; onPress?: unknown } }) =>
    typeof n.props?.accessibilityLabel === 'string' && typeof n.props?.onPress === 'function')[0];
  if (!btn) throw new Error(`No card button found in slot ${idx}`);
  fireEvent.press(btn);
};

beforeEach(() => jest.clearAllMocks());

describe('Adventure UI & FX Bug Fixes (BUG-AUI-01 .. BUG-AUI-23)', () => {

  it('BUG-AUI-08: DefeatFreezeOverlay does not reset its 300ms timer when parent passes a fresh fatal object with identical fields', () => withFakeTimers(() => {
    const onComplete = jest.fn();
    const mkEl = () => <DefeatFreezeOverlay active fatal={{ anchor: 'hearts', tag: 'OUT OF HEARTS', icon: 'lorc/shining-heart' }} anchors={mockAnchors} stageSize={{ w: 390, h: 720 }} enabled onComplete={onComplete} />;
    const ui = render(mkEl());
    adv(200);
    expect(onComplete).not.toHaveBeenCalled();
    ui.rerender(mkEl());
    adv(DEFEAT_FREEZE_MS - 180);
    expect(onComplete).toHaveBeenCalledTimes(1);
  }));

  it('BUG-AUI-12: Web anchors.windowRect ignores 0x0 / disconnected DOM nodes instead of overwriting valid cached rects', () => {
    jest.useFakeTimers();
    const origOS = Platform.OS;
    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
    try {
      const { result } = renderHook(() => useAnchors());
      let box = { left: 20, top: 40, width: 100, height: 80 }, connected = true;
      const rootNode = { isConnected: true, getBoundingClientRect: () => ({ left: 0, top: 0, width: 400, height: 800 }) };
      const targetNode = { get isConnected() { return connected; }, getBoundingClientRect: () => box };
      act(() => { result.current.rootRef(rootNode as unknown as View); result.current.ref('foe')(targetNode as unknown as View); jest.advanceTimersByTime(30); });
      expect(result.current.rect('foe')).toEqual({ x: 20, y: 40, w: 100, h: 80 });

      box = { left: 0, top: 0, width: 0, height: 0 };
      act(() => { result.current.measure(); jest.advanceTimersByTime(30); });
      expect(result.current.rect('foe')).toEqual({ x: 20, y: 40, w: 100, h: 80 });

      connected = false; box = { left: 999, top: 999, width: 50, height: 50 };
      act(() => { result.current.measure(); jest.advanceTimersByTime(30); });
      expect(result.current.rect('foe')).toEqual({ x: 20, y: 40, w: 100, h: 80 });
    } finally {
      Object.defineProperty(Platform, 'OS', { value: origOS, configurable: true });
      jest.useRealTimers();
    }
  });

  it('BUG-AUI-23 (RT-05): CritterGallery studio header uses wrapping responsive layout instead of fixed 48px non-wrapping row', () => {
    const ui = render(wrapSafe(<CritterGallery />));
    const rightStyle = StyleSheet.flatten(ui.getByTestId('studio-eyebrow-right').props.style);
    const barStyle = StyleSheet.flatten(ui.getByTestId('studio-eyebrow').props.style);
    expect(rightStyle?.flexWrap).toBe('wrap');
    expect(barStyle?.flexWrap).toBe('wrap');
    expect(barStyle?.height).toBeUndefined();
    expect(barStyle?.minHeight).toBe(48);
    ui.unmount();
  });
});
