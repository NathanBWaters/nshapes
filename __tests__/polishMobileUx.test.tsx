/**
 * Lane 6 (`polish-mobile-ux`) verification suite:
 * 1. Currency unification (`formatCoins`, `<CoinIcon />`, zero `¢`, legacy replay compatibility).
 * 2. Dressing Room ~40% showcase stage (`StyleStoreModal`), cosmetic-only badge, spoiler-free locks.
 * 3. Mobile Web viewport fit (`+html.tsx`, `_layout.tsx`, `global.css`, `usePWASafeAreaInsets`, `AdventureRun`).
 * 4. Web Vibration API fallback & tactile haptics sweep (`haptics.ts`, `Btn`, `StitchedButton`,
 *    `TactileSpringPressable`, `EvolutionCutIn`, `FriendRescueModal`).
 */
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { Platform, StyleSheet, Text } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { Btn, CoinPill } from '@/adventure/components/ui';
import { TactileSpringPressable } from '@/adventure/components/armory/WeaponBeltStrip';
import { explainLogCard } from '@/adventure/components/fightReplayText';
import FriendRescueModal from '@/adventure/components/FriendRescueModal';
import { EvolutionCutIn } from '@/adventure/fx/EvolutionCutIn';
import { WEAPON_EVOLUTIONS } from '@/adventure/data/evolutions';
import { MAP_KEYS } from '@/adventure/data/mapKeys';
import { createNewSave } from '@/adventure/progress';
import { StitchedButton } from '@/components/papercraft/StitchedButton';
import { NB3_ASSETS } from '@/components/papercraft/nb3Assets';
import { StyleStoreModal, computeStyleStoreStageMetrics } from '@/components/wardrobe/StyleStoreModal';
import { WardrobeStorage } from '@/rig/wardrobeStore';
import { COIN_ICON_ASSET, CoinIcon, formatCoins } from '@/utils/currency';
import {
  WEB_VIBRATION_PATTERNS,
  __setHapticsModuleForTests,
  selectionHaptic,
  triggerCounterExplosionHaptic,
  triggerHaptic,
  triggerKoHaptic,
} from '@/utils/haptics';
import { HapticsStorage } from '@/utils/hapticsStorage';
import { collectAllText, makeMockHaptics, wrapWardrobe } from './testUtils/audioFxTestHarness';

jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgProxy());

const ROOT = path.resolve(__dirname, '..');

async function withPlatformAsync<T>(os: 'ios' | 'android' | 'web', fn: () => Promise<T>): Promise<T> {
  const orig = Platform.OS;
  (Platform as { OS: string }).OS = os;
  try {
    return await fn();
  } finally {
    (Platform as { OS: string }).OS = orig;
  }
}

describe('Lane 6 Pillar 1: Currency Unification (No Cents & Unified Coin Icon)', () => {
  it('formats coins as plain localized integers and never appends ¢', () => {
    expect(formatCoins(0)).toBe('0');
    expect(formatCoins(240)).toBe('240');
    expect(formatCoins(1280)).toBe('1,280');
    expect(formatCoins(-45)).toBe('-45');
    expect(formatCoins(25, { signed: true })).toBe('+25');
    expect(formatCoins(-25, { signed: true })).toBe('-25');
    expect(formatCoins(0, { signed: true })).toBe('0');
    expect(formatCoins(Number.NaN)).toBe('0');
    expect(formatCoins(12.6)).toBe('13');
    for (const v of [0, 5, 99, 1000, -10]) {
      expect(formatCoins(v)).not.toContain('¢');
      expect(formatCoins(v, { signed: true })).not.toContain('¢');
    }
  });

  it('uses the single canonical NB3_ASSETS.mapIconCoins asset for CoinIcon & CoinPill', () => {
    expect(COIN_ICON_ASSET).toBe(NB3_ASSETS.mapIconCoins);
    const pill = render(<CoinPill coins={1250} />);
    expect(collectAllText(pill.toJSON()).join(' ')).toContain('1,250');
    expect(collectAllText(pill.toJSON()).join(' ')).not.toContain('¢');
    pill.unmount();

    const icon = render(<CoinIcon size={18} testID="unified-coin-icon" />);
    expect(icon.getByTestId('unified-coin-icon').props.source).toBe(NB3_ASSETS.mapIconCoins);
    icon.unmount();
  });

  it('keeps replay card explanations backward-compatible with both new Gold +N and legacy +N¢ tags', () => {
    const newInfo = explainLogCard({ shape: 'oval', color: 'red', number: 1, shading: 'solid', points: 4, tags: ['Gold +3'] });
    const legacyInfo = explainLogCard({ shape: 'oval', color: 'red', number: 1, shading: 'solid', points: 4, tags: ['+3¢'] });
    expect(newInfo.notes.some((n) => n.includes('Gold card (+3 coins)'))).toBe(true);
    expect(legacyInfo.notes.some((n) => n.includes('Gold card (+3 coins)'))).toBe(true);
  });
});

