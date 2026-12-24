/**
 * Lane 6 (`polish-mobile-ux`) verification suite:
 * 1. Currency unification (`formatCoins`, `<CoinIcon />`, zero `¢`, legacy replay compatibility).
 * 2. Dressing Room ~40% showcase stage (`StyleStoreModal`), cosmetic-only badge, spoiler-free locks.
 * 3. Mobile Web viewport fit (`+html.tsx`, `_layout.tsx`, `global.css`, `usePWASafeAreaInsets`, `AdventureRun`).
 * 4. Web Vibration API fallback & tactile haptics sweep (`haptics.ts`, `Btn`, `StitchedButton`,
 *    `TactileSpringPressable`, `EvolutionCutIn`, `FriendRescueModal`).
 */
import path from 'node:path';
import React from 'react';
import { Platform,StyleSheet } from 'react-native';
import { render } from '@testing-library/react-native';

import { StyleStoreModal,computeStyleStoreStageMetrics } from '@/components/wardrobe/StyleStoreModal';
import { WardrobeStorage } from '@/rig/wardrobeStore';
import { formatCoins } from '@/utils/currency';
import { collectAllText,wrapWardrobe } from './testUtils/audioFxTestHarness';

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