describe('Lane 6 Pillar 2: Dressing Room ~40% Showcase Stage & Spoiler-Free Locks', () => {
  beforeEach(() => { WardrobeStorage.resetAll(); });
  afterEach(() => { WardrobeStorage.resetAll(); });

  it('computes ~40% stage height and 200-255px hero on mobile portrait, 270-310px on wide desktop, and compact landscape cleanly', () => {
    const iphone14 = computeStyleStoreStageMetrics({ availSheetH: 832, contentW: 350, isWide: false, isCompactLandscape: false, isUltraNarrow: false });
    expect(iphone14.stageHeight / iphone14.sheetHeight).toBeCloseTo(0.4, 1);
    expect(iphone14.heroSize).toBeGreaterThanOrEqual(200);
    expect(iphone14.heroSize).toBeLessThanOrEqual(255);

    const iphoneSe = computeStyleStoreStageMetrics({ availSheetH: 655, contentW: 335, isWide: false, isCompactLandscape: false, isUltraNarrow: false });
    expect(iphoneSe.stageHeight / iphoneSe.sheetHeight).toBeCloseTo(0.4, 1);
    expect(iphoneSe.heroSize).toBeGreaterThanOrEqual(200);
    expect(iphoneSe.heroSize).toBeLessThanOrEqual(255);

    const shortPortrait = computeStyleStoreStageMetrics({ availSheetH: 520, contentW: 350, isWide: false, isCompactLandscape: false, isUltraNarrow: false });
    expect(shortPortrait.stageHeight).toBe(208);
    expect(shortPortrait.heroSize).toBeLessThanOrEqual(shortPortrait.stageHeight - 32);
    expect(shortPortrait.heroSize).toBeGreaterThanOrEqual(140);

    const desktop = computeStyleStoreStageMetrics({ availSheetH: 784, contentW: 400, isWide: true, isCompactLandscape: false, isUltraNarrow: false });
    expect(desktop.heroSize).toBeGreaterThanOrEqual(270);
    expect(desktop.heroSize).toBeLessThanOrEqual(310);

    const shortLandscape = computeStyleStoreStageMetrics({ availSheetH: 378, contentW: 280, isWide: false, isCompactLandscape: true, isUltraNarrow: false });
    expect(shortLandscape.stageHeight).toBeGreaterThanOrEqual(156);
    expect(shortLandscape.heroSize).toBeGreaterThanOrEqual(120);
    expect(shortLandscape.heroSize).toBeLessThanOrEqual(shortLandscape.stageHeight - 32);
  });

  it('renders ~40% stage showcase, cosmetic-only fun pill, real authored unlock hints, and locked unrescued fighters in StyleStoreModal', () => {
    const view = render(wrapWardrobe(<StyleStoreModal visible onClose={jest.fn()} initialCharacter="orange_tabby" />));
    const showcaseBodyStyle = StyleSheet.flatten(view.getByTestId('style-store-showcase-body').props.style);
    expect(showcaseBodyStyle.flex).toBeUndefined();
    expect(showcaseBodyStyle.width).toBe('100%');
    const shadowbox = view.getByTestId('style-store-hero-shadowbox');
    const flatStyle = StyleSheet.flatten(shadowbox.props.style);
    expect(Number(flatStyle.height)).toBeGreaterThanOrEqual(190);
    expect(view.getByTestId('style-store-cosmetic-only-pill')).toHaveTextContent('Just for fun · No combat stats');

    const allText = collectAllText(view.toJSON()).join(' ');
    // #91: real authored hints from cosmeticUnlocks.ts replace generic "Secret Look", while unrescued fighters stay locked
    expect(allText).not.toContain('Secret Look');
    expect(allText).toContain('Locked');
    expect(allText).toMatch(/\b\d+-\d+\b|Summit/i);
    expect(view.queryByTestId('style-store-render-mode-toggle')).toBeNull();
    view.unmount();
  });
});

describe('Lane 6 Pillar 3: Mobile Web Viewport Fit Contracts', () => {
  it('configures interactive-widget=resizes-content, --app-height sync, and insets.bottom stage subtraction cleanly', () => {
    const htmlSrc = fs.readFileSync(path.join(ROOT, 'app/+html.tsx'), 'utf8');
    const layoutSrc = fs.readFileSync(path.join(ROOT, 'app/_layout.tsx'), 'utf8');
    const cssSrc = fs.readFileSync(path.join(ROOT, 'global.css'), 'utf8');
    const runSrc = fs.readFileSync(path.join(ROOT, 'src/adventure/components/AdventureRun.tsx'), 'utf8');

    expect(htmlSrc).toContain('interactive-widget=resizes-content');
    expect(layoutSrc).toContain('--app-height');
    expect(layoutSrc).toContain('visualViewport');
    expect(layoutSrc).toContain('orientationchange');
    const cssCode = cssSrc.replace(/\/\*[\s\S]*?\*\//g, '');
    expect(cssCode).toContain('height: var(--app-height, 100dvh)');
    expect(cssCode).toContain('flex-direction: column');
    expect(cssCode).toContain('min-height: 0');
    expect(cssCode).not.toMatch(/position\s*:\s*fixed/);
    expect(cssCode).not.toContain('-webkit-fill-available');
    expect(runSrc).toContain('usePWASafeAreaInsets()');
    expect(runSrc).toContain('stage.h - insets.top - insets.bottom - chromePx');
  });
});

describe('Lane 6 Pillar 4: Web Vibration API Fallback & Tactile Haptics Sweep', () => {
  afterEach(() => {
    __setHapticsModuleForTests(null);
    HapticsStorage.set(true);
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('invokes navigator.vibrate on web with crisp patterns, respects HapticsStorage, and never throws when absent', async () => {
    const origNav = globalThis.navigator;
    const vibrateMock = jest.fn((_pattern: number | number[]) => true);
    try {
      Object.defineProperty(globalThis, 'navigator', { value: { vibrate: vibrateMock }, configurable: true });
      await withPlatformAsync('web', async () => {
        HapticsStorage.set(true);
        await selectionHaptic();
        await triggerHaptic('light');
        await triggerHaptic('medium');
        await triggerHaptic('heavy');
        await triggerHaptic('success');
        await triggerHaptic('warning');
        await triggerHaptic('error');
        await triggerKoHaptic(true);
        await triggerCounterExplosionHaptic(false);
        await triggerCounterExplosionHaptic(true);
      });
      expect(vibrateMock.mock.calls.map((c) => c[0])).toEqual([
        WEB_VIBRATION_PATTERNS.selection,
        WEB_VIBRATION_PATTERNS.light,
        WEB_VIBRATION_PATTERNS.medium,
        WEB_VIBRATION_PATTERNS.heavy,
        [...WEB_VIBRATION_PATTERNS.success],
        [...WEB_VIBRATION_PATTERNS.warning],
        [...WEB_VIBRATION_PATTERNS.error],
        [...WEB_VIBRATION_PATTERNS.bossKo],
        WEB_VIBRATION_PATTERNS.heavy,
        [...WEB_VIBRATION_PATTERNS.counterExplode],
      ]);

      vibrateMock.mockClear();
      HapticsStorage.set(false);
      await withPlatformAsync('web', async () => {
        await selectionHaptic();
        await triggerHaptic('heavy');
        await triggerCounterExplosionHaptic(true);
      });
      expect(vibrateMock).not.toHaveBeenCalled();

      // iOS Safari / unsupported browser where navigator.vibrate is undefined
      HapticsStorage.set(true);
      Object.defineProperty(globalThis, 'navigator', { value: {}, configurable: true });
      await withPlatformAsync('web', async () => {
        await expect(selectionHaptic()).resolves.toBeUndefined();
        await expect(triggerHaptic('success')).resolves.toBeUndefined();
        await expect(triggerCounterExplosionHaptic(true)).resolves.toBeUndefined();
      });
    } finally {
      Object.defineProperty(globalThis, 'navigator', { value: origNav, configurable: true });
    }
  });

  it('fires native Counter Explosion haptics and wires Btn, StitchedButton, TactileSpringPressable, EvolutionCutIn & FriendRescueModal', async () => {
    jest.useFakeTimers();
    const mockHaptics = makeMockHaptics();
    __setHapticsModuleForTests(mockHaptics);
    HapticsStorage.set(true);

    await withPlatformAsync('ios', async () => {
      await triggerCounterExplosionHaptic(false);
      expect(mockHaptics.impactAsync).toHaveBeenLastCalledWith('M');
      await triggerCounterExplosionHaptic(true);
      expect(mockHaptics.impactAsync).toHaveBeenLastCalledWith('H');
      jest.advanceTimersByTime(65);
      expect(mockHaptics.notificationAsync).toHaveBeenCalledWith('S');

      mockHaptics.selectionAsync.mockClear();
      const ui = render(
        <>
          <Btn testID="t-btn" label="Go" onPress={jest.fn()} />
          <Btn testID="t-btn-off" label="No" disabled onPress={jest.fn()} />
          <StitchedButton testID="t-stitch" label="Buy" onPress={jest.fn()} />
          <TactileSpringPressable testID="t-spring" onPress={jest.fn()}><Text>Slot</Text></TactileSpringPressable>
        </>
      );
      fireEvent(ui.getByTestId('t-btn'), 'pressIn');
      ui.getByTestId('t-btn-off').props.onPressIn?.({});
      fireEvent(ui.getByTestId('t-stitch'), 'pressIn');
      fireEvent(ui.getByTestId('t-spring'), 'pressIn');
      expect(mockHaptics.selectionAsync).toHaveBeenCalledTimes(3);
      ui.unmount();

      // EvolutionCutIn slam beat fires heavy haptic
      mockHaptics.impactAsync.mockClear();
      const cutIn = render(
        <EvolutionCutIn evolutions={[{ evolution: WEAPON_EVOLUTIONS[0], durationSec: 18 }]} size={{ w: 390, h: 844 }} onDone={jest.fn()} />
      );
      act(() => { jest.advanceTimersByTime(100); });
      expect(mockHaptics.impactAsync).toHaveBeenCalledWith('H');
      cutIn.unmount();

      // FriendRescueModal celebration fires success haptic
      mockHaptics.notificationAsync.mockClear();
      const rescue = render(
        <FriendRescueModal
          keyDef={MAP_KEYS[0]}
          save={createNewSave()}
          onRescue={jest.fn()}
          onUseFighter={jest.fn()}
          onClose={jest.fn()}
        />
      );
      fireEvent.press(rescue.getByTestId('rescue-confirm-btn'));
      act(() => { jest.advanceTimersByTime(800); });
      expect(mockHaptics.notificationAsync).toHaveBeenCalledWith('S');
      rescue.unmount();
    });
  });
});
